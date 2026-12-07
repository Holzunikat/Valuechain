import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, ExternalLink, FilePlus2, Link2, Pencil, Search, Trash2, Upload } from 'lucide-react';
import type { DiagramSummary } from '../../../../shared/types';
import { looksLikeBpmn } from '../../../../shared/bpmnText';
import { api, errorMessage } from '../../api/client';
import { useApp, useProject } from '../../AppContext';
import { Dialog } from '../../components/Dialog';
import { useFeedback } from '../../components/feedback';
import { formatDate, readFileAsText } from '../../lib/download';

/**
 * Process library: all BPMN diagrams of the project, independent of the company structure.
 * With `linkToProcessId` the dialog acts as a picker to link existing diagrams.
 */
export function LibraryDialog({
  onClose,
  linkToProcessId,
  excludeIds = [],
  onLinked,
}: {
  onClose: () => void;
  linkToProcessId?: string;
  excludeIds?: string[];
  onLinked?: () => void;
}) {
  const project = useProject();
  const { bumpData } = useApp();
  const navigate = useNavigate();
  const { toast, confirm, prompt } = useFeedback();
  const [list, setList] = useState<DiagramSummary[] | null>(null);
  const [q, setQ] = useState('');
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () =>
    api
      .get<DiagramSummary[]>(`/api/projects/${project.id}/diagrams`)
      .then(setList)
      .catch((e) => toast(errorMessage(e), 'error'));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const n = q.toLocaleLowerCase('de-DE');
    return (list ?? []).filter(
      (d) => (!onlyUnassigned || d.usage.length === 0) && (!n || d.name.toLocaleLowerCase('de-DE').includes(n) || d.description.toLocaleLowerCase('de-DE').includes(n)),
    );
  }, [list, q, onlyUnassigned]);

  const act = async (fn: () => Promise<unknown>, msg?: string) => {
    try {
      await fn();
      if (msg) toast(msg);
      bumpData();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
    load();
  };

  const open = (d: DiagramSummary) => {
    onClose();
    navigate(`/diagramm/${d.id}`);
  };

  const importFile = async (file: File) => {
    try {
      const xml = await readFileAsText(file);
      if (!looksLikeBpmn(xml)) throw new Error('Die Datei enthält kein gültiges BPMN-2.0-XML.');
      const name = file.name.replace(/\.(bpmn|xml)$/i, '');
      act(() => api.post(`/api/projects/${project.id}/diagrams`, { name, xml }), `„${name}" importiert.`);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <Dialog title={linkToProcessId ? 'Bestehendes Diagramm verknüpfen' : 'Prozessbibliothek'} onClose={onClose} width="max-w-4xl">
      <p className="mb-3 text-sm text-slate-500">
        Alle BPMN-Diagramme des Projekts – unabhängig von der Unternehmensstruktur. Ein Diagramm kann mehreren Prozessen zugeordnet sein; nicht zugeordnete Diagramme bleiben hier erhalten.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-8" placeholder="Diagramme durchsuchen …" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          <input type="checkbox" checked={onlyUnassigned} onChange={(e) => setOnlyUnassigned(e.target.checked)} /> Nur nicht zugeordnete
        </label>
        {!linkToProcessId && (
          <>
            <button
              className="btn"
              onClick={async () => {
                const name = await prompt({ title: 'Neues Diagramm', label: 'Name des Diagramms', confirmLabel: 'Anlegen' });
                if (name) act(() => api.post(`/api/projects/${project.id}/diagrams`, { name }), 'Diagramm angelegt.');
              }}
            >
              <FilePlus2 size={15} /> Neu
            </button>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              <Upload size={15} /> BPMN importieren
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".bpmn,.xml"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importFile(f);
                e.target.value = '';
              }}
            />
          </>
        )}
      </div>
      {!list && <div className="py-6 text-center text-sm text-slate-500">Wird geladen …</div>}
      {list && filtered.length === 0 && <div className="py-6 text-center text-sm text-slate-500">Keine Diagramme gefunden.</div>}
      <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
        {filtered.map((d) => {
          const excluded = excludeIds.includes(d.id);
          return (
            <li key={d.id} className="flex items-center gap-3 px-3 py-2" data-testid="library-item">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-slate-900">{d.name}</div>
                <div className="truncate text-xs text-slate-500">
                  {d.usage.length === 0 ? (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">Nicht zugeordnet</span>
                  ) : (
                    d.usage.map((u) => `${u.activityName} / ${u.processName}`).join(' · ')
                  )}
                  <span className="ml-2 text-slate-400">Rev. {d.revision} · {formatDate(d.updatedAt)}</span>
                </div>
              </div>
              {linkToProcessId ? (
                <button
                  className="btn-primary"
                  disabled={excluded}
                  onClick={async () => {
                    try {
                      await api.post(`/api/processes/${linkToProcessId}/links`, { diagramId: d.id });
                      toast(`„${d.name}" verknüpft.`);
                      onLinked?.();
                      onClose();
                    } catch (e) {
                      toast(errorMessage(e), 'error');
                    }
                  }}
                >
                  <Link2 size={14} /> {excluded ? 'Bereits verknüpft' : 'Verknüpfen'}
                </button>
              ) : (
                <div className="flex shrink-0 items-center gap-0.5">
                  <button className="icon-btn" title="Öffnen" onClick={() => open(d)}>
                    <ExternalLink size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    title="Umbenennen"
                    onClick={async () => {
                      const name = await prompt({ title: 'Diagramm umbenennen', label: 'Name', value: d.name });
                      if (name) act(() => api.patch(`/api/diagrams/${d.id}`, { name }));
                    }}
                  >
                    <Pencil size={15} />
                  </button>
                  <button className="icon-btn" title="Als unabhängige Kopie duplizieren" onClick={() => act(() => api.post(`/api/diagrams/${d.id}/duplicate`), 'Kopie erstellt.')}>
                    <Copy size={15} />
                  </button>
                  <button
                    className="icon-btn hover:text-red-600"
                    title="Endgültig löschen"
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Diagramm endgültig löschen',
                        message: (
                          <>
                            <p>
                              <b>{d.name}</b> wird mit allen Elementdetails und Versionen dauerhaft gelöscht.
                            </p>
                            {d.usage.length > 0 && <p className="mt-2 text-red-700">Es ist {d.usage.length} Prozess(en) zugeordnet; diese Verknüpfungen werden entfernt.</p>}
                          </>
                        ),
                        confirmLabel: 'Endgültig löschen',
                        danger: true,
                      });
                      if (ok) act(() => api.del(`/api/diagrams/${d.id}`), 'Diagramm gelöscht.');
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
