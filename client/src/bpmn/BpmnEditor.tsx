/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from 'react';
import Modeler from 'bpmn-js/lib/Modeler';
import type { Diagram, ElementMetadata } from '../../../shared/types';
import { api, ApiError, errorMessage } from '../api/client';
import { translateModule } from './translate';
import { createVcConfig, createVcModule, type ModelingMode, type VcConfig } from './vcModule';
import { validateElements } from './validation';
import { enableTouch } from './touch';
import type { EditorApi, SaveStatus, SelectedElement } from './editorApi';
import { registerSyncParticipant } from '../lib/sync';

const AUTOSAVE_MS = 1200;
const draftKey = (id: string) => `vc.draft.${id}`;

/** Saves still running after an editor was unmounted – a re-mounted editor waits for them. */
const pendingSaves = new Map<string, Promise<unknown>>();

/** Editors with unsaved changes (for the beforeunload warning). */
const dirtyEditors = new Set<string>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (dirtyEditors.size) {
      e.preventDefault();
    }
  });
}

function readDraft(id: string): { revision: number; xml: string; ts: number } | null {
  try {
    const raw = localStorage.getItem(draftKey(id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function writeDraft(id: string, revision: number, xml: string) {
  try {
    localStorage.setItem(draftKey(id), JSON.stringify({ revision, xml, ts: Date.now() }));
  } catch {
    /* storage full or unavailable – server remains authoritative */
  }
}
function clearDraft(id: string) {
  try {
    localStorage.removeItem(draftKey(id));
  } catch {
    /* ignore */
  }
}

const TASK_TYPES = /bpmn:(Task|UserTask|ManualTask|ServiceTask|SendTask|ReceiveTask|ScriptTask|BusinessRuleTask|CallActivity|SubProcess)$/;

function laneNames(registry: any, element: any): string[] {
  const bo = element.businessObject;
  const names: string[] = [];
  for (const lane of registry.filter((e: any) => e.type === 'bpmn:Lane')) {
    if ((lane.businessObject.flowNodeRef ?? []).includes(bo)) names.push(lane.businessObject.name || '');
  }
  return names.filter(Boolean);
}

/**
 * Passt das Diagramm in die Ansicht ein und lässt links Platz für die Palette.
 * Die Größe wird aus den Elementkoordinaten berechnet (nicht aus getBBox des SVG),
 * damit das Ergebnis in jedem Browser (auch Safari auf dem iPad) gleich ist.
 */
function fitWithPalette(modeler: any) {
  const canvas = modeler.get('canvas');
  const root = canvas.getRootElement();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of modeler.get('elementRegistry').getAll()) {
    if (el === root || el.hidden) continue;
    if (el.waypoints) {
      for (const p of el.waypoints) {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
      }
    } else if (typeof el.x === 'number' && el.width) {
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + el.width);
      maxY = Math.max(maxY, el.y + el.height);
    }
  }
  const outer = canvas.viewbox().outer;
  if (!isFinite(minX) || !outer.width || !outer.height) {
    canvas.zoom(1);
    return;
  }
  const palette = canvas.getContainer().querySelector('.djs-palette') as HTMLElement | null;
  const padL = outer.width > 500 ? (palette?.offsetWidth ?? 94) + 40 : 20;
  const pad = 30;
  const w = Math.max(maxX - minX, 1);
  const h = Math.max(maxY - minY, 1);
  const availW = outer.width - padL - pad;
  const availH = outer.height - pad * 2;
  const scale = Math.min(availW / w, availH / h, 1.5);
  if (scale <= 0) return;
  canvas.viewbox({
    x: minX - padL / scale - (availW / scale - w) / 2,
    y: minY - (outer.height / scale - h) / 2,
    width: outer.width / scale,
    height: outer.height / scale,
  });
}

export interface BpmnEditorProps {
  diagramId: string;
  mode: ModelingMode;
  onApi: (diagramId: string, api: EditorApi | null) => void;
  onSelect: (diagramId: string, el: SelectedElement | null) => void;
  onStatus: (diagramId: string, status: SaveStatus, info?: { revision?: number }) => void;
  onFocus?: (diagramId: string) => void;
  initialElementId?: string | null;
}

export function BpmnEditor({ diagramId, mode, onApi, onSelect, onStatus, onFocus, initialElementId }: BpmnEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const modelerRef = useRef<any>(null);
  const configRef = useRef<VcConfig>(createVcConfig(mode));
  const revisionRef = useRef(0);
  const metadataRef = useRef<Record<string, ElementMetadata>>({});
  const changeCounter = useRef(0);
  const savedCounter = useRef(0);
  const saving = useRef(false);
  const saveAgain = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const metaTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingMeta = useRef<Map<string, ElementMetadata>>(new Map());
  const cbs = useRef({ onApi, onSelect, onStatus, onFocus });
  cbs.current = { onApi, onSelect, onStatus, onFocus };
  const [status, setStatusState] = useState<SaveStatus>('loading');
  const [loadError, setLoadError] = useState('');
  const [draftOffer, setDraftOffer] = useState<{ xml: string; ts: number } | null>(null);
  const draftOfferRef = useRef(draftOffer);
  draftOfferRef.current = draftOffer;
  const [conflictInfo, setConflictInfo] = useState<number | null>(null);

  const setStatus = useCallback(
    (s: SaveStatus) => {
      setStatusState(s);
      if (s === 'dirty' || s === 'saving' || s === 'error' || s === 'conflict') dirtyEditors.add(diagramId);
      else dirtyEditors.delete(diagramId);
      cbs.current.onStatus(diagramId, s, { revision: revisionRef.current });
    },
    [diagramId],
  );

  const save = useCallback(
    async (createVersion = false): Promise<boolean> => {
      const modeler = modelerRef.current;
      if (!modeler) return false;
      if (saving.current) {
        saveAgain.current = true;
        return false;
      }
      saving.current = true;
      const counterAtStart = changeCounter.current;
      setStatus('saving');
      try {
        const { xml } = await modeler.saveXML({ format: true });
        const r = await api.put<{ revision: number }>(`/api/diagrams/${diagramId}/xml`, { xml, revision: revisionRef.current, createVersion });
        revisionRef.current = r.revision;
        savedCounter.current = counterAtStart;
        if (changeCounter.current === counterAtStart) {
          clearDraft(diagramId);
          setStatus('saved');
        } else setStatus('dirty');
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.code === 'revision_conflict') {
          setConflictInfo((e.details as { currentRevision?: number })?.currentRevision ?? null);
          setStatus('conflict');
        } else {
          setStatus('error');
          // retry automatically
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => save(), 8000);
        }
        return false;
      } finally {
        saving.current = false;
        if (saveAgain.current) {
          saveAgain.current = false;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => save(), 200);
        } else if (changeCounter.current !== savedCounter.current && !timer.current) {
          timer.current = setTimeout(() => save(), AUTOSAVE_MS);
        }
      }
    },
    [diagramId, setStatus],
  );

  const scheduleSave = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      save();
    }, AUTOSAVE_MS);
  }, [save]);

  const persistMetadata = useCallback(
    (elementId: string, data: ElementMetadata, immediate = false) => {
      metadataRef.current[elementId] = data;
      const t = metaTimers.current.get(elementId);
      if (t) clearTimeout(t);
      const run = () => {
        metaTimers.current.delete(elementId);
        pendingMeta.current.delete(elementId);
        api.put(`/api/diagrams/${diagramId}/elements/${encodeURIComponent(elementId)}/metadata`, data).catch((e) => console.warn('Metadaten nicht gespeichert:', errorMessage(e)));
      };
      if (immediate) run();
      else {
        pendingMeta.current.set(elementId, data);
        metaTimers.current.set(elementId, setTimeout(run, 600));
      }
    },
    [diagramId],
  );

  const load = useCallback(
    async (opts: { useDraftXml?: string } = {}) => {
      const modeler = modelerRef.current;
      setStatus('loading');
      setLoadError('');
      try {
        await pendingSaves.get(diagramId);
        const d = await api.get<Diagram>(`/api/diagrams/${diagramId}`);
        revisionRef.current = d.revision;
        metadataRef.current = d.metadata ?? {};
        const xml = opts.useDraftXml ?? d.xml;
        const result = await modeler.importXML(xml);
        if (result.warnings?.length) console.warn(`Diagramm ${d.name}: ${result.warnings.length} Importwarnung(en)`);
        fitWithPalette(modeler);
        changeCounter.current = 0;
        savedCounter.current = 0;
        if (opts.useDraftXml) {
          changeCounter.current = 1;
          setStatus('dirty');
          scheduleSave();
        } else {
          setStatus('saved');
          const draft = readDraft(diagramId);
          if (draft && draft.revision === d.revision && draft.xml !== d.xml) setDraftOffer({ xml: draft.xml, ts: draft.ts });
          else if (draft) clearDraft(diagramId);
        }
      } catch (e) {
        setLoadError(errorMessage(e));
        setStatus('error');
      }
    },
    [diagramId, scheduleSave, setStatus],
  );

  // create modeler once per diagram
  useEffect(() => {
    const config = configRef.current;
    const modeler: any = new Modeler({
      container: containerRef.current!,
      additionalModules: [translateModule, createVcModule(config)],
      keyboard: { bind: true },
    } as any);
    modelerRef.current = modeler;
    const eventBus = modeler.get('eventBus') as any;
    const registry = modeler.get('elementRegistry') as any;

    const describe = (id: string): SelectedElement | null => {
      const el = registry.get(id);
      if (!el || el.type === 'label') return null;
      return {
        id: el.id,
        type: el.type,
        name: el.businessObject?.name ?? '',
        laneNames: laneNames(registry, el),
        isTask: TASK_TYPES.test(el.type),
        raw: el,
      };
    };

    config.onTemplateMetadata = (id, data) => {
      const existing = metadataRef.current[id] ?? {};
      persistMetadata(id, { ...data, ...existing }, true);
      const sel = describe(id);
      if (sel) cbs.current.onSelect(diagramId, sel);
    };

    eventBus.on('commandStack.changed', () => {
      changeCounter.current++;
      setStatus('dirty');
      scheduleSave();
      if (draftTimer.current) clearTimeout(draftTimer.current);
      draftTimer.current = setTimeout(async () => {
        try {
          const { xml } = await modeler.saveXML({ format: false });
          if (changeCounter.current !== savedCounter.current) writeDraft(diagramId, revisionRef.current, xml);
        } catch {
          /* ignore */
        }
      }, 500);
    });
    eventBus.on('selection.changed', (e: any) => {
      const el = e.newSelection?.length === 1 ? e.newSelection[0] : null;
      cbs.current.onSelect(diagramId, el ? describe(el.id) : null);
    });
    eventBus.on('element.changed', (e: any) => {
      const sel = (modeler.get('selection') as any).get();
      if (sel.length === 1 && sel[0] === e.element) cbs.current.onSelect(diagramId, describe(e.element.id));
    });

    const apiObj: EditorApi = {
      diagramId,
      saveSvg: async () => (await modeler.saveSVG()).svg,
      saveXml: async () => (await modeler.saveXML({ format: true })).xml,
      selectElement: (id) => {
        const el = registry.get(id);
        if (!el) return;
        (modeler.get('selection') as any).select(el);
        try {
          (modeler.get('canvas') as any).scrollToElement(el, { top: 120, bottom: 120, left: 200, right: 200 });
        } catch {
          /* older API */
        }
        const canvas = modeler.get('canvas') as any;
        canvas.addMarker(id, 'vc-highlight');
        setTimeout(() => canvas.removeMarker(id, 'vc-highlight'), 2500);
      },
      setName: (id, name) => {
        const el = registry.get(id);
        if (el) (modeler.get('modeling') as any).updateLabel(el, name);
      },
      getMetadata: (id) => metadataRef.current[id] ?? {},
      setMetadata: (id, data) => persistMetadata(id, data),
      insertTemplate: (tpl) => (modeler.get('vcTemplates') as any).insertTemplate(tpl),
      qcLoop: () => (modeler.get('vcTemplates') as any).qcLoop(),
      undo: () => (modeler.get('commandStack') as any).undo(),
      redo: () => (modeler.get('commandStack') as any).redo(),
      zoom: (step) => {
        const canvas = modeler.get('canvas') as any;
        canvas.zoom(Math.min(4, Math.max(0.2, canvas.zoom() + step)));
      },
      fit: () => fitWithPalette(modeler),
      validate: () => {
        const canvas = modeler.get('canvas') as any;
        const all = registry.getAll();
        for (const el of all) {
          canvas.removeMarker(el, 'vc-issue-error');
          canvas.removeMarker(el, 'vc-issue-warning');
        }
        const issues = validateElements(all);
        for (const i of issues) if (registry.get(i.elementId)) canvas.addMarker(i.elementId, i.severity === 'error' ? 'vc-issue-error' : 'vc-issue-warning');
        return issues;
      },
      saveNow: (createVersion) => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        return save(createVersion);
      },
      reload: () => load(),
      describe,
      listElements: () =>
        registry
          .getAll()
          .filter((e: any) => e.type !== 'label' && !e.waypoints)
          .map((e: any) => describe(e.id))
          .filter(Boolean),
    };
    cbs.current.onApi(diagramId, apiObj);
    const metaTimerMap = metaTimers.current;
    const pendingMetaMap = pendingMeta.current;
    const ro = new ResizeObserver(() => {
      try {
        (modeler.get('canvas') as any).resized();
      } catch {
        /* destroyed */
      }
    });
    ro.observe(containerRef.current!);
    const disableTouch = enableTouch(containerRef.current!, () => modelerRef.current);

    // Sync-Knopf: alles Ausstehende speichern; bei einem Konflikt gewinnt die Fassung dieses Geräts.
    const unregisterSync = registerSyncParticipant({
      isDirty: () => changeCounter.current !== savedCounter.current || pendingMeta.current.size > 0 || saving.current,
      flush: async () => {
        const meta = [...pendingMeta.current.entries()];
        for (const [elementId] of meta) {
          const t = metaTimers.current.get(elementId);
          if (t) clearTimeout(t);
          metaTimers.current.delete(elementId);
          pendingMeta.current.delete(elementId);
        }
        await Promise.all(meta.map(([elementId, data]) => api.put(`/api/diagrams/${diagramId}/elements/${encodeURIComponent(elementId)}/metadata`, data)));
        const offer = draftOfferRef.current;
        if (offer) {
          setDraftOffer(null);
          await load({ useDraftXml: offer.xml });
        }
        for (let attempt = 0; attempt < 3; attempt++) {
          for (let waited = 0; saving.current && waited < 30_000; waited += 100) await new Promise((r) => setTimeout(r, 100));
          if (changeCounter.current === savedCounter.current) return true;
          if (timer.current) clearTimeout(timer.current);
          timer.current = null;
          // aktuelle Revision holen, damit eine zwischenzeitlich andernorts gespeicherte Fassung überschrieben wird
          const d = await api.get<Diagram>(`/api/diagrams/${diagramId}`);
          revisionRef.current = d.revision;
          setConflictInfo(null);
          await save();
        }
        return changeCounter.current === savedCounter.current;
      },
    });
    load().then(() => {
      if (initialElementId) setTimeout(() => apiObj.selectElement(initialElementId), 50);
    });

    return () => {
      unregisterSync();
      ro.disconnect();
      disableTouch();
      cbs.current.onApi(diagramId, null);
      if (timer.current) clearTimeout(timer.current);
      if (draftTimer.current) clearTimeout(draftTimer.current);
      metaTimerMap.forEach((t) => clearTimeout(t));
      metaTimerMap.clear();
      // flush unsaved element details instead of dropping them
      pendingMetaMap.forEach((data, elementId) => {
        api.put(`/api/diagrams/${diagramId}/elements/${encodeURIComponent(elementId)}/metadata`, data).catch(() => undefined);
      });
      pendingMetaMap.clear();
      const pendingSave = changeCounter.current !== savedCounter.current;
      const finish = () => {
        dirtyEditors.delete(diagramId);
        modeler.destroy();
      };
      if (pendingSave) {
        const p = modeler
          .saveXML({ format: true })
          .then(({ xml }: { xml: string }) => api.put(`/api/diagrams/${diagramId}/xml`, { xml, revision: revisionRef.current }).then(() => clearDraft(diagramId)))
          .catch(() => undefined)
          .finally(() => {
            finish();
            if (pendingSaves.get(diagramId) === p) pendingSaves.delete(diagramId);
          });
        pendingSaves.set(diagramId, p);
      } else finish();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagramId]);

  // palette mode switch
  useEffect(() => {
    configRef.current.mode = mode;
    const palette = modelerRef.current?.get('palette');
    palette?._rebuild?.();
  }, [mode]);

  // Navigate to element when requested later (e.g. a second search hit in an open diagram)
  useEffect(() => {
    const modeler = modelerRef.current;
    if (!initialElementId || !modeler) return;
    const el = modeler.get('elementRegistry').get(initialElementId);
    if (!el) return;
    modeler.get('selection').select(el);
    try {
      modeler.get('canvas').scrollToElement(el);
    } catch {
      /* ignore */
    }
  }, [initialElementId]);

  return (
    <div className="relative h-full w-full" onMouseDown={() => cbs.current.onFocus?.(diagramId)}>
      <div ref={containerRef} className="vc-touch-canvas h-full w-full" data-testid="bpmn-canvas" />
      {loadError && (
        <div className="absolute inset-x-4 top-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Diagramm konnte nicht geladen werden: {loadError}{' '}
          <button className="underline" onClick={() => load()}>
            Erneut versuchen
          </button>
        </div>
      )}
      {draftOffer && (
        <div className="absolute inset-x-4 top-4 z-10 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 shadow">
          Nicht gespeicherte Änderungen vom {new Date(draftOffer.ts).toLocaleString('de-DE')} gefunden.
          <button
            className="btn ml-auto"
            onClick={() => {
              const xml = draftOffer.xml;
              setDraftOffer(null);
              load({ useDraftXml: xml });
            }}
          >
            Wiederherstellen
          </button>
          <button
            className="btn"
            onClick={() => {
              clearDraft(diagramId);
              setDraftOffer(null);
            }}
          >
            Verwerfen
          </button>
        </div>
      )}
      {status === 'conflict' && (
        <div className="absolute inset-x-4 top-4 z-10 flex flex-wrap items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 shadow">
          Dieses Diagramm wurde zwischenzeitlich an anderer Stelle gespeichert{conflictInfo ? ` (Revision ${conflictInfo})` : ''}.
          <button className="btn ml-auto" onClick={() => load()}>
            Neu laden (meine Änderungen verwerfen)
          </button>
          <button
            className="btn"
            onClick={async () => {
              const d = await api.get<Diagram>(`/api/diagrams/${diagramId}`);
              revisionRef.current = d.revision;
              setConflictInfo(null);
              save();
            }}
          >
            Meine Version speichern
          </button>
        </div>
      )}
    </div>
  );
}
