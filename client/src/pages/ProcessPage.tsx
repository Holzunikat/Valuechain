import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { FilePlus2, Link2, Plus, Upload } from 'lucide-react';
import type { Diagram, DiagramLayout, DiagramSummary, ProcessDetail } from '../../../shared/types';
import { looksLikeBpmn } from '../../../shared/bpmnText';
import { api, errorMessage } from '../api/client';
import { useApp } from '../AppContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { useFeedback } from '../components/feedback';
import { Menu, MenuItem } from '../components/Menu';
import { LibraryDialog } from '../features/library/LibraryDialog';
import { StatusBadge } from '../features/process/ProcessDialogs';
import { Workspace } from '../features/process/Workspace';
import { readFileAsText } from '../lib/download';

export function ProcessPage() {
  const { processId } = useParams();
  const [params] = useSearchParams();
  const { bumpData } = useApp();
  const { toast, prompt } = useFeedback();
  const [detail, setDetail] = useState<ProcessDetail | null>(null);
  const [layout, setLayout] = useState<DiagramLayout>({ mode: 'single', visible: [] });
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState('');
  const layoutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const focusDiagram = params.get('d');
  const focusElement = params.get('el');

  const load = useCallback(async () => {
    try {
      const d = await api.get<ProcessDetail>(`/api/processes/${processId}`);
      setDetail(d);
      return d;
    } catch (e) {
      setError(errorMessage(e));
      return null;
    }
  }, [processId]);

  useEffect(() => {
    setDetail(null);
    load().then((d) => {
      if (!d) return;
      const saved: DiagramLayout = d.layout ?? { mode: 'single', visible: d.diagrams.slice(0, 1).map((x) => x.id) };
      if (focusDiagram && d.diagrams.some((x) => x.id === focusDiagram) && !saved.visible.includes(focusDiagram)) {
        setLayout(saved.mode === 'single' ? { ...saved, visible: [focusDiagram] } : { ...saved, visible: [...saved.visible, focusDiagram], sizes: undefined });
      } else setLayout(saved);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processId, focusDiagram]);

  const changeLayout = (l: DiagramLayout) => {
    setLayout(l);
    if (layoutTimer.current) clearTimeout(layoutTimer.current);
    layoutTimer.current = setTimeout(() => api.put(`/api/processes/${processId}/layout`, l).catch(() => undefined), 800);
  };

  const showDiagram = (id: string) => changeLayout(layout.mode === 'single' ? { ...layout, visible: [id] } : { ...layout, visible: [...layout.visible, id], sizes: undefined });

  if (error) return <div className="p-8 text-sm text-slate-500">{error}</div>;
  if (!detail) return <div className="p-8 text-sm text-slate-500">Wird geladen …</div>;
  const { process, activity, diagrams } = detail;

  const createDiagram = async () => {
    const name = await prompt({ title: 'Neues BPMN-Diagramm', label: 'Name des Diagramms', value: diagrams.length ? `${process.name} ${diagrams.length + 1}` : process.name, confirmLabel: 'Anlegen' });
    if (!name) return;
    try {
      const d = await api.post<Diagram>(`/api/processes/${process.id}/diagrams`, { name });
      await load();
      showDiagram(d.id);
      bumpData();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const importDiagram = async (file: File) => {
    try {
      const xml = await readFileAsText(file);
      if (!looksLikeBpmn(xml)) throw new Error('Die Datei enthält kein gültiges BPMN-2.0-XML.');
      const d = await api.post<Diagram>(`/api/processes/${process.id}/diagrams`, { name: file.name.replace(/\.(bpmn|xml)$/i, ''), xml });
      await load();
      showDiagram(d.id);
      toast('Diagramm importiert.');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const addMenu = (
    <>
      <Menu button={<><Plus size={14} /> Diagramm</>} className="btn py-1 text-xs" title="Diagramm hinzufügen">
        {(close) => (
          <>
            <MenuItem icon={<FilePlus2 size={14} />} onClick={() => { close(); createDiagram(); }}>Neues Diagramm erstellen</MenuItem>
            <MenuItem icon={<Link2 size={14} />} onClick={() => { close(); setLinking(true); }}>Bestehendes Diagramm verknüpfen</MenuItem>
            <MenuItem icon={<Upload size={14} />} onClick={() => { close(); fileRef.current?.click(); }}>BPMN-Datei importieren</MenuItem>
          </>
        )}
      </Menu>
      <input ref={fileRef} type="file" accept=".bpmn,.xml" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importDiagram(f); e.target.value = ''; }} />
    </>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <div className="min-w-0">
          <Breadcrumbs items={[{ label: 'Wertschöpfungskette', to: '/' }, { label: activity.name, to: `/bereich/${activity.id}` }, { label: process.name }]} />
        </div>
        <StatusBadge status={process.status} />
        {process.owner && <span className="truncate text-xs text-slate-500">Verantwortlich: {process.owner}</span>}
      </div>
      <div className="min-h-0 flex-1">
        <Workspace
          key={process.id}
          diagrams={diagrams}
          layout={layout}
          onLayoutChange={changeLayout}
          onReload={load}
          process={process}
          activity={activity}
          onProcessSaved={(p) => setDetail((d) => (d ? { ...d, process: { ...d.process, ...p } } : d))}
          removeReference={async (d: DiagramSummary) => {
            try {
              await api.del(`/api/processes/${process.id}/links/${d.id}`);
              toast(`Verknüpfung zu „${d.name}" entfernt. Das Diagramm bleibt in der Prozessbibliothek.`);
              bumpData();
              load();
            } catch (e) {
              toast(errorMessage(e), 'error');
            }
          }}
          onReorder={async (ids) => {
            setDetail((d) => (d ? { ...d, diagrams: ids.map((id) => d.diagrams.find((x) => x.id === id)!).filter(Boolean) } : d));
            try {
              await api.put(`/api/processes/${process.id}/diagram-order`, { ids });
            } catch (e) {
              toast(errorMessage(e), 'error');
              load();
            }
          }}
          addMenu={addMenu}
          focus={{ diagramId: focusDiagram, elementId: focusElement }}
        />
      </div>
      {linking && (
        <LibraryDialog
          linkToProcessId={process.id}
          excludeIds={diagrams.map((d) => d.id)}
          onClose={() => setLinking(false)}
          onLinked={async () => {
            const d = await load();
            const newest = d?.diagrams.find((x) => !diagrams.some((o) => o.id === x.id));
            if (newest) showDiagram(newest.id);
            bumpData();
          }}
        />
      )}
    </div>
  );
}
