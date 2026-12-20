import { ArrowLeft, ArrowRight, CheckCircle2, Circle, Copy, Download, EyeOff, History, Link2Off, Maximize2, Minimize2, MoreHorizontal, Pencil, Redo2, Save, ShieldCheck, Sparkles, Trash2, Undo2, ZoomIn, ZoomOut, Scan } from 'lucide-react';
import type { DiagramSummary } from '../../../../shared/types';
import { BpmnEditor } from '../../bpmn/BpmnEditor';
import { SAVE_STATUS_LABEL, type EditorApi, type SaveStatus, type SelectedElement } from '../../bpmn/editorApi';
import type { ModelingMode } from '../../bpmn/vcModule';
import { ACTIVITY_TEMPLATES, COMMUNICATION_TEMPLATES } from '../../bpmn/activityTemplates';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../../components/Menu';

export interface PanelActions {
  rename: (d: DiagramSummary) => void;
  duplicate: (d: DiagramSummary) => void;
  removeReference?: (d: DiagramSummary) => void;
  deletePermanently: (d: DiagramSummary) => void;
  hide?: (d: DiagramSummary) => void;
  move?: (d: DiagramSummary, dir: -1 | 1) => void;
  versions: (d: DiagramSummary) => void;
  exportAs: (d: DiagramSummary, fmt: 'bpmn' | 'svg' | 'png' | 'pdf') => void;
  validate: (d: DiagramSummary) => void;
}

export function DiagramPanel({
  diagram,
  mode,
  api,
  status,
  focused,
  maximized,
  onMaximize,
  actions,
  onApi,
  onSelect,
  onStatus,
  onFocus,
  initialElementId,
  showHeader = true,
}: {
  diagram: DiagramSummary;
  mode: ModelingMode;
  api: EditorApi | undefined;
  status: SaveStatus | undefined;
  focused: boolean;
  maximized: boolean;
  onMaximize: () => void;
  actions: PanelActions;
  onApi: (id: string, api: EditorApi | null) => void;
  onSelect: (id: string, el: SelectedElement | null) => void;
  onStatus: (id: string, s: SaveStatus) => void;
  onFocus: (id: string) => void;
  initialElementId?: string | null;
  showHeader?: boolean;
}) {
  const st = status ?? 'loading';
  const statusColor = st === 'saved' ? 'text-emerald-600' : st === 'error' || st === 'conflict' ? 'text-red-600' : 'text-amber-500';
  return (
    <div className={`flex h-full min-h-0 flex-col bg-white ${focused ? 'ring-1 ring-inset ring-brand-500/40' : ''}`} data-testid="diagram-panel">
      {showHeader && (
        <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/80 px-2 pointer-coarse:min-h-11">
          <button className="flex min-w-0 items-center gap-1 truncate text-sm font-medium text-slate-800 hover:underline" title="Umbenennen" onClick={() => actions.rename(diagram)}>
            <span className="truncate">{diagram.name}</span>
          </button>
          {diagram.usage.length > 1 && (
            <span className="shrink-0 rounded bg-sky-100 px-1 text-[10px] font-medium text-sky-800" title={`Verwendet in: ${diagram.usage.map((u) => u.processName).join(', ')}`}>
              {diagram.usage.length}× verwendet
            </span>
          )}
          <span className={`flex shrink-0 items-center gap-1 text-[11px] ${statusColor}`} title={SAVE_STATUS_LABEL[st]} data-testid="save-status" data-status={st}>
            {st === 'saved' ? <CheckCircle2 size={12} /> : <Circle size={10} fill="currentColor" />}
            <span className="hidden xl:inline">{SAVE_STATUS_LABEL[st]}</span>
          </span>
          <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end">
            <button className="icon-btn" title="Rückgängig (Strg+Z)" onClick={() => api?.undo()}>
              <Undo2 size={14} />
            </button>
            <button className="icon-btn" title="Wiederholen (Strg+Y)" onClick={() => api?.redo()}>
              <Redo2 size={14} />
            </button>
            <button className="icon-btn" title="Verkleinern" onClick={() => api?.zoom(-0.2)}>
              <ZoomOut size={14} />
            </button>
            <button className="icon-btn" title="Vergrößern" onClick={() => api?.zoom(0.2)}>
              <ZoomIn size={14} />
            </button>
            <button className="icon-btn" title="An Bildschirm anpassen" onClick={() => api?.fit()}>
              <Scan size={14} />
            </button>
            <Menu button={<Sparkles size={14} />} className="icon-btn" title="Vorlagen einfügen (an markiertes Element anhängen)" align="right">
              {(close) => (
                <div className="max-h-[60vh] overflow-y-auto">
                  <MenuItem
                    onClick={() => {
                      close();
                      api?.qcLoop();
                    }}
                  >
                    <b>Qualitätskontroll-Schleife</b>
                  </MenuItem>
                  <MenuLabel>Aktivitäten</MenuLabel>
                  {ACTIVITY_TEMPLATES.map((t) => (
                    <MenuItem key={t.id} onClick={() => { close(); api?.insertTemplate(t); }}>
                      {t.name}
                    </MenuItem>
                  ))}
                  <MenuLabel>Kommunikation</MenuLabel>
                  {COMMUNICATION_TEMPLATES.map((t) => (
                    <MenuItem key={t.id} onClick={() => { close(); api?.insertTemplate(t); }}>
                      {t.name}
                    </MenuItem>
                  ))}
                </div>
              )}
            </Menu>
            <button className="icon-btn" title="BPMN-Prüfung" onClick={() => actions.validate(diagram)}>
              <ShieldCheck size={14} />
            </button>
            <Menu button={<MoreHorizontal size={14} />} className="icon-btn" title="Weitere Aktionen" align="right">
              {(close) => (
                <>
                  <MenuItem icon={<Save size={14} />} onClick={() => { close(); api?.saveNow(true); }}>Jetzt speichern (Version anlegen)</MenuItem>
                  <MenuItem icon={<History size={14} />} onClick={() => { close(); actions.versions(diagram); }}>Versionen …</MenuItem>
                  <MenuSeparator />
                  <MenuLabel>Export</MenuLabel>
                  <MenuItem icon={<Download size={14} />} onClick={() => { close(); actions.exportAs(diagram, 'bpmn'); }}>BPMN-Datei (.bpmn)</MenuItem>
                  <MenuItem icon={<Download size={14} />} onClick={() => { close(); actions.exportAs(diagram, 'svg'); }}>SVG</MenuItem>
                  <MenuItem icon={<Download size={14} />} onClick={() => { close(); actions.exportAs(diagram, 'png'); }}>PNG</MenuItem>
                  <MenuItem icon={<Download size={14} />} onClick={() => { close(); actions.exportAs(diagram, 'pdf'); }}>PDF</MenuItem>
                  <MenuSeparator />
                  <MenuItem icon={<Pencil size={14} />} onClick={() => { close(); actions.rename(diagram); }}>Umbenennen</MenuItem>
                  <MenuItem icon={<Copy size={14} />} onClick={() => { close(); actions.duplicate(diagram); }}>Als unabhängige Kopie duplizieren</MenuItem>
                  {actions.move && (
                    <>
                      <MenuItem icon={<ArrowLeft size={14} />} onClick={() => { close(); actions.move!(diagram, -1); }}>Nach vorne verschieben</MenuItem>
                      <MenuItem icon={<ArrowRight size={14} />} onClick={() => { close(); actions.move!(diagram, 1); }}>Nach hinten verschieben</MenuItem>
                    </>
                  )}
                  {actions.hide && <MenuItem icon={<EyeOff size={14} />} onClick={() => { close(); actions.hide!(diagram); }}>Ausblenden</MenuItem>}
                  <MenuSeparator />
                  {actions.removeReference && (
                    <MenuItem icon={<Link2Off size={14} />} onClick={() => { close(); actions.removeReference!(diagram); }}>Verknüpfung entfernen</MenuItem>
                  )}
                  <MenuItem icon={<Trash2 size={14} />} danger onClick={() => { close(); actions.deletePermanently(diagram); }}>Endgültig löschen …</MenuItem>
                </>
              )}
            </Menu>
            <button className="icon-btn" title={maximized ? 'Wiederherstellen' : 'Maximieren'} onClick={onMaximize}>
              {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1">
        <BpmnEditor diagramId={diagram.id} mode={mode} onApi={onApi} onSelect={onSelect} onStatus={onStatus} onFocus={onFocus} initialElementId={initialElementId} />
      </div>
    </div>
  );
}
