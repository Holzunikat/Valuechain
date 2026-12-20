import { useRef, useState, type DragEvent, type PointerEvent as RPointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDownUp, ChevronLeft, ChevronRight, Copy, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import type { ActivityType, ActivityWithProcesses, ProjectSettings } from '../../../../shared/types';

interface Props {
  activities: ActivityWithProcesses[];
  settings: ProjectSettings;
  editMode: boolean;
  onReorder: (primary: string[], supporting: string[]) => void;
  onEdit: (a: ActivityWithProcesses) => void;
  onDuplicate: (a: ActivityWithProcesses) => void;
  onDelete: (a: ActivityWithProcesses) => void;
  onResize: (a: ActivityWithProcesses, cfg: { width?: number; height?: number }) => void;
  /** Neue Aktivität in der Zeile anlegen (immer sichtbares +). */
  onAdd: (type: ActivityType) => void;
}

const MAX_PROCESSES_PRIMARY = 20;

export function ValueChainBoard({ activities, settings, editMode, onReorder, onEdit, onDuplicate, onDelete, onResize, onAdd }: Props) {
  const navigate = useNavigate();
  const supporting = activities.filter((a) => a.activityType === 'supporting').sort((a, b) => a.displayOrder - b.displayOrder);
  const primary = activities.filter((a) => a.activityType === 'primary').sort((a, b) => a.displayOrder - b.displayOrder);
  const [dragId, setDragIdState] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  const setDragId = (id: string | null) => {
    dragRef.current = id;
    setDragIdState(id);
  };
  const [dropHint, setDropHint] = useState<string | null>(null);
  const [liveSize, setLiveSize] = useState<Record<string, { width?: number; height?: number }>>({});
  const primaryRow = useRef<HTMLDivElement>(null);
  const showMargin = settings.showMargin !== false;

  const move = (id: string, targetType: ActivityType, beforeId: string | null) => {
    const p = primary.map((a) => a.id).filter((x) => x !== id);
    const s = supporting.map((a) => a.id).filter((x) => x !== id);
    const list = targetType === 'primary' ? p : s;
    const idx = beforeId ? list.indexOf(beforeId) : -1;
    if (idx >= 0) list.splice(idx, 0, id);
    else list.push(id);
    onReorder(p, s);
  };
  const toggleType = (a: ActivityWithProcesses) => move(a.id, a.activityType === 'primary' ? 'supporting' : 'primary', null);
  /** Verschieben ohne Ziehen (Touch): eine Position nach vorne (-1) oder hinten (+1). */
  const shift = (a: ActivityWithProcesses, dir: -1 | 1) => {
    const list = (a.activityType === 'primary' ? primary : supporting).map((x) => x.id);
    const i = list.indexOf(a.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    if (a.activityType === 'primary') onReorder(list, supporting.map((x) => x.id));
    else onReorder(primary.map((x) => x.id), list);
  };

  const dndProps = (a: ActivityWithProcesses) =>
    editMode
      ? {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            e.dataTransfer.setData('text/plain', a.id);
            e.dataTransfer.effectAllowed = 'move';
            setDragId(a.id);
          },
          onDragEnd: () => {
            setDragId(null);
            setDropHint(null);
          },
          onDragOver: (e: DragEvent) => {
            if (!dragRef.current) return;
            e.preventDefault();
            e.stopPropagation();
            setDropHint(a.id);
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            const id = dragRef.current;
            if (id && id !== a.id) move(id, a.activityType, a.id);
            setDragId(null);
            setDropHint(null);
          },
        }
      : {};

  const zoneProps = (type: ActivityType) =>
    editMode
      ? {
          onDragOver: (e: DragEvent) => {
            if (!dragRef.current) return;
            e.preventDefault();
            setDropHint(`zone-${type}`);
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            if (dragRef.current) move(dragRef.current, type, null);
            setDragId(null);
            setDropHint(null);
          },
        }
      : {};

  const startResize = (e: RPointerEvent, a: ActivityWithProcesses, axis: 'x' | 'y') => {
    e.preventDefault();
    e.stopPropagation();
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = a.displayConfig.width ?? 1;
    const startH = a.displayConfig.height ?? 64;
    const totalW = primary.reduce((s, p) => s + (p.displayConfig.width ?? 1), 0);
    const pxPerUnit = (primaryRow.current?.clientWidth ?? 1000) / totalW;
    let last: { width?: number; height?: number } = {};
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      last =
        axis === 'x'
          ? { width: Math.round(Math.min(6, Math.max(0.3, startW + (ev.clientX - startX) / pxPerUnit)) * 100) / 100 }
          : { height: Math.round(Math.min(400, Math.max(40, startH + (ev.clientY - startY)))) };
      setLiveSize((s) => ({ ...s, [a.id]: last }));
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (last.width || last.height) onResize(a, last);
      setTimeout(() => setLiveSize((s) => ({ ...s, [a.id]: {} })), 300);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const EditTools = ({ a }: { a: ActivityWithProcesses }) => (
    <div className="flex shrink-0 flex-wrap items-center gap-0.5 rounded-md bg-white/80 p-0.5 shadow-xs" onClick={(e) => e.stopPropagation()}>
      <span className="cursor-grab text-slate-400 pointer-coarse:hidden" title="Ziehen zum Verschieben">
        <GripVertical size={15} />
      </span>
      <button className="icon-btn h-6 w-6 pointer-coarse:h-9 pointer-coarse:w-9" title={a.activityType === 'primary' ? 'Nach links' : 'Nach oben'} onClick={() => shift(a, -1)}>
        <ChevronLeft size={13} className={a.activityType === 'primary' ? '' : 'rotate-90'} />
      </button>
      <button className="icon-btn h-6 w-6 pointer-coarse:h-9 pointer-coarse:w-9" title={a.activityType === 'primary' ? 'Nach rechts' : 'Nach unten'} onClick={() => shift(a, 1)}>
        <ChevronRight size={13} className={a.activityType === 'primary' ? '' : 'rotate-90'} />
      </button>
      <button className="icon-btn h-6 w-6 pointer-coarse:h-9 pointer-coarse:w-9" title="Bearbeiten (Name, Beschreibung, Farbe)" onClick={() => onEdit(a)}>
        <Pencil size={13} />
      </button>
      <button className="icon-btn h-6 w-6 pointer-coarse:h-9 pointer-coarse:w-9" title="Duplizieren" onClick={() => onDuplicate(a)}>
        <Copy size={13} />
      </button>
      <button
        className="icon-btn h-6 w-6 pointer-coarse:h-9 pointer-coarse:w-9"
        title={a.activityType === 'primary' ? 'Zu unterstützenden Aktivitäten verschieben' : 'Zu primären Aktivitäten verschieben'}
        onClick={() => toggleType(a)}
      >
        <ArrowDownUp size={13} />
      </button>
      <button className="icon-btn h-6 w-6 pointer-coarse:h-9 pointer-coarse:w-9 hover:text-red-600" title="Löschen" onClick={() => onDelete(a)}>
        <Trash2 size={13} />
      </button>
    </div>
  );

  const RowLabel = ({ type, label }: { type: ActivityType; label: string }) => (
    <div className="mb-1 flex items-center gap-1.5">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
      <button
        className="icon-btn h-6 w-6 rounded-full border border-slate-300 bg-white text-brand-700 hover:border-brand-600 hover:bg-brand-50 pointer-coarse:h-9 pointer-coarse:w-9"
        title={type === 'primary' ? 'Primäre Aktivität hinzufügen' : 'Unterstützende Aktivität hinzufügen'}
        aria-label={type === 'primary' ? 'Primäre Aktivität hinzufügen' : 'Unterstützende Aktivität hinzufügen'}
        onClick={() => onAdd(type)}
        data-testid={`add-${type}`}
      >
        <Plus size={14} />
      </button>
    </div>
  );

  /** Bearbeiten-Stift, der auch außerhalb des Bearbeitungsmodus sichtbar ist. */
  const QuickEdit = ({ a }: { a: ActivityWithProcesses }) =>
    editMode ? null : (
      <button
        className="icon-btn h-6 w-6 shrink-0 text-slate-500 hover:bg-white/70 pointer-coarse:h-9 pointer-coarse:w-9"
        title={`„${a.name}" bearbeiten`}
        aria-label={`${a.name} bearbeiten`}
        onClick={(e) => {
          e.stopPropagation();
          onEdit(a);
        }}
        data-testid="activity-edit"
      >
        <Pencil size={13} />
      </button>
    );

  const ProcessLinks = ({ a, max, inline }: { a: ActivityWithProcesses; max: number; inline?: boolean }) => (
    <div className={inline ? 'flex flex-wrap gap-x-1 gap-y-1' : 'flex flex-col gap-0.5'}>
      {a.processes.slice(0, max).map((p) => (
        <button
          key={p.id}
          disabled={editMode}
          className={`truncate text-left text-xs text-slate-700 hover:text-brand-800 hover:underline disabled:no-underline pointer-coarse:py-1 pointer-coarse:text-sm ${
            inline ? 'rounded border border-black/5 bg-white/60 px-1.5 py-0.5' : ''
          }`}
          title={`${p.name} öffnen${p.diagramCount ? ` (${p.diagramCount} Diagramm${p.diagramCount > 1 ? 'e' : ''})` : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/prozess/${p.id}`);
          }}
        >
          {p.diagramCount > 0 && <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-brand-600 align-middle" />}
          {p.name}
        </button>
      ))}
      {a.processes.length > max && <span className="text-xs text-slate-500">+ {a.processes.length - max} weitere</span>}
      {a.processes.length === 0 && <span className="text-xs italic text-slate-400">Keine Prozesse</span>}
    </div>
  );

  return (
    <div className="flex gap-0" data-testid="value-chain">
      <div className="min-w-0 flex-1">
        <RowLabel type="supporting" label={settings.supportingLabel || 'Unterstützende Aktivitäten'} />
        <div
          className={`flex flex-col gap-1.5 rounded-lg ${dropHint === 'zone-supporting' ? 'bg-brand-50 outline-2 outline-dashed outline-brand-500' : ''}`}
          style={{ minHeight: editMode ? 48 : undefined }}
          {...zoneProps('supporting')}
        >
          {supporting.map((a) => {
            const height = liveSize[a.id]?.height ?? a.displayConfig.height ?? 64;
            return (
              <div
                key={a.id}
                {...dndProps(a)}
                onClick={() => !editMode && navigate(`/bereich/${a.id}`)}
                className={`group relative flex cursor-pointer items-stretch rounded-md border border-black/10 transition-shadow hover:shadow-md ${
                  dragId === a.id ? 'opacity-40' : ''
                } ${dropHint === a.id ? 'ring-2 ring-brand-500' : ''}`}
                style={{ background: a.color, minHeight: height }}
                title={a.description || a.name}
                data-testid="activity-supporting"
              >
                <div className="flex w-56 shrink-0 items-center justify-between gap-2 border-r border-black/10 px-3 py-2">
                  <span className="text-sm font-semibold leading-tight text-slate-800">{a.name}</span>
                  <QuickEdit a={a} />
                </div>
                <div className={`min-w-0 flex-1 overflow-hidden px-3 py-2 ${editMode ? "pr-52 pointer-coarse:pr-80" : ""}`}>
                  <ProcessLinks a={a} max={14} inline />
                </div>
                {editMode && (
                  <div className="absolute right-1.5 top-1.5">
                    <EditTools a={a} />
                  </div>
                )}
                {editMode && (
                  <div
                    className="absolute -bottom-1 left-0 right-0 h-2 cursor-row-resize touch-none pointer-coarse:-bottom-2 pointer-coarse:h-5"
                    title="Höhe ändern"
                    onPointerDown={(e) => startResize(e, a, 'y')}
                    onClick={(e) => e.stopPropagation()}
                  />
                )}
              </div>
            );
          })}
          {supporting.length === 0 && <div className="rounded-md border border-dashed border-slate-300 p-3 text-center text-xs text-slate-400">Keine unterstützenden Aktivitäten</div>}
        </div>

        <div className="mt-4">
          <RowLabel type="primary" label={settings.primaryLabel || 'Primäre Aktivitäten'} />
        </div>
        <div
          ref={primaryRow}
          className={`flex min-h-64 gap-0 rounded-lg ${dropHint === 'zone-primary' ? 'bg-brand-50 outline-2 outline-dashed outline-brand-500' : ''}`}
          {...zoneProps('primary')}
        >
          {primary.map((a, i) => {
            const width = liveSize[a.id]?.width ?? a.displayConfig.width ?? 1;
            return (
              <div key={a.id} className="relative flex" style={{ flex: `${width} 1 0`, minWidth: 0, marginLeft: i === 0 ? 0 : -6 }}>
                <div
                  {...dndProps(a)}
                  onClick={() => !editMode && navigate(`/bereich/${a.id}`)}
                  className={`group flex w-full cursor-pointer flex-col py-3 pl-6 pr-7 transition-[filter] hover:brightness-[0.97] ${
                    i === 0 ? 'vc-chevron-first pl-3' : 'vc-chevron'
                  } ${dragId === a.id ? 'opacity-40' : ''} ${dropHint === a.id ? 'brightness-90' : ''}`}
                  style={{ background: a.color }}
                  title={a.description || a.name}
                  data-testid="activity-primary"
                >
                  <div className="mb-2 flex items-start justify-between gap-1">
                    <span className="text-sm font-semibold leading-tight text-slate-800">{a.name}</span>
                    <QuickEdit a={a} />
                  </div>
                  {editMode && (
                    <div className="mb-2">
                      <EditTools a={a} />
                    </div>
                  )}
                  <div className="min-h-0 flex-1 overflow-hidden">
                    <ProcessLinks a={a} max={MAX_PROCESSES_PRIMARY} />
                  </div>
                </div>
                {editMode && (
                  <div
                    className="absolute -right-1 bottom-0 top-0 z-10 w-2 cursor-col-resize touch-none hover:bg-brand-500/30 pointer-coarse:-right-2.5 pointer-coarse:w-5 pointer-coarse:bg-brand-500/15"
                    title="Breite ändern"
                    onPointerDown={(e) => startResize(e, a, 'x')}
                  />
                )}
              </div>
            );
          })}
          {primary.length === 0 && (
            <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-slate-300 p-6 text-xs text-slate-400">Keine primären Aktivitäten</div>
          )}
        </div>
      </div>
      {showMargin && (
        <div className="ml-1 mt-5 flex w-20 shrink-0 items-center justify-center bg-slate-300/70 [clip-path:polygon(0_0,55%_0,100%_50%,55%_100%,0_100%)]" title="Gewinnspanne (Marge)">
          <span className="-ml-4 rotate-180 text-xs font-semibold uppercase tracking-widest text-slate-600 [writing-mode:vertical-rl]">{settings.marginLabel || 'Gewinnspanne'}</span>
        </div>
      )}
    </div>
  );
}
