import { useCallback, useEffect, useState } from 'react';
import { Check, Download, Pencil, Plus, RotateCcw } from 'lucide-react';
import type { ActivityWithProcesses, Project, ValueChainActivity, ValueChainTemplateInfo } from '../../../shared/types';
import { api, errorMessage } from '../api/client';
import { useApp, useProject } from '../AppContext';
import { useFeedback } from '../components/feedback';
import { Menu, MenuItem, MenuLabel } from '../components/Menu';
import { ValueChainBoard } from '../features/valuechain/ValueChainBoard';
import { ActivityDialog } from '../features/valuechain/ActivityDialog';
import { valueChainSvg } from '../features/valuechain/valueChainSvg';
import { PdfBuilder, svgToPng } from '../lib/exporters';
import { downloadBlob, downloadText, safeFilename } from '../lib/download';

export function ValueChainPage() {
  const project = useProject();
  const { reloadProject, dataVersion } = useApp();
  const { toast, confirm } = useFeedback();
  const [activities, setActivities] = useState<ActivityWithProcesses[] | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [dialog, setDialog] = useState<{ mode: 'create' | 'edit'; activity: Partial<ValueChainActivity> & { activityType: 'primary' | 'supporting' } } | null>(null);
  const [templates, setTemplates] = useState<ValueChainTemplateInfo[]>([]);

  const load = useCallback(async () => {
    try {
      const r = await api.get<{ project: Project; activities: ActivityWithProcesses[] }>(`/api/projects/${project.id}/value-chain`);
      setActivities(r.activities);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }, [project.id, toast]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);
  useEffect(() => {
    if (editMode && templates.length === 0) api.get<ValueChainTemplateInfo[]>('/api/templates/value-chains').then(setTemplates).catch(() => undefined);
  }, [editMode, templates.length]);

  const run = async (fn: () => Promise<unknown>, success?: string) => {
    try {
      await fn();
      if (success) toast(success);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      await load();
    }
  };

  const reorder = (primary: string[], supporting: string[]) => {
    // optimistic update
    setActivities((list) =>
      list?.map((a) => {
        const pi = primary.indexOf(a.id);
        const si = supporting.indexOf(a.id);
        return pi >= 0 ? { ...a, activityType: 'primary', displayOrder: pi } : si >= 0 ? { ...a, activityType: 'supporting', displayOrder: si } : a;
      }) ?? null,
    );
    run(() => api.put(`/api/projects/${project.id}/value-chain/order`, { primary, supporting }));
  };

  const exportAs = async (fmt: 'svg' | 'png' | 'pdf') => {
    if (!activities) return;
    const svg = valueChainSvg(project, activities);
    const base = safeFilename(`${project.name}-Wertschoepfungskette`);
    try {
      if (fmt === 'svg') downloadText(svg, `${base}.svg`, 'image/svg+xml');
      else {
        const png = await svgToPng(svg, 2);
        if (fmt === 'png') downloadBlob(png.blob, `${base}.png`);
        else {
          const pdf = new PdfBuilder();
          pdf.title(`${project.name} – Wertschöpfungskette`, `Stand: ${new Date().toLocaleDateString('de-DE')}`);
          pdf.image(png.dataUrl, png.width, png.height);
          pdf.footer('Valuechain – Business Process Manager');
          downloadBlob(pdf.blob(), `${base}.pdf`);
        }
      }
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const applyTemplate = async (t: ValueChainTemplateInfo) => {
    const ok = await confirm({
      title: 'Vorlage laden',
      message: (
        <>
          <p>
            Die aktuelle Wertschöpfungskette inklusive aller Aktivitäten und Prozesse wird durch die Vorlage <b>{t.name}</b> ersetzt.
          </p>
          <p className="mt-2">Alle BPMN-Diagramme bleiben in der Prozessbibliothek erhalten. Ihre Verknüpfungen zu Prozessen werden entfernt (bei der Tischlerei-Vorlage werden Beispieldiagramme automatisch neu verknüpft).</p>
        </>
      ),
      confirmLabel: 'Vorlage laden',
      danger: true,
    });
    if (ok) run(() => api.post(`/api/projects/${project.id}/value-chain/template`, { template: t.id }), `Vorlage „${t.name}" geladen.`);
  };

  const deleteActivity = async (a: ActivityWithProcesses): Promise<boolean> => {
    const ok = await confirm({
      title: 'Aktivität löschen',
      message: (
        <>
          <p>
            Aktivität <b>{a.name}</b> mit {a.processes.length} Prozess{a.processes.length === 1 ? '' : 'en'} löschen?
          </p>
          <p className="mt-2 text-slate-500">Verknüpfte BPMN-Diagramme werden nicht gelöscht und bleiben in der Prozessbibliothek verfügbar.</p>
        </>
      ),
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (ok) await run(() => api.del(`/api/activities/${a.id}`), 'Aktivität gelöscht.');
    return ok;
  };

  const toggleMargin = () =>
    run(async () => {
      await api.patch(`/api/projects/${project.id}`, { settings: { showMargin: project.settings.showMargin === false } });
      await reloadProject();
    });

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-[1600px] px-6 py-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Wertschöpfungskette</h1>
            <p className="text-sm text-slate-500">
              {project.name} · Aktivität anklicken für die Prozessübersicht oder direkt einen Prozess öffnen.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editMode && (
              <>
                <button className="btn" onClick={() => setDialog({ mode: 'create', activity: { activityType: 'supporting' } })}>
                  <Plus size={15} /> Unterstützende Aktivität
                </button>
                <button className="btn" onClick={() => setDialog({ mode: 'create', activity: { activityType: 'primary' } })}>
                  <Plus size={15} /> Primäre Aktivität
                </button>
                <label className="btn cursor-pointer">
                  <input type="checkbox" checked={project.settings.showMargin !== false} onChange={toggleMargin} /> Gewinnspanne
                </label>
                <Menu button={<><RotateCcw size={15} /> Vorlage</>} align="right">
                  {(close) => (
                    <>
                      <MenuLabel>Vorlage wiederherstellen</MenuLabel>
                      {templates.map((t) => (
                        <MenuItem key={t.id} onClick={() => { close(); applyTemplate(t); }}>
                          <span>
                            <span className="block">{t.name}</span>
                            <span className="block max-w-72 text-xs text-slate-500">{t.description}</span>
                          </span>
                        </MenuItem>
                      ))}
                    </>
                  )}
                </Menu>
              </>
            )}
            {!editMode && (
              <Menu button={<><Download size={15} /> Export</>} align="right">
                {(close) => (
                  <>
                    <MenuItem onClick={() => { close(); exportAs('svg'); }}>Als SVG</MenuItem>
                    <MenuItem onClick={() => { close(); exportAs('png'); }}>Als PNG</MenuItem>
                    <MenuItem onClick={() => { close(); exportAs('pdf'); }}>Als PDF</MenuItem>
                  </>
                )}
              </Menu>
            )}
            <button className={editMode ? 'btn-primary' : 'btn'} onClick={() => setEditMode((m) => !m)} data-testid="toggle-edit">
              {editMode ? <><Check size={15} /> Fertig</> : <><Pencil size={15} /> Bearbeiten</>}
            </button>
          </div>
        </div>
        {editMode && (
          <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Bearbeitungsmodus: Aktivitäten per Drag &amp; Drop verschieben (auch zwischen primär und unterstützend), Ränder ziehen zum Anpassen der Größe. Verknüpfte BPMN-Diagramme bleiben bei allen Änderungen unverändert.
          </div>
        )}
        {activities ? (
          <ValueChainBoard
            activities={activities}
            settings={project.settings}
            editMode={editMode}
            onReorder={reorder}
            onEdit={(a) => setDialog({ mode: 'edit', activity: a })}
            onDuplicate={(a) => run(() => api.post(`/api/activities/${a.id}/duplicate`), `„${a.name}" dupliziert.`)}
            onDelete={deleteActivity}
            onResize={(a, cfg) => run(() => api.patch(`/api/activities/${a.id}`, { displayConfig: cfg }))}
            onAdd={(type) => setDialog({ mode: 'create', activity: { activityType: type } })}
          />
        ) : (
          <div className="text-sm text-slate-500">Wird geladen …</div>
        )}
      </div>
      {dialog && (
        <ActivityDialog
          title={dialog.mode === 'create' ? 'Aktivität hinzufügen' : 'Aktivität bearbeiten'}
          initial={dialog.activity}
          onClose={() => setDialog(null)}
          onDelete={
            dialog.mode === 'edit'
              ? async () => {
                  const a = activities?.find((x) => x.id === dialog.activity.id);
                  if (a && (await deleteActivity(a))) setDialog(null);
                }
              : undefined
          }
          onSave={async (v) => {
            await run(() => (dialog.mode === 'create' ? api.post(`/api/projects/${project.id}/activities`, v) : api.patch(`/api/activities/${dialog.activity.id}`, v)));
          }}
        />
      )}
    </div>
  );
}
