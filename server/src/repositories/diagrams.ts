import { randomUUID } from 'node:crypto';
import type { DB } from '../db/database.js';
import { nowIso } from '../db/database.js';
import type { Diagram, DiagramSummary, DiagramUsage, DiagramVersion, ElementMetadata } from '../../../shared/types.js';
import { extractBpmnElements } from '../../../shared/bpmnText.js';
import { json, mapDiagramSummary } from './rows.js';
import { HttpError } from '../http.js';

/** Minimum interval between automatic version snapshots. */
const AUTO_VERSION_INTERVAL_MS = 10 * 60 * 1000;
const MAX_VERSIONS_PER_DIAGRAM = 50;

function usageFor(db: DB, diagramIds: string[]): Map<string, DiagramUsage[]> {
  const map = new Map<string, DiagramUsage[]>();
  if (!diagramIds.length) return map;
  const rows = db
    .prepare(
      `SELECT l.diagram_id, p.id AS process_id, p.name AS process_name, a.id AS activity_id, a.name AS activity_name
       FROM process_diagram_links l
       JOIN processes p ON p.id = l.process_id
       JOIN value_chain_activities a ON a.id = p.activity_id
       WHERE l.diagram_id IN (SELECT value FROM json_each(?))
       ORDER BY a.name, p.name`,
    )
    .all(JSON.stringify(diagramIds)) as Array<Record<string, string>>;
  for (const r of rows) {
    const list = map.get(r.diagram_id) ?? [];
    list.push({ processId: r.process_id, processName: r.process_name, activityId: r.activity_id, activityName: r.activity_name });
    map.set(r.diagram_id, list);
  }
  return map;
}

export function listDiagrams(db: DB, projectId: string): DiagramSummary[] {
  const list = db
    .prepare('SELECT id, project_id, name, description, version, revision, created_at, updated_at FROM bpmn_diagrams WHERE project_id = ? ORDER BY name COLLATE NOCASE')
    .all(projectId)
    .map(mapDiagramSummary);
  const usage = usageFor(db, list.map((d) => d.id));
  return list.map((d) => ({ ...d, usage: usage.get(d.id) ?? [] }));
}

export function listDiagramsForProcess(db: DB, processId: string): DiagramSummary[] {
  const list = db
    .prepare(
      `SELECT d.id, d.project_id, d.name, d.description, d.version, d.revision, d.created_at, d.updated_at
       FROM process_diagram_links l JOIN bpmn_diagrams d ON d.id = l.diagram_id
       WHERE l.process_id = ? ORDER BY l.display_order, l.created_at`,
    )
    .all(processId)
    .map(mapDiagramSummary);
  const usage = usageFor(db, list.map((d) => d.id));
  return list.map((d) => ({ ...d, usage: usage.get(d.id) ?? [] }));
}

export function getDiagramRow(db: DB, id: string) {
  return db.prepare('SELECT * FROM bpmn_diagrams WHERE id = ?').get(id) as Record<string, unknown> | undefined;
}

export function getDiagram(db: DB, id: string): Diagram | undefined {
  const r = getDiagramRow(db, id);
  if (!r) return undefined;
  const summary = mapDiagramSummary(r);
  return {
    ...summary,
    usage: usageFor(db, [id]).get(id) ?? [],
    xml: r.bpmn_xml as string,
    metadata: getMetadataMap(db, id),
  };
}

export function createDiagram(
  db: DB,
  projectId: string,
  input: { name: string; xml: string; description?: string; version?: string },
): Diagram {
  const id = randomUUID();
  const now = nowIso();
  db.prepare(
    `INSERT INTO bpmn_diagrams (id, project_id, name, description, bpmn_xml, version, revision, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  ).run(id, projectId, input.name, input.description ?? '', input.xml, input.version ?? '1.0', now, now);
  return getDiagram(db, id)!;
}

export function updateDiagramInfo(
  db: DB,
  id: string,
  patch: { name?: string; description?: string; version?: string },
): Diagram | undefined {
  const r = getDiagramRow(db, id);
  if (!r) return undefined;
  db.prepare('UPDATE bpmn_diagrams SET name = ?, description = ?, version = ?, updated_at = ? WHERE id = ?').run(
    patch.name ?? r.name,
    patch.description ?? r.description,
    patch.version ?? r.version,
    nowIso(),
    id,
  );
  return getDiagram(db, id);
}

/**
 * Saves new BPMN XML with optimistic concurrency control.
 * Throws 409 if the client's base revision is outdated.
 */
export function saveDiagramXml(
  db: DB,
  id: string,
  xml: string,
  baseRevision: number,
  opts: { forceVersion?: boolean; comment?: string } = {},
): { revision: number; updatedAt: string } {
  return db.transaction(() => {
    const r = getDiagramRow(db, id);
    if (!r) throw new HttpError(404, 'Diagramm nicht gefunden.', 'not_found');
    if (r.revision !== baseRevision) {
      throw new HttpError(
        409,
        'Das Diagramm wurde zwischenzeitlich an anderer Stelle geändert. Bitte neu laden.',
        'revision_conflict',
        { currentRevision: r.revision },
      );
    }
    const now = nowIso();
    const revision = baseRevision + 1;
    db.prepare('UPDATE bpmn_diagrams SET bpmn_xml = ?, revision = ?, updated_at = ? WHERE id = ?').run(xml, revision, now, id);

    const last = db
      .prepare('SELECT created_at FROM diagram_versions WHERE diagram_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(id) as { created_at: string } | undefined;
    const due = !last || Date.now() - Date.parse(last.created_at) > AUTO_VERSION_INTERVAL_MS;
    if (opts.forceVersion || due) {
      addVersion(db, id, revision, xml, opts.comment ?? (opts.forceVersion ? 'Manuell gespeichert' : 'Automatische Sicherung'));
    }
    cleanupOrphanMetadata(db, id, xml);
    return { revision, updatedAt: now };
  })();
}

function addVersion(db: DB, diagramId: string, revision: number, xml: string, comment: string): void {
  db.prepare('INSERT INTO diagram_versions (id, diagram_id, revision, bpmn_xml, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    randomUUID(),
    diagramId,
    revision,
    xml,
    comment,
    nowIso(),
  );
  db.prepare(
    `DELETE FROM diagram_versions WHERE diagram_id = ? AND id NOT IN (
       SELECT id FROM diagram_versions WHERE diagram_id = ? ORDER BY created_at DESC LIMIT ?)`,
  ).run(diagramId, diagramId, MAX_VERSIONS_PER_DIAGRAM);
}

export function listVersions(db: DB, diagramId: string): DiagramVersion[] {
  return (
    db
      .prepare('SELECT id, diagram_id, revision, comment, created_at FROM diagram_versions WHERE diagram_id = ? ORDER BY created_at DESC')
      .all(diagramId) as Array<Record<string, string | number>>
  ).map((r) => ({
    id: r.id as string,
    diagramId: r.diagram_id as string,
    revision: r.revision as number,
    comment: r.comment as string,
    createdAt: r.created_at as string,
  }));
}

export function restoreVersion(db: DB, diagramId: string, versionId: string): { revision: number } {
  return db.transaction(() => {
    const v = db.prepare('SELECT bpmn_xml FROM diagram_versions WHERE id = ? AND diagram_id = ?').get(versionId, diagramId) as
      | { bpmn_xml: string }
      | undefined;
    if (!v) throw new HttpError(404, 'Version nicht gefunden.', 'not_found');
    const r = getDiagramRow(db, diagramId)!;
    addVersion(db, diagramId, r.revision as number, r.bpmn_xml as string, 'Stand vor Wiederherstellung');
    return saveDiagramXml(db, diagramId, v.bpmn_xml, r.revision as number, { forceVersion: true, comment: 'Wiederhergestellt' });
  })();
}

/** Permanently deletes a diagram including all references, metadata and versions. */
export function deleteDiagram(db: DB, id: string): boolean {
  return db.prepare('DELETE FROM bpmn_diagrams WHERE id = ?').run(id).changes > 0;
}

/** Creates an independent copy (XML + element metadata). */
export function duplicateDiagram(db: DB, id: string, name?: string): Diagram | undefined {
  const r = getDiagramRow(db, id);
  if (!r) return undefined;
  return db.transaction(() => {
    const copy = createDiagram(db, r.project_id as string, {
      name: name ?? `${r.name as string} (Kopie)`,
      xml: r.bpmn_xml as string,
      description: r.description as string,
      version: r.version as string,
    });
    db.prepare(
      `INSERT INTO diagram_element_metadata (diagram_id, element_id, data, updated_at)
       SELECT ?, element_id, data, ? FROM diagram_element_metadata WHERE diagram_id = ?`,
    ).run(copy.id, nowIso(), id);
    return getDiagram(db, copy.id)!;
  })();
}

// ---- process <-> diagram links -------------------------------------------

export function linkDiagram(db: DB, processId: string, diagramId: string): void {
  const order = (db.prepare('SELECT COALESCE(MAX(display_order), -1) + 1 AS n FROM process_diagram_links WHERE process_id = ?').get(processId) as {
    n: number;
  }).n;
  db.prepare(
    'INSERT OR IGNORE INTO process_diagram_links (process_id, diagram_id, display_order, created_at) VALUES (?, ?, ?, ?)',
  ).run(processId, diagramId, order, nowIso());
}

/** Removes only the reference. The diagram stays in the process library. */
export function unlinkDiagram(db: DB, processId: string, diagramId: string): boolean {
  return db.prepare('DELETE FROM process_diagram_links WHERE process_id = ? AND diagram_id = ?').run(processId, diagramId).changes > 0;
}

export function reorderLinks(db: DB, processId: string, diagramIds: string[]): void {
  const stmt = db.prepare('UPDATE process_diagram_links SET display_order = ? WHERE process_id = ? AND diagram_id = ?');
  db.transaction(() => diagramIds.forEach((d, i) => stmt.run(i, processId, d)))();
}

// ---- element metadata ------------------------------------------------------

export function getMetadataMap(db: DB, diagramId: string): Record<string, ElementMetadata> {
  const rows = db.prepare('SELECT element_id, data FROM diagram_element_metadata WHERE diagram_id = ?').all(diagramId) as Array<{
    element_id: string;
    data: string;
  }>;
  const out: Record<string, ElementMetadata> = {};
  for (const r of rows) out[r.element_id] = json<ElementMetadata>(r.data, {});
  return out;
}

export function saveElementMetadata(db: DB, diagramId: string, elementId: string, data: ElementMetadata): void {
  const empty = Object.values(data).every((v) => v === undefined || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((x) => !x)));
  if (empty) {
    db.prepare('DELETE FROM diagram_element_metadata WHERE diagram_id = ? AND element_id = ?').run(diagramId, elementId);
    return;
  }
  db.prepare(
    `INSERT INTO diagram_element_metadata (diagram_id, element_id, data, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(diagram_id, element_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ).run(diagramId, elementId, JSON.stringify(data), nowIso());
}

/** Removes metadata of elements that no longer exist in the diagram XML. */
function cleanupOrphanMetadata(db: DB, diagramId: string, xml: string): void {
  const ids = new Set(extractBpmnElements(xml).map((e) => e.id));
  // Grace period avoids races between a metadata save and an in-flight XML save.
  const cutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const rows = db
    .prepare('SELECT element_id FROM diagram_element_metadata WHERE diagram_id = ? AND updated_at < ?')
    .all(diagramId, cutoff) as Array<{ element_id: string }>;
  const del = db.prepare('DELETE FROM diagram_element_metadata WHERE diagram_id = ? AND element_id = ?');
  for (const r of rows) if (!ids.has(r.element_id)) del.run(diagramId, r.element_id);
}
