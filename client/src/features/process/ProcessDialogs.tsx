import { useEffect, useState } from 'react';
import type { ActivityWithProcesses, Process, ProcessStatus, ProcessSummary } from '../../../../shared/types';
import { PROCESS_STATUS_LABELS } from '../../../../shared/types';
import { Dialog } from '../../components/Dialog';
import { api } from '../../api/client';
import { useProject } from '../../AppContext';

export function StatusBadge({ status }: { status: ProcessStatus }) {
  const cls: Record<ProcessStatus, string> = {
    draft: 'bg-slate-100 text-slate-600',
    in_review: 'bg-amber-100 text-amber-800',
    released: 'bg-emerald-100 text-emerald-800',
    archived: 'bg-stone-200 text-stone-600',
  };
  return <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${cls[status]}`}>{PROCESS_STATUS_LABELS[status]}</span>;
}

export function ProcessEditDialog({
  process,
  onClose,
  onSave,
}: {
  process?: ProcessSummary | Process;
  onClose: () => void;
  onSave: (v: { name: string; description: string; owner: string; status: ProcessStatus }) => Promise<void>;
}) {
  const [v, setV] = useState({
    name: process?.name ?? '',
    description: process?.description ?? '',
    owner: process?.owner ?? '',
    status: process?.status ?? ('draft' as ProcessStatus),
  });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!v.name.trim()) return;
    setBusy(true);
    try {
      await onSave({ ...v, name: v.name.trim() });
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={process ? 'Prozess bearbeiten' : 'Neuer Prozess'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Abbrechen
          </button>
          <button className="btn-primary" disabled={busy || !v.name.trim()} onClick={submit}>
            {process ? 'Speichern' : 'Anlegen'}
          </button>
        </>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div>
          <label className="label">Prozessname *</label>
          <input className="input" value={v.name} maxLength={300} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </div>
        <div>
          <label className="label">Kurzbeschreibung</label>
          <textarea className="input min-h-20" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Verantwortlich</label>
            <input className="input" value={v.owner} maxLength={200} onChange={(e) => setV({ ...v, owner: e.target.value })} />
          </div>
          <div>
            <label className="label">Status</label>
            <select className="input" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as ProcessStatus })}>
              {Object.entries(PROCESS_STATUS_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

export function MoveProcessDialog({
  currentActivityId,
  onClose,
  onMove,
}: {
  currentActivityId: string;
  onClose: () => void;
  onMove: (activityId: string) => Promise<void>;
}) {
  const project = useProject();
  const [activities, setActivities] = useState<ActivityWithProcesses[]>([]);
  const [target, setTarget] = useState('');
  useEffect(() => {
    api.get<{ activities: ActivityWithProcesses[] }>(`/api/projects/${project.id}/value-chain`).then((r) => setActivities(r.activities));
  }, [project.id]);
  return (
    <Dialog
      title="Prozess verschieben"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Abbrechen
          </button>
          <button
            className="btn-primary"
            disabled={!target}
            onClick={async () => {
              await onMove(target);
              onClose();
            }}
          >
            Verschieben
          </button>
        </>
      }
    >
      <label className="label">Ziel-Aktivität der Wertschöpfungskette</label>
      <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">Bitte wählen …</option>
        {(['primary', 'supporting'] as const).map((t) => (
          <optgroup key={t} label={t === 'primary' ? 'Primäre Aktivitäten' : 'Unterstützende Aktivitäten'}>
            {activities
              .filter((a) => a.activityType === t && a.id !== currentActivityId)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <p className="mt-2 text-xs text-slate-500">Die verknüpften BPMN-Diagramme bleiben unverändert erhalten.</p>
    </Dialog>
  );
}
