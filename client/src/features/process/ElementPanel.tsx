import { useEffect, useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import type { ChecklistItem, DiagramSummary, ElementMetadata, QualityControlData } from '../../../../shared/types';
import { ELEMENT_METADATA_FIELDS, QC_FIELDS } from '../../../../shared/metadataFields';
import type { EditorApi, SelectedElement } from '../../bpmn/editorApi';
import { typeLabel } from '../../bpmn/typeLabels';

function Field({ label, value, onChange, multiline, placeholder }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; placeholder?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      {multiline ? (
        <textarea className="input min-h-16 text-[13px]" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className="input text-[13px]" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

function Section({ title, children, defaultOpen = true }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group border-t border-slate-100 py-2">
      <summary className="cursor-pointer select-none py-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</summary>
      <div className="mt-2 space-y-2.5">{children}</div>
    </details>
  );
}

export function ElementPanel({
  api,
  element,
  library,
  onOpenDiagram,
}: {
  api: EditorApi;
  element: SelectedElement;
  library: DiagramSummary[];
  onOpenDiagram: (id: string) => void;
}) {
  const [name, setName] = useState(element.name);
  const [meta, setMeta] = useState<ElementMetadata>(() => api.getMetadata(element.id));

  useEffect(() => {
    setMeta(api.getMetadata(element.id));
  }, [api, element.id]);
  useEffect(() => {
    setName(element.name);
  }, [element.id, element.name]);

  const update = (patch: Partial<ElementMetadata>) => {
    const next = { ...meta, ...patch };
    setMeta(next);
    api.setMetadata(element.id, next);
  };
  const updateQc = (patch: Partial<QualityControlData>) => update({ qc: { ...(meta.qc ?? {}), ...patch } });
  const checklist: ChecklistItem[] = Array.isArray(meta.checklist) ? meta.checklist : [];
  const isConnection = !!element.raw?.waypoints;
  const isContainer = element.type === 'bpmn:Participant' || element.type === 'bpmn:Lane';
  const documentable = !isConnection && element.type !== 'bpmn:TextAnnotation' && element.type !== 'bpmn:Group';
  const commitName = () => name !== element.name && api.setName(element.id, name);

  return (
    <div className="space-y-3 text-sm" data-testid="element-panel">
      <div>
        <div className="text-[11px] font-medium uppercase tracking-wide text-brand-700">{typeLabel(element.type)}</div>
        <div className="truncate text-[11px] text-slate-400" title="Stabile Element-ID">ID: {element.id}</div>
      </div>
      <div>
        <label className="label">{isConnection ? 'Beschriftung' : 'Bezeichnung'}</label>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          data-testid="element-name"
        />
      </div>
      {element.laneNames.length > 0 && (
        <div className="rounded-md bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
          Organisatorische Zuständigkeit (aus Swimlane): <b>{element.laneNames.join(', ')}</b>
        </div>
      )}

      {element.type === 'bpmn:CallActivity' && (
        <div className="rounded-md border border-sky-200 bg-sky-50 p-2.5">
          <label className="label">Referenzierter Prozess (Diagramm)</label>
          <div className="flex gap-1.5">
            <select className="input text-[13px]" value={meta.linkedDiagramId ?? ''} onChange={(e) => update({ linkedDiagramId: e.target.value || undefined })}>
              <option value="">– keine Referenz –</option>
              {library.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <button className="btn" disabled={!meta.linkedDiagramId} title="Referenziertes Diagramm öffnen" onClick={() => meta.linkedDiagramId && onOpenDiagram(meta.linkedDiagramId)}>
              <ExternalLink size={14} />
            </button>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Prozessübergreifende Verweise erfolgen über Aufrufaktivitäten – nicht über Sequenzflüsse zwischen Diagrammen.</p>
        </div>
      )}

      {documentable && (
        <>
          <Section title="Dokumentation">
            {ELEMENT_METADATA_FIELDS.slice(0, 2).map((f) => (
              <Field
                key={f.key}
                label={f.label}
                multiline={f.multiline}
                value={(meta[f.key] as string) ?? ''}
                placeholder={f.key === 'responsible' && element.laneNames.length ? `Aus Swimlane: ${element.laneNames.join(', ')}` : f.placeholder}
                onChange={(v) => update({ [f.key]: v })}
              />
            ))}
          </Section>
          {!isContainer && (
            <Section title="Arbeitsdetails" defaultOpen={element.isTask}>
              {ELEMENT_METADATA_FIELDS.slice(2).map((f) => (
                <Field key={f.key} label={f.label} multiline={f.multiline} value={(meta[f.key] as string) ?? ''} placeholder={f.placeholder} onChange={(v) => update({ [f.key]: v })} />
              ))}
              {typeof meta.links === 'string' && meta.links.trim() && (
                <ul className="space-y-0.5 text-xs">
                  {meta.links
                    .split(/\n/)
                    .map((l) => l.trim())
                    .filter((l) => /^https?:\/\//i.test(l))
                    .map((l) => (
                      <li key={l}>
                        <a href={l} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                          {l}
                        </a>
                      </li>
                    ))}
                </ul>
              )}
            </Section>
          )}
          {!isContainer && (
            <Section title="Checkliste" defaultOpen={checklist.length > 0}>
              {checklist.map((c, i) => (
                <div key={c.id} className="flex items-center gap-1.5">
                  <span className="w-5 text-right text-xs text-slate-400">{i + 1}.</span>
                  <input
                    className="input py-1 text-[13px]"
                    value={c.text}
                    onChange={(e) => update({ checklist: checklist.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)) })}
                  />
                  <button className="icon-btn" title="Prüfpunkt entfernen" onClick={() => update({ checklist: checklist.filter((x) => x.id !== c.id) })}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <button className="btn-ghost text-xs" onClick={() => update({ checklist: [...checklist, { id: Math.random().toString(36).slice(2, 10), text: '' }] })}>
                <Plus size={13} /> Prüfpunkt hinzufügen
              </button>
              <p className="text-[11px] text-slate-400">Checklisten dokumentieren den Prozess – sie sind keine Auftragsabwicklung.</p>
            </Section>
          )}
          {element.isTask &&
            (meta.qc ? (
              <Section title="Qualitätskontrolle">
                {QC_FIELDS.map((f) => (
                  <Field key={f.key} label={f.label} multiline={f.multiline} value={(meta.qc?.[f.key as keyof QualityControlData] as string) ?? ''} onChange={(v) => updateQc({ [f.key]: v })} />
                ))}
                <button className="btn-ghost text-xs text-red-600" onClick={() => update({ qc: undefined })}>
                  Qualitätskontroll-Angaben entfernen
                </button>
              </Section>
            ) : (
              <button className="btn w-full justify-center" onClick={() => update({ qc: {} })}>
                Als Qualitätskontrolle dokumentieren
              </button>
            ))}
        </>
      )}
    </div>
  );
}
