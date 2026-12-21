import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import type { ActivityWithProcesses, Process, ProcessMetadata, ProcessStatus } from '../../../../shared/types';
import { PROCESS_STATUS_LABELS } from '../../../../shared/types';
import { api, errorMessage } from '../../api/client';
import { useProject } from '../../AppContext';
import { formatDate } from '../../lib/download';
import { useFeedback } from '../../components/feedback';
import { registerSyncParticipant } from '../../lib/sync';

type Form = Pick<Process, 'name' | 'description' | 'owner' | 'status'> & ProcessMetadata;

export function ProcessInfoPanel({ process, onSaved }: { process: Process; onSaved: (p: Process) => void }) {
  const project = useProject();
  const { toast } = useFeedback();
  const [form, setForm] = useState<Form>(() => ({ name: process.name, description: process.description, owner: process.owner, status: process.status, ...process.metadata }));
  const [all, setAll] = useState<ActivityWithProcesses[]>([]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(form);

  useEffect(() => {
    setForm({ name: process.name, description: process.description, owner: process.owner, status: process.status, ...process.metadata });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [process.id]);
  useEffect(() => {
    api.get<{ activities: ActivityWithProcesses[] }>(`/api/projects/${project.id}/value-chain`).then((r) => setAll(r.activities)).catch(() => undefined);
  }, [project.id]);

  const persist = async (f: Form): Promise<boolean> => {
    timer.current = null;
    if (!f.name.trim()) return true;
    setSaveState('saving');
    try {
      const { name, description, owner, status, ...metadata } = f;
      const p = await api.patch<Process>(`/api/processes/${process.id}`, { name: name.trim(), description, owner, status, metadata });
      setSaveState('saved');
      onSaved(p);
      return true;
    } catch (e) {
      setSaveState('idle');
      toast(errorMessage(e), 'error');
      return false;
    }
  };
  const set = (patch: Partial<Form>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setForm(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => persist(latest.current), 700);
  };
  useEffect(() => {
    latest.current = form;
  });
  const persistRef = useRef(persist);
  useEffect(() => {
    persistRef.current = persist;
  });
  useEffect(
    () =>
      registerSyncParticipant({
        isDirty: () => timer.current !== null,
        flush: async () => {
          if (!timer.current) return true;
          clearTimeout(timer.current);
          timer.current = null;
          return persistRef.current(latest.current);
        },
      }),
    [],
  );

  const related = form.relatedProcessIds ?? [];
  const procName = new Map(all.flatMap((a) => a.processes.map((p) => [p.id, `${a.name} / ${p.name}`] as const)));
  const field = (key: keyof Form, label: string, multiline = false) => (
    <div>
      <label className="label">{label}</label>
      {multiline ? (
        <textarea className="input min-h-16 text-[13px]" value={(form[key] as string) ?? ''} onChange={(e) => set({ [key]: e.target.value } as Partial<Form>)} />
      ) : (
        <input className="input text-[13px]" value={(form[key] as string) ?? ''} onChange={(e) => set({ [key]: e.target.value } as Partial<Form>)} />
      )}
    </div>
  );

  return (
    <div className="space-y-2.5 text-sm" data-testid="process-info">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span title="Automatisch erzeugte, stabile Prozess-ID">ID: {process.id.slice(0, 8)}…</span>
        <span>{saveState === 'saving' ? 'Wird gespeichert …' : saveState === 'saved' ? 'Gespeichert' : ''}</span>
      </div>
      {field('name', 'Prozessname *')}
      {field('description', 'Beschreibung', true)}
      {field('objective', 'Ziel', true)}
      <div className="grid grid-cols-2 gap-2">
        {field('owner', 'Prozessverantwortlich')}
        {field('department', 'Verantwortliche Abteilung')}
      </div>
      {field('trigger', 'Auslöser')}
      <div className="grid grid-cols-2 gap-2">
        {field('input', 'Input', true)}
        {field('output', 'Output', true)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {field('version', 'Version')}
        <div>
          <label className="label">Status</label>
          <select className="input text-[13px]" value={form.status} onChange={(e) => set({ status: e.target.value as ProcessStatus })}>
            {Object.entries(PROCESS_STATUS_LABELS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label">Verwandte Prozesse</label>
        <div className="mb-1.5 flex flex-wrap gap-1">
          {related.map((id) => (
            <span key={id} className="inline-flex items-center gap-1 rounded bg-slate-100 py-0.5 pl-1.5 pr-0.5 text-xs">
              <Link to={`/prozess/${id}`} className="hover:underline">
                {procName.get(id) ?? 'Unbekannter Prozess'}
              </Link>
              <button className="rounded p-0.5 hover:bg-slate-200" title="Entfernen" onClick={() => set({ relatedProcessIds: related.filter((x) => x !== id) })}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
        <select className="input text-[13px]" value="" onChange={(e) => e.target.value && set({ relatedProcessIds: [...related, e.target.value] })}>
          <option value="">Prozess hinzufügen …</option>
          {all.map((a) => (
            <optgroup key={a.id} label={a.name}>
              {a.processes
                .filter((p) => p.id !== process.id && !related.includes(p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2 pt-1 text-xs text-slate-500">
        <div>
          <div className="label">Erstellt</div>
          {formatDate(process.createdAt)}
        </div>
        <div>
          <div className="label">Zuletzt geändert</div>
          {formatDate(process.updatedAt)}
        </div>
      </div>
    </div>
  );
}
