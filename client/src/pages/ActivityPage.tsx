import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowRightLeft, ArrowUp, Copy, FilePlus2, GripVertical, LayoutGrid, Link2, List, MoreHorizontal, Pencil, Plus, Search, Trash2, Workflow } from 'lucide-react';
import type { ProcessSummary, ValueChainActivity } from '../../../shared/types';
import { api, errorMessage } from '../api/client';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { useFeedback } from '../components/feedback';
import { Menu, MenuItem, MenuSeparator } from '../components/Menu';
import { MoveProcessDialog, ProcessEditDialog, StatusBadge } from '../features/process/ProcessDialogs';
import { LibraryDialog } from '../features/library/LibraryDialog';
import { formatDate } from '../lib/download';
import { useApp } from '../AppContext';

const VIEW_KEY = 'vc.processView';

export function ActivityPage() {
  const { activityId } = useParams();
  const navigate = useNavigate();
  const { dataVersion } = useApp();
  const { toast, confirm, prompt } = useFeedback();
  const [activity, setActivity] = useState<ValueChainActivity | null>(null);
  const [processes, setProcesses] = useState<ProcessSummary[]>([]);
  const [q, setQ] = useState('');
  const [view, setView] = useState<'cards' | 'list'>(() => {
    try {
      return (localStorage.getItem(VIEW_KEY) as 'cards' | 'list') || 'cards';
    } catch {
      return 'cards';
    }
  });
  const [editing, setEditing] = useState<ProcessSummary | 'new' | null>(null);
  const [moving, setMoving] = useState<ProcessSummary | null>(null);
  const [linking, setLinking] = useState<ProcessSummary | null>(null);
  const [dragId, setDragIdState] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  const setDragId = (id: string | null) => {
    dragRef.current = id;
    setDragIdState(id);
  };
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.get<{ activity: ValueChainActivity; processes: ProcessSummary[] }>(`/api/activities/${activityId}`);
      setActivity(r.activity);
      setProcesses(r.processes);
    } catch {
      setNotFound(true);
    }
  }, [activityId]);
  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const setViewPersist = (v: 'cards' | 'list') => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* ignore */
    }
  };

  const run = async (fn: () => Promise<unknown>, msg?: string) => {
    try {
      await fn();
      if (msg) toast(msg);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
    load();
  };

  const filtered = useMemo(() => {
    const n = q.trim().toLocaleLowerCase('de-DE');
    return n ? processes.filter((p) => [p.name, p.description, p.owner].some((s) => s.toLocaleLowerCase('de-DE').includes(n))) : processes;
  }, [processes, q]);

  if (notFound) return <div className="p-8 text-sm text-slate-500">Aktivität nicht gefunden.</div>;
  if (!activity) return <div className="p-8 text-sm text-slate-500">Wird geladen …</div>;

  const reorderable = !q.trim();
  const onDrop = (targetId: string) => {
    const src = dragRef.current;
    if (!src || src === targetId) return;
    const ids = processes.map((p) => p.id).filter((id) => id !== src);
    ids.splice(ids.indexOf(targetId), 0, src);
    setProcesses(ids.map((id) => processes.find((p) => p.id === id)!));
    run(() => api.put(`/api/activities/${activity.id}/process-order`, { ids }));
  };

  /** Verschieben ohne Ziehen (Touch). */
  const shift = (id: string, dir: -1 | 1) => {
    const ids = processes.map((p) => p.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setProcesses(ids.map((x) => processes.find((p) => p.id === x)!));
    run(() => api.put(`/api/activities/${activity.id}/process-order`, { ids }));
  };

  const dnd = (p: ProcessSummary) =>
    reorderable
      ? {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', p.id);
            setDragId(p.id);
          },
          onDragEnd: () => setDragId(null),
          onDragOver: (e: DragEvent) => dragRef.current && e.preventDefault(),
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            onDrop(p.id);
            setDragId(null);
          },
        }
      : {};

  const actions = (p: ProcessSummary) => (
    <Menu button={<MoreHorizontal size={16} />} className="icon-btn" align="right" title="Aktionen">
      {(close) => (
        <>
          <MenuItem icon={<Pencil size={14} />} onClick={() => { close(); setEditing(p); }}>Bearbeiten / Umbenennen</MenuItem>
          <MenuItem icon={<Copy size={14} />} onClick={() => { close(); run(() => api.post(`/api/processes/${p.id}/duplicate`), 'Prozess dupliziert.'); }}>Duplizieren</MenuItem>
          <MenuItem icon={<ArrowRightLeft size={14} />} onClick={() => { close(); setMoving(p); }}>In andere Aktivität verschieben</MenuItem>
          {reorderable && (
            <>
              <MenuItem icon={<ArrowUp size={14} />} disabled={processes[0]?.id === p.id} onClick={() => { close(); shift(p.id, -1); }}>Nach vorne verschieben</MenuItem>
              <MenuItem icon={<ArrowDown size={14} />} disabled={processes[processes.length - 1]?.id === p.id} onClick={() => { close(); shift(p.id, 1); }}>Nach hinten verschieben</MenuItem>
            </>
          )}
          <MenuSeparator />
          <MenuItem icon={<FilePlus2 size={14} />} onClick={async () => {
            close();
            const name = await prompt({ title: 'Neues BPMN-Diagramm', label: 'Name des Diagramms', value: p.name, confirmLabel: 'Anlegen' });
            if (name) {
              try {
                await api.post(`/api/processes/${p.id}/diagrams`, { name });
                navigate(`/prozess/${p.id}`);
              } catch (e) { toast(errorMessage(e), 'error'); }
            }
          }}>Neues Diagramm erstellen</MenuItem>
          <MenuItem icon={<Link2 size={14} />} onClick={() => { close(); setLinking(p); }}>Bestehendes Diagramm verknüpfen</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Trash2 size={14} />} danger onClick={async () => {
            close();
            const ok = await confirm({
              title: 'Prozess löschen',
              message: <><p>Prozess <b>{p.name}</b> löschen?</p><p className="mt-2 text-slate-500">Die {p.diagramCount} verknüpften BPMN-Diagramme bleiben in der Prozessbibliothek erhalten.</p></>,
              confirmLabel: 'Löschen',
              danger: true,
            });
            if (ok) run(() => api.del(`/api/processes/${p.id}`), 'Prozess gelöscht.');
          }}>Löschen</MenuItem>
        </>
      )}
    </Menu>
  );

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-6xl px-6 py-5">
        <Breadcrumbs items={[{ label: 'Wertschöpfungskette', to: '/' }, { label: activity.name }]} />
        <div className="mb-4 mt-3 flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="h-9 w-2 rounded-full" style={{ background: activity.color }} />
            <div>
              <h1 className="text-xl font-semibold tracking-tight">{activity.name}</h1>
              <p className="text-sm text-slate-500">
                {activity.activityType === 'primary' ? 'Primäre Aktivität' : 'Unterstützende Aktivität'} · {processes.length} Prozesse
                {activity.description ? ` · ${activity.description}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className="input w-56 pl-8 pointer-coarse:w-44" placeholder="Prozesse filtern …" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="flex rounded-md border border-slate-300 bg-white p-0.5">
              <button className={`icon-btn ${view === 'cards' ? 'bg-slate-100 text-slate-900' : ''}`} title="Kartenansicht" onClick={() => setViewPersist('cards')}>
                <LayoutGrid size={15} />
              </button>
              <button className={`icon-btn ${view === 'list' ? 'bg-slate-100 text-slate-900' : ''}`} title="Listenansicht" onClick={() => setViewPersist('list')}>
                <List size={15} />
              </button>
            </div>
            <button className="btn-primary" onClick={() => setEditing('new')}>
              <Plus size={15} /> Prozess
            </button>
          </div>
        </div>

        {filtered.length === 0 && (
          <div className="card p-10 text-center text-sm text-slate-500">{q ? 'Keine Prozesse gefunden.' : 'Noch keine Prozesse. Legen Sie den ersten Prozess an.'}</div>
        )}

        {view === 'cards' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((p) => (
              <div
                key={p.id}
                {...dnd(p)}
                onClick={() => navigate(`/prozess/${p.id}`)}
                className={`card group flex cursor-pointer flex-col p-3.5 transition-shadow hover:shadow-md ${dragId === p.id ? 'opacity-40' : ''}`}
                data-testid="process-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{p.name}</h3>
                  <div onClick={(e) => e.stopPropagation()} className="flex items-center">
                    {reorderable && <GripVertical size={14} className="cursor-grab text-slate-300 opacity-0 group-hover:opacity-100 pointer-coarse:hidden" />}
                    {actions(p)}
                  </div>
                </div>
                <p className="mt-1 line-clamp-2 min-h-8 text-xs text-slate-500">{p.description || <span className="italic text-slate-400">Keine Beschreibung</span>}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <StatusBadge status={p.status} />
                  <span className="flex items-center gap-1" title="Verknüpfte BPMN-Diagramme">
                    <Workflow size={12} /> {p.diagramCount}
                  </span>
                  {p.owner && <span className="truncate">· {p.owner}</span>}
                </div>
                <div className="mt-1 text-[11px] text-slate-400">Geändert {formatDate(p.updatedAt)}</div>
              </div>
            ))}
          </div>
        ) : (
          filtered.length > 0 && (
            <table className="card w-full overflow-hidden text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="w-6" />
                  <th className="px-3 py-2 font-medium">Prozess</th>
                  <th className="px-3 py-2 font-medium">Verantwortlich</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Diagramme</th>
                  <th className="px-3 py-2 font-medium">Geändert</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} {...dnd(p)} onClick={() => navigate(`/prozess/${p.id}`)} className={`cursor-pointer hover:bg-slate-50 ${dragId === p.id ? 'opacity-40' : ''}`}>
                    <td className="pl-2 text-slate-300">{reorderable && <GripVertical size={14} className="cursor-grab pointer-coarse:hidden" />}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-900">{p.name}</div>
                      {p.description && <div className="line-clamp-1 text-xs text-slate-500">{p.description}</div>}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{p.owner || '–'}</td>
                    <td className="px-3 py-2"><StatusBadge status={p.status} /></td>
                    <td className="px-3 py-2 text-slate-600">{p.diagramCount}</td>
                    <td className="px-3 py-2 text-xs text-slate-500">{formatDate(p.updatedAt)}</td>
                    <td className="pr-2" onClick={(e) => e.stopPropagation()}>{actions(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
      </div>
      {editing && (
        <ProcessEditDialog
          process={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={async (v) => {
            if (editing === 'new') await run(() => api.post(`/api/activities/${activity.id}/processes`, v), 'Prozess angelegt.');
            else await run(() => api.patch(`/api/processes/${editing.id}`, v));
          }}
        />
      )}
      {moving && (
        <MoveProcessDialog
          currentActivityId={activity.id}
          onClose={() => setMoving(null)}
          onMove={(target) => run(() => api.patch(`/api/processes/${moving.id}`, { activityId: target }), 'Prozess verschoben.')}
        />
      )}
      {linking && <LibraryDialog linkToProcessId={linking.id} onClose={() => setLinking(null)} onLinked={load} />}
    </div>
  );
}
