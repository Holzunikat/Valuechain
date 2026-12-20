import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { Columns2, Download, Expand, Grid2x2, PanelRightClose, PanelRightOpen, Rows2, ShieldCheck, Square, AlertTriangle, Info } from 'lucide-react';
import type { DiagramLayout, DiagramSummary, Process, ValueChainActivity, ActivityWithProcesses } from '../../../../shared/types';
import { api, errorMessage } from '../../api/client';
import { useApp, useProject } from '../../AppContext';
import { useFeedback } from '../../components/feedback';
import { Menu, MenuItem, MenuLabel } from '../../components/Menu';
import { Dialog } from '../../components/Dialog';
import type { EditorApi, SaveStatus, SelectedElement } from '../../bpmn/editorApi';
import type { ModelingMode } from '../../bpmn/vcModule';
import type { ValidationIssue } from '../../bpmn/validation';
import { DiagramPanel, type PanelActions } from './DiagramPanel';
import { ElementPanel } from './ElementPanel';
import { ProcessInfoPanel } from './ProcessInfoPanel';
import { VersionsDialog } from './VersionsDialog';
import { exportCombined, exportDiagram, exportProcessPdf } from './exportDocs';

const MODE_KEY = 'vc.modelingMode';

export interface WorkspaceProps {
  diagrams: DiagramSummary[];
  layout: DiagramLayout;
  onLayoutChange: (l: DiagramLayout) => void;
  onReload: () => void;
  process?: Process;
  activity?: ValueChainActivity;
  onProcessSaved?: (p: Process) => void;
  removeReference?: (d: DiagramSummary) => void;
  onReorder?: (ids: string[]) => void;
  onDeleted?: (d: DiagramSummary) => void;
  addMenu?: ReactNode;
  focus?: { diagramId?: string | null; elementId?: string | null };
}

type Tab = 'element' | 'process' | 'check';

export function Workspace(props: WorkspaceProps) {
  const { diagrams, layout, onLayoutChange, onReload, process, activity } = props;
  const project = useProject();
  const { bumpData } = useApp();
  const navigate = useNavigate();
  const { toast, confirm, prompt } = useFeedback();
  const apis = useRef(new Map<string, EditorApi>());
  const [, setApiTick] = useState(0);
  const [statuses, setStatuses] = useState<Record<string, SaveStatus>>({});
  const [selection, setSelection] = useState<{ diagramId: string; element: SelectedElement } | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(process ? 'process' : 'element');
  // Auf schmalen Bildschirmen (iPad hochkant) startet die Seitenleiste eingeklappt, damit das Diagramm Platz hat.
  const [sidebar, setSidebar] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1000);
  const [issues, setIssues] = useState<Record<string, ValidationIssue[]>>({});
  const [maximized, setMaximized] = useState<string | null>(null);
  const [versionsFor, setVersionsFor] = useState<DiagramSummary | null>(null);
  const [pdfDialog, setPdfDialog] = useState(false);
  const [library, setLibrary] = useState<DiagramSummary[]>([]);
  const [mode, setMode] = useState<ModelingMode>(() => {
    try {
      return (localStorage.getItem(MODE_KEY) as ModelingMode) || 'simple';
    } catch {
      return 'simple';
    }
  });
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.get<DiagramSummary[]>(`/api/projects/${project.id}/diagrams`).then(setLibrary).catch(() => undefined);
  }, [project.id, diagrams]);

  const visible = useMemo(() => {
    const ids = layout.visible.filter((id) => diagrams.some((d) => d.id === id));
    let list = diagrams.filter((d) => ids.includes(d.id));
    if (!list.length && diagrams.length) list = [diagrams[0]];
    if (layout.mode === 'single') list = list.slice(0, 1);
    if (maximized) list = list.filter((d) => d.id === maximized);
    return list;
  }, [diagrams, layout, maximized]);

  const setModePersist = (m: ModelingMode) => {
    setMode(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* ignore */
    }
  };

  const onApi = useCallback((id: string, a: EditorApi | null) => {
    if (a) apis.current.set(id, a);
    else apis.current.delete(id);
    setApiTick((t) => t + 1);
  }, []);
  const onSelect = useCallback((id: string, el: SelectedElement | null) => {
    setFocused(id);
    setSelection((cur) => (el ? { diagramId: id, element: el } : cur?.diagramId === id ? null : cur));
    if (el) setTab('element');
  }, []);
  const onStatus = useCallback((id: string, s: SaveStatus) => setStatuses((st) => (st[id] === s ? st : { ...st, [id]: s })), []);

  const toggleVisible = (d: DiagramSummary) => {
    setMaximized(null);
    if (layout.mode === 'single') return onLayoutChange({ ...layout, visible: [d.id] });
    const cur = visible.map((v) => v.id);
    const next = cur.includes(d.id) ? cur.filter((x) => x !== d.id) : [...cur, d.id];
    onLayoutChange({ ...layout, visible: next.length ? next : [d.id], sizes: undefined });
  };
  const setLayoutMode = (m: DiagramLayout['mode']) => {
    setMaximized(null);
    const cur = layout.visible.filter((id) => diagrams.some((d) => d.id === id));
    let vis = cur.length ? cur : diagrams.slice(0, 1).map((d) => d.id);
    if (m !== 'single' && vis.length < 2) vis = diagrams.slice(0, Math.min(diagrams.length, m === 'grid' ? 4 : 2)).map((d) => d.id);
    onLayoutChange({ mode: m, visible: vis, sizes: undefined });
  };

  const validate = (d: DiagramSummary) => {
    const a = apis.current.get(d.id);
    if (!a) return;
    setIssues((s) => ({ ...s, [d.id]: a.validate() }));
    setTab('check');
    setSidebar(true);
  };

  const actions: PanelActions = {
    rename: async (d) => {
      const name = await prompt({ title: 'Diagramm umbenennen', label: 'Name', value: d.name });
      if (!name) return;
      try {
        await api.patch(`/api/diagrams/${d.id}`, { name });
        onReload();
      } catch (e) {
        toast(errorMessage(e), 'error');
      }
    },
    duplicate: async (d) => {
      try {
        await apis.current.get(d.id)?.saveNow();
        const copy = await api.post<DiagramSummary>(`/api/diagrams/${d.id}/duplicate`, process ? { linkToProcessId: process.id } : {});
        toast(`Unabhängige Kopie „${copy.name}" erstellt.`);
        bumpData();
        if (process) {
          onLayoutChange({ ...layout, mode: layout.mode === 'single' ? 'horizontal' : layout.mode, visible: [...visible.map((v) => v.id), copy.id], sizes: undefined });
          onReload();
        } else navigate(`/diagramm/${copy.id}`);
      } catch (e) {
        toast(errorMessage(e), 'error');
      }
    },
    removeReference: props.removeReference,
    deletePermanently: async (d) => {
      const others = d.usage.filter((u) => u.processId !== process?.id);
      const ok = await confirm({
        title: 'Diagramm endgültig löschen',
        message: (
          <>
            <p>
              <b>{d.name}</b> wird dauerhaft aus der Prozessbibliothek gelöscht – inklusive Elementdetails und Versionen.
            </p>
            {others.length > 0 && <p className="mt-2 text-red-700">Achtung: Das Diagramm wird zusätzlich in {others.map((o) => `„${o.processName}"`).join(', ')} verwendet.</p>}
            {props.removeReference && <p className="mt-2 text-slate-500">Tipp: Um es nur aus diesem Prozess zu entfernen, „Verknüpfung entfernen" verwenden.</p>}
          </>
        ),
        confirmLabel: 'Endgültig löschen',
        danger: true,
      });
      if (!ok) return;
      try {
        await api.del(`/api/diagrams/${d.id}`);
        toast('Diagramm gelöscht.');
        bumpData();
        props.onDeleted?.(d);
        onReload();
      } catch (e) {
        toast(errorMessage(e), 'error');
      }
    },
    hide: process && layout.mode !== 'single' ? (d) => toggleVisible(d) : undefined,
    move: props.onReorder
      ? (d, dir) => {
          const ids = diagrams.map((x) => x.id);
          const i = ids.indexOf(d.id);
          const j = i + dir;
          if (j < 0 || j >= ids.length) return;
          [ids[i], ids[j]] = [ids[j], ids[i]];
          props.onReorder!(ids);
        }
      : undefined,
    versions: (d) => setVersionsFor(d),
    exportAs: async (d, fmt) => {
      const a = apis.current.get(d.id);
      if (!a) return;
      try {
        await exportDiagram(a, d, fmt);
      } catch (e) {
        toast(errorMessage(e), 'error');
      }
    },
    validate,
  };

  const openDiagram = (id: string) => {
    const d = library.find((x) => x.id === id);
    const u = d?.usage[0];
    navigate(u ? `/prozess/${u.processId}?d=${id}` : `/diagramm/${id}`);
  };

  const panel = (d: DiagramSummary) => (
    <DiagramPanel
      key={d.id}
      diagram={d}
      mode={mode}
      api={apis.current.get(d.id)}
      status={statuses[d.id]}
      focused={focused === d.id && visible.length > 1}
      maximized={maximized === d.id}
      onMaximize={() => setMaximized((m) => (m === d.id ? null : d.id))}
      actions={actions}
      onApi={onApi}
      onSelect={onSelect}
      onStatus={onStatus}
      onFocus={setFocused}
      initialElementId={props.focus?.diagramId === d.id ? props.focus.elementId : null}
    />
  );

  const handleH = <PanelResizeHandle className="w-1.5 pointer-coarse:w-4 bg-slate-200 transition-colors hover:bg-brand-500 data-[resize-handle-state=drag]:bg-brand-600" />;
  const handleV = <PanelResizeHandle className="h-1.5 pointer-coarse:h-4 bg-slate-200 transition-colors hover:bg-brand-500 data-[resize-handle-state=drag]:bg-brand-600" />;

  let content: ReactNode;
  if (diagrams.length === 0) {
    content = (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-slate-500">
        <p>Diesem Prozess ist noch kein BPMN-Diagramm zugeordnet.</p>
        {props.addMenu}
      </div>
    );
  } else if (visible.length === 1 || layout.mode === 'single') {
    content = panel(visible[0]);
  } else if (layout.mode === 'grid') {
    const cols = Math.ceil(Math.sqrt(visible.length));
    const rows: DiagramSummary[][] = [];
    for (let i = 0; i < visible.length; i += cols) rows.push(visible.slice(i, i + cols));
    content = (
      <PanelGroup direction="vertical" key={`grid-${visible.map((v) => v.id).join()}`}>
        {rows.map((row, ri) => (
          <Fragment key={ri}>
            {ri > 0 && handleV}
            <Panel minSize={15} order={ri}>
              <PanelGroup direction="horizontal">
                {row.map((d, ci) => (
                  <Fragment key={d.id}>
                    {ci > 0 && handleH}
                    <Panel minSize={15} order={ci}>
                      {panel(d)}
                    </Panel>
                  </Fragment>
                ))}
              </PanelGroup>
            </Panel>
          </Fragment>
        ))}
      </PanelGroup>
    );
  } else {
    const sizes = layout.sizes && layout.sizes.length === visible.length ? layout.sizes : undefined;
    content = (
      <PanelGroup
        direction={layout.mode === 'vertical' ? 'vertical' : 'horizontal'}
        key={`${layout.mode}-${visible.map((v) => v.id).join()}`}
        onLayout={(s) => {
          if (!sizes || s.some((v, i) => Math.abs(v - sizes[i]) > 0.5)) onLayoutChange({ ...layout, visible: visible.map((v) => v.id), sizes: s });
        }}
      >
        {visible.map((d, i) => (
          <Fragment key={d.id}>
            {i > 0 && (layout.mode === 'vertical' ? handleV : handleH)}
            <Panel minSize={10} order={i} defaultSize={sizes?.[i] ?? 100 / visible.length}>
              {panel(d)}
            </Panel>
          </Fragment>
        ))}
      </PanelGroup>
    );
  }

  const selApi = selection ? apis.current.get(selection.diagramId) : undefined;
  const allIssues = Object.entries(issues).flatMap(([did, list]) => list.map((i) => ({ ...i, diagramId: did })));
  const LAYOUTS: Array<[DiagramLayout['mode'], ReactNode, string]> = [
    ['single', <Square size={15} key="s" />, 'Einzelansicht'],
    ['horizontal', <Columns2 size={15} key="h" />, 'Nebeneinander'],
    ['vertical', <Rows2 size={15} key="v" />, 'Untereinander'],
    ['grid', <Grid2x2 size={15} key="g" />, 'Raster'],
  ];
  const visibleItems = () => visible.map((d) => ({ diagram: d, api: apis.current.get(d.id)! })).filter((x) => x.api);

  return (
    <div ref={rootRef} className="flex h-full min-h-0 flex-col bg-slate-50">
      {/* toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1" data-testid="diagram-chips">
          {diagrams.map((d) => {
            const on = visible.some((v) => v.id === d.id);
            return (
              <button
                key={d.id}
                draggable={!!props.onReorder}
                onDragStart={(e) => e.dataTransfer.setData('text/x-diagram', d.id)}
                onDragOver={(e) => props.onReorder && e.preventDefault()}
                onDrop={(e) => {
                  const src = e.dataTransfer.getData('text/x-diagram');
                  if (!src || src === d.id || !props.onReorder) return;
                  const ids = diagrams.map((x) => x.id).filter((x) => x !== src);
                  ids.splice(ids.indexOf(d.id), 0, src);
                  props.onReorder(ids);
                }}
                onClick={() => toggleVisible(d)}
                className={`max-w-56 truncate rounded-md border px-2 py-1 text-xs font-medium transition-colors pointer-coarse:px-3 pointer-coarse:py-2 pointer-coarse:text-sm ${
                  on ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
                title={layout.mode === 'single' ? 'Anzeigen' : 'Ein-/Ausblenden (Ziehen zum Sortieren)'}
              >
                {d.name}
              </button>
            );
          })}
          {diagrams.length > 0 && props.addMenu}
        </div>
        <div className="flex items-center gap-1">
          <div className="flex rounded-md border border-slate-300 bg-white p-0.5" role="group" aria-label="Layout">
            {LAYOUTS.map(([m, icon, label]) => (
              <button key={m} className={`icon-btn ${layout.mode === m ? 'bg-slate-100 text-slate-900' : ''}`} title={label} onClick={() => setLayoutMode(m)} disabled={diagrams.length < 2 && m !== 'single'}>
                {icon}
              </button>
            ))}
          </div>
          <div className="flex rounded-md border border-slate-300 bg-white p-0.5 text-xs" role="group" aria-label="Modellierungsmodus">
            <button className={`rounded px-2 py-1 pointer-coarse:px-3 pointer-coarse:py-2 ${mode === 'simple' ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-500'}`} onClick={() => setModePersist('simple')} title="Einfacher Modus: die wichtigsten BPMN-Elemente">
              Einfach
            </button>
            <button className={`rounded px-2 py-1 pointer-coarse:px-3 pointer-coarse:py-2 ${mode === 'advanced' ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-500'}`} onClick={() => setModePersist('advanced')} title="Erweiterter Modus: zusätzliche BPMN-2.0-Elemente">
              Erweitert
            </button>
          </div>
          <Menu button={<Download size={15} />} className="icon-btn" title="Export" align="right">
            {(close) => (
              <>
                {process && <MenuItem onClick={() => { close(); setPdfDialog(true); }}>PDF-Prozessdokumentation …</MenuItem>}
                <MenuLabel>Angezeigte Diagramme gemeinsam</MenuLabel>
                {(['svg', 'png'] as const).map((f) => (
                  <MenuItem
                    key={f}
                    onClick={async () => {
                      close();
                      try {
                        await exportCombined(visibleItems(), layout.mode === 'vertical' ? 'vertical' : 'horizontal', f, process?.name ?? visible[0]?.name ?? 'diagramme');
                      } catch (e) {
                        toast(errorMessage(e), 'error');
                      }
                    }}
                  >
                    Als {f.toUpperCase()}
                  </MenuItem>
                ))}
              </>
            )}
          </Menu>
          <button
            className="icon-btn"
            title="Vollbild"
            onClick={() => (document.fullscreenElement ? document.exitFullscreen() : rootRef.current?.requestFullscreen?.())}
          >
            <Expand size={15} />
          </button>
          <button className="icon-btn" title={sidebar ? 'Seitenleiste ausblenden' : 'Seitenleiste einblenden'} onClick={() => setSidebar((s) => !s)}>
            {sidebar ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">{content}</div>
        {sidebar && (
          <aside className="flex w-[340px] max-w-[45%] shrink-0 flex-col border-l border-slate-200 bg-white" aria-label="Eigenschaften">
            <div className="flex shrink-0 border-b border-slate-200 text-sm">
              {process && (
                <button className={`flex-1 px-3 py-2 pointer-coarse:py-3 ${tab === 'process' ? 'border-b-2 border-brand-600 font-medium text-slate-900' : 'text-slate-500'}`} onClick={() => setTab('process')}>
                  Prozess
                </button>
              )}
              <button className={`flex-1 px-3 py-2 pointer-coarse:py-3 ${tab === 'element' ? 'border-b-2 border-brand-600 font-medium text-slate-900' : 'text-slate-500'}`} onClick={() => setTab('element')}>
                Element
              </button>
              <button className={`flex-1 px-3 py-2 pointer-coarse:py-3 ${tab === 'check' ? 'border-b-2 border-brand-600 font-medium text-slate-900' : 'text-slate-500'}`} onClick={() => setTab('check')}>
                Prüfung{allIssues.length ? ` (${allIssues.length})` : ''}
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {tab === 'process' && process && props.onProcessSaved && <ProcessInfoPanel process={process} onSaved={props.onProcessSaved} />}
              {tab === 'element' &&
                (selection && selApi ? (
                  <ElementPanel key={selection.diagramId + selection.element.id} api={selApi} element={selection.element} library={library} onOpenDiagram={openDiagram} />
                ) : (
                  <p className="text-sm text-slate-500">Klicken Sie auf ein Element im Diagramm, um Details wie Arbeitsanweisungen, Maschinen, Werkzeuge oder Checklisten zu dokumentieren.</p>
                ))}
              {tab === 'check' && (
                <div className="space-y-3 text-sm">
                  <button className="btn w-full justify-center" onClick={() => visible.forEach(validate)}>
                    <ShieldCheck size={15} /> Angezeigte Diagramme prüfen
                  </button>
                  <p className="text-xs text-slate-500">
                    <span className="font-medium text-red-700">Fehler</span> verletzen BPMN-2.0-Regeln. <span className="font-medium text-amber-700">Hinweise</span> kennzeichnen unvollständige Entwürfe – diese sind zulässig.
                  </p>
                  {Object.keys(issues).length > 0 && allIssues.length === 0 && <p className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-800">Keine Probleme gefunden.</p>}
                  {Object.entries(issues).map(([did, list]) => {
                    const d = diagrams.find((x) => x.id === did);
                    if (!d || !list.length) return null;
                    return (
                      <div key={did}>
                        <div className="mb-1 text-xs font-semibold text-slate-700">{d.name}</div>
                        <ul className="space-y-1">
                          {list.map((i, idx) => (
                            <li key={idx}>
                              <button className="flex w-full items-start gap-1.5 rounded px-1.5 py-1 text-left hover:bg-slate-50" onClick={() => apis.current.get(did)?.selectElement(i.elementId)}>
                                {i.severity === 'error' ? <AlertTriangle size={14} className="mt-0.5 shrink-0 text-red-600" /> : <Info size={14} className="mt-0.5 shrink-0 text-amber-600" />}
                                <span>
                                  <span className="block text-xs font-medium text-slate-800">{i.elementName}</span>
                                  <span className="block text-xs text-slate-600">{i.message}</span>
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
      {versionsFor && <VersionsDialog diagram={versionsFor} onClose={() => setVersionsFor(null)} onRestored={() => { apis.current.get(versionsFor.id)?.reload(); onReload(); }} />}
      {pdfDialog && process && activity && <PdfDialog onClose={() => setPdfDialog(false)} onExport={async (o) => {
        try {
          const related = await api.get<{ activities: ActivityWithProcesses[] }>(`/api/projects/${project.id}/value-chain`).then((r) => r.activities).catch(() => []);
          await exportProcessPdf(process, activity, visibleItems(), o, related);
        } catch (e) {
          toast(errorMessage(e), 'error');
        }
      }} />}
    </div>
  );
}

function PdfDialog({ onClose, onExport }: { onClose: () => void; onExport: (o: { includeInfo: boolean; includeDetails: boolean }) => Promise<void> }) {
  const [o, setO] = useState({ includeInfo: true, includeDetails: true });
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      title="PDF-Prozessdokumentation"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Abbrechen</button>
          <button className="btn-primary" disabled={busy} onClick={async () => { setBusy(true); await onExport(o); setBusy(false); onClose(); }}>
            {busy ? 'Wird erstellt …' : 'PDF erstellen'}
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">Es werden alle aktuell angezeigten Diagramme exportiert.</p>
      <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={o.includeInfo} onChange={(e) => setO({ ...o, includeInfo: e.target.checked })} /> Prozessinformationen einschließen</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={o.includeDetails} onChange={(e) => setO({ ...o, includeDetails: e.target.checked })} /> Aktivitätsdetails einschließen</label>
    </Dialog>
  );
}
