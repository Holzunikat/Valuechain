import type { DB } from '../db/database.js';
import type { SearchResult } from '../../../shared/types.js';
import { extractBpmnElements } from '../../../shared/bpmnText.js';
import { ELEMENT_METADATA_FIELDS } from '../../../shared/metadataFields.js';
import { json } from '../repositories/rows.js';

const LIMIT = 60;

function norm(s: string): string {
  return s.toLocaleLowerCase('de-DE');
}

function snippet(text: string, q: string): string {
  const i = norm(text).indexOf(q);
  if (i < 0) return text.slice(0, 80);
  const start = Math.max(0, i - 30);
  return (start > 0 ? '…' : '') + text.slice(start, i + q.length + 50) + (i + q.length + 50 < text.length ? '…' : '');
}

const TYPE_LABELS: Record<string, string> = {
  task: 'Aufgabe',
  userTask: 'Benutzeraufgabe',
  manualTask: 'Manuelle Aufgabe',
  serviceTask: 'Serviceaufgabe',
  sendTask: 'Sendeaufgabe',
  receiveTask: 'Empfangsaufgabe',
  scriptTask: 'Skriptaufgabe',
  businessRuleTask: 'Geschäftsregel',
  callActivity: 'Aufrufaktivität',
  subProcess: 'Teilprozess',
  startEvent: 'Startereignis',
  endEvent: 'Endereignis',
  intermediateCatchEvent: 'Zwischenereignis',
  intermediateThrowEvent: 'Zwischenereignis',
  boundaryEvent: 'Angeheftetes Ereignis',
  exclusiveGateway: 'Gateway',
  parallelGateway: 'Gateway',
  inclusiveGateway: 'Gateway',
  eventBasedGateway: 'Gateway',
  complexGateway: 'Gateway',
  participant: 'Pool',
  lane: 'Swimlane',
  dataObjectReference: 'Datenobjekt',
  dataStoreReference: 'Datenspeicher',
  textAnnotation: 'Anmerkung',
  sequenceFlow: 'Sequenzfluss',
  messageFlow: 'Nachrichtenfluss',
};

/** Simple full scan search – fast enough for SMB-sized process landscapes. */
export function search(db: DB, projectId: string, rawQuery: string): SearchResult[] {
  const q = norm(rawQuery.trim());
  if (q.length < 2) return [];
  const results: SearchResult[] = [];
  const hit = (s: string | undefined | null) => !!s && norm(s).includes(q);

  const activities = db.prepare('SELECT id, name, description, activity_type FROM value_chain_activities WHERE project_id = ?').all(projectId) as Array<
    Record<string, string>
  >;
  const actName = new Map(activities.map((a) => [a.id, a.name]));
  for (const a of activities) {
    if (hit(a.name) || hit(a.description)) {
      results.push({
        kind: 'activity',
        id: a.id,
        title: a.name,
        subtitle: a.activity_type === 'primary' ? 'Primäre Aktivität' : 'Unterstützende Aktivität',
        activityId: a.id,
      });
    }
  }

  const processes = db.prepare('SELECT id, activity_id, name, description, owner, metadata FROM processes WHERE project_id = ?').all(projectId) as Array<
    Record<string, string>
  >;
  for (const p of processes) {
    const md = json<Record<string, string>>(p.metadata, {});
    const fields = [p.name, p.description, p.owner, md.department, md.objective, md.trigger];
    const m = fields.find((f) => hit(f));
    if (m) {
      results.push({
        kind: 'process',
        id: p.id,
        title: p.name,
        subtitle: `Prozess · ${actName.get(p.activity_id) ?? ''}`,
        activityId: p.activity_id,
        processId: p.id,
        match: m === p.name ? undefined : snippet(m, q),
      });
    }
  }

  // first linked process per diagram, for navigation
  const links = db
    .prepare(
      `SELECT l.diagram_id, l.process_id, p.activity_id, p.name AS process_name FROM process_diagram_links l
       JOIN processes p ON p.id = l.process_id WHERE p.project_id = ? ORDER BY p.display_order`,
    )
    .all(projectId) as Array<Record<string, string>>;
  const firstLink = new Map<string, Record<string, string>>();
  for (const l of links) if (!firstLink.has(l.diagram_id)) firstLink.set(l.diagram_id, l);

  const diagrams = db.prepare('SELECT id, name, description, bpmn_xml FROM bpmn_diagrams WHERE project_id = ?').all(projectId) as Array<
    Record<string, string>
  >;
  const metaRows = db
    .prepare(
      `SELECT m.diagram_id, m.element_id, m.data FROM diagram_element_metadata m
       JOIN bpmn_diagrams d ON d.id = m.diagram_id WHERE d.project_id = ?`,
    )
    .all(projectId) as Array<Record<string, string>>;
  const metaByDiagram = new Map<string, Map<string, Record<string, unknown>>>();
  for (const r of metaRows) {
    const m = metaByDiagram.get(r.diagram_id) ?? new Map();
    m.set(r.element_id, json(r.data, {}));
    metaByDiagram.set(r.diagram_id, m);
  }
  const searchable = ELEMENT_METADATA_FIELDS.filter((f) => f.searchable);

  for (const d of diagrams) {
    const link = firstLink.get(d.id);
    const nav = { diagramId: d.id, processId: link?.process_id, activityId: link?.activity_id };
    const where = link ? `${actName.get(link.activity_id) ?? ''} / ${link.process_name}` : 'Nicht zugeordnet';
    if (hit(d.name) || hit(d.description)) {
      results.push({ kind: 'diagram', id: d.id, title: d.name, subtitle: `Diagramm · ${where}`, ...nav });
    }
    const meta = metaByDiagram.get(d.id) ?? new Map();
    for (const el of extractBpmnElements(d.bpmn_xml)) {
      const md = meta.get(el.id) as Record<string, unknown> | undefined;
      let match: string | undefined;
      let matched = hit(el.name);
      if (!matched && md) {
        for (const f of searchable) {
          const v = md[f.key];
          if (typeof v === 'string' && hit(v)) {
            matched = true;
            match = `${f.label}: ${snippet(v, q)}`;
            break;
          }
        }
      }
      if (matched) {
        results.push({
          kind: 'element',
          id: `${d.id}:${el.id}`,
          title: el.name || el.id,
          subtitle: `${TYPE_LABELS[el.type] ?? el.type} · ${d.name} · ${where}`,
          elementId: el.id,
          match,
          ...nav,
        });
      }
      if (results.length > LIMIT * 2) break;
    }
  }
  const rank: Record<SearchResult['kind'], number> = { activity: 0, process: 1, diagram: 2, element: 3 };
  return results.sort((a, b) => rank[a.kind] - rank[b.kind]).slice(0, LIMIT);
}
