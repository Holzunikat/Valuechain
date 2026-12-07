import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Diagram } from '../../../shared/types';
import { api, errorMessage } from '../api/client';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { Workspace } from '../features/process/Workspace';

/** A single diagram opened from the process library (also unassigned diagrams). */
export function DiagramPage() {
  const { diagramId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [diagram, setDiagram] = useState<Diagram | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setDiagram(await api.get<Diagram>(`/api/diagrams/${diagramId}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [diagramId]);
  useEffect(() => {
    load();
  }, [load]);

  if (error) return <div className="p-8 text-sm text-slate-500">{error}</div>;
  if (!diagram) return <div className="p-8 text-sm text-slate-500">Wird geladen …</div>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <Breadcrumbs items={[{ label: 'Wertschöpfungskette', to: '/' }, { label: 'Prozessbibliothek' }, { label: diagram.name }]} />
        <span className="text-xs text-slate-500">
          {diagram.usage.length === 0 ? (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">Keinem Prozess zugeordnet</span>
          ) : (
            <>
              Verwendet in:{' '}
              {diagram.usage.map((u, i) => (
                <span key={u.processId}>
                  {i > 0 && ', '}
                  <Link className="text-brand-700 hover:underline" to={`/prozess/${u.processId}?d=${diagram.id}`}>
                    {u.activityName} / {u.processName}
                  </Link>
                </span>
              ))}
            </>
          )}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <Workspace
          key={diagram.id}
          diagrams={[diagram]}
          layout={{ mode: 'single', visible: [diagram.id] }}
          onLayoutChange={() => undefined}
          onReload={load}
          onDeleted={() => navigate('/')}
          focus={{ diagramId: diagram.id, elementId: params.get('el') }}
        />
      </div>
    </div>
  );
}
