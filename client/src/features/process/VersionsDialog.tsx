import { useEffect, useState } from 'react';
import type { DiagramSummary, DiagramVersion } from '../../../../shared/types';
import { api, errorMessage } from '../../api/client';
import { Dialog } from '../../components/Dialog';
import { useFeedback } from '../../components/feedback';
import { formatDate } from '../../lib/download';

export function VersionsDialog({ diagram, onClose, onRestored }: { diagram: DiagramSummary; onClose: () => void; onRestored: () => void }) {
  const { toast, confirm } = useFeedback();
  const [list, setList] = useState<DiagramVersion[] | null>(null);
  useEffect(() => {
    api.get<DiagramVersion[]>(`/api/diagrams/${diagram.id}/versions`).then(setList).catch((e) => toast(errorMessage(e), 'error'));
  }, [diagram.id, toast]);
  return (
    <Dialog title={`Versionen – ${diagram.name}`} onClose={onClose}>
      <p className="mb-3 text-xs text-slate-500">Versionen entstehen automatisch (höchstens alle 10 Minuten) und beim manuellen Speichern. Die letzten 50 werden aufbewahrt.</p>
      {!list && <div className="text-sm text-slate-500">Wird geladen …</div>}
      {list?.length === 0 && <div className="text-sm text-slate-500">Noch keine Versionen vorhanden.</div>}
      <ul className="divide-y divide-slate-100">
        {list?.map((v) => (
          <li key={v.id} className="flex items-center justify-between py-2 text-sm">
            <div>
              <div className="font-medium">Revision {v.revision}</div>
              <div className="text-xs text-slate-500">
                {formatDate(v.createdAt)} · {v.comment}
              </div>
            </div>
            <button
              className="btn"
              onClick={async () => {
                const ok = await confirm({ title: 'Version wiederherstellen', message: `Revision ${v.revision} als aktuellen Stand wiederherstellen? Der aktuelle Stand bleibt als Version erhalten.`, confirmLabel: 'Wiederherstellen' });
                if (!ok) return;
                try {
                  await api.post(`/api/diagrams/${diagram.id}/versions/${v.id}/restore`);
                  toast('Version wiederhergestellt.');
                  onRestored();
                  onClose();
                } catch (e) {
                  toast(errorMessage(e), 'error');
                }
              }}
            >
              Wiederherstellen
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
