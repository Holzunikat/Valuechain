import { useState } from 'react';
import type { ActivityType, ValueChainActivity } from '../../../../shared/types';
import { Trash2 } from 'lucide-react';
import { Dialog } from '../../components/Dialog';

export const ACTIVITY_COLORS = ['#e2e8f0', '#e7e5e4', '#dbeafe', '#dcfce7', '#fef3c7', '#fde68a', '#fed7aa', '#fecaca', '#e9d5ff', '#cffafe', '#fce7f3', '#d1fae5'];

export interface ActivityFormValues {
  name: string;
  description: string;
  color: string;
  activityType: ActivityType;
}

export function ActivityDialog({
  initial,
  title,
  onClose,
  onSave,
  onDelete,
}: {
  initial: Partial<ValueChainActivity> & { activityType: ActivityType };
  title: string;
  onClose: () => void;
  onSave: (v: ActivityFormValues) => Promise<void>;
  /** Nur beim Bearbeiten: Aktivität löschen. */
  onDelete?: () => void;
}) {
  const [v, setV] = useState<ActivityFormValues>({
    name: initial.name ?? '',
    description: initial.description ?? '',
    color: initial.color ?? (initial.activityType === 'primary' ? '#dbeafe' : '#e2e8f0'),
    activityType: initial.activityType,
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
      title={title}
      onClose={onClose}
      footer={
        <>
          {onDelete && (
            <button className="btn mr-auto text-red-600 hover:bg-red-50" onClick={onDelete} data-testid="activity-delete">
              <Trash2 size={15} /> Löschen
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Abbrechen
          </button>
          <button className="btn-primary" disabled={busy || !v.name.trim()} onClick={submit}>
            Speichern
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
          <label className="label">Name</label>
          <input className="input" value={v.name} maxLength={300} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </div>
        <div>
          <label className="label">Beschreibung</label>
          <textarea className="input min-h-20" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        </div>
        <div>
          <label className="label">Kategorie</label>
          <select className="input" value={v.activityType} onChange={(e) => setV({ ...v, activityType: e.target.value as ActivityType })}>
            <option value="primary">Primäre Aktivität</option>
            <option value="supporting">Unterstützende Aktivität</option>
          </select>
        </div>
        <div>
          <label className="label">Farbe</label>
          <div className="flex flex-wrap items-center gap-1.5">
            {ACTIVITY_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setV({ ...v, color: c })}
                className={`h-7 w-7 rounded-md border ${v.color === c ? 'ring-2 ring-brand-600 ring-offset-1' : 'border-slate-300'}`}
                style={{ background: c }}
                aria-label={`Farbe ${c}`}
              />
            ))}
            <input type="color" value={v.color} onChange={(e) => setV({ ...v, color: e.target.value })} className="h-7 w-10 cursor-pointer rounded border border-slate-300" title="Eigene Farbe" />
          </div>
        </div>
      </form>
    </Dialog>
  );
}
