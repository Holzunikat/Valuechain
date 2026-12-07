import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db/database.js';
import { HttpError, notFound, parse } from '../http.js';
import { looksLikeBpmn } from '../../../shared/bpmnText.js';
import { getProject, listProjects, updateProject } from '../repositories/projects.js';
import {
  createActivity,
  deleteActivity,
  duplicateActivity,
  getActivity,
  getValueChain,
  reorderActivities,
  updateActivity,
} from '../repositories/activities.js';
import {
  createProcess,
  deleteProcess,
  duplicateProcess,
  getLayout,
  getProcess,
  listProcessesForActivity,
  reorderProcesses,
  saveLayout,
  updateProcess,
} from '../repositories/processes.js';
import {
  createDiagram,
  deleteDiagram,
  duplicateDiagram,
  getDiagram,
  getDiagramRow,
  linkDiagram,
  listDiagrams,
  listDiagramsForProcess,
  listVersions,
  reorderLinks,
  restoreVersion,
  saveDiagramXml,
  saveElementMetadata,
  unlinkDiagram,
  updateDiagramInfo,
} from '../repositories/diagrams.js';
import { getUserSettings, saveUserSettings } from '../repositories/users.js';
import { search } from '../services/search.js';
import type { TemplateService } from '../services/templates.js';
import { createDatabaseSnapshot, exportProject, importProject, removeFileQuietly } from '../services/backup.js';
import { blankDiagramXml } from '../../../shared/blankDiagram.js';

const name = z.string().trim().min(1, 'Name darf nicht leer sein').max(300);
const text = z.string().max(20000);
const color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'Ungültige Farbe');
const idList = z.array(z.string().min(1).max(100)).max(2000);
const bpmnXml = z
  .string()
  .max(10_000_000)
  .refine(looksLikeBpmn, 'Die Datei enthält kein gültiges BPMN-2.0-XML.')
  .refine((x) => !/<!DOCTYPE|<!ENTITY/i.test(x), 'DTD/Entity-Deklarationen sind aus Sicherheitsgründen nicht erlaubt.');
const statusEnum = z.enum(['draft', 'in_review', 'released', 'archived']);
const processMetadata = z
  .object({
    objective: text.optional(),
    department: text.optional(),
    trigger: text.optional(),
    input: text.optional(),
    output: text.optional(),
    relatedProcessIds: idList.optional(),
    version: z.string().max(50).optional(),
  })
  .strict();
const layoutSchema = z.object({
  mode: z.enum(['single', 'horizontal', 'vertical', 'grid']),
  visible: idList,
  sizes: z.array(z.number().min(0).max(100)).max(50).optional(),
});

export function apiRouter(db: DB, templates: TemplateService): Router {
  const r = Router();

  const project = (id: string) => getProject(db, id) ?? (() => { throw notFound('Projekt'); })();
  const activity = (id: string) => getActivity(db, id) ?? (() => { throw notFound('Aktivität'); })();
  const process = (id: string) => getProcess(db, id) ?? (() => { throw notFound('Prozess'); })();
  const diagramRow = (id: string) => getDiagramRow(db, id) ?? (() => { throw notFound('Diagramm'); })();
  const processDetail = (id: string) => {
    const p = process(id);
    return { process: p, activity: getActivity(db, p.activityId)!, diagrams: listDiagramsForProcess(db, id), layout: getLayout(db, id) };
  };

  // ---- projects & value chain ---------------------------------------------
  r.get('/projects', (_req, res) => {
    res.json(listProjects(db));
  });

  r.patch('/projects/:id', (req, res) => {
    project(req.params.id);
    const body = parse(
      z.object({
        name: name.optional(),
        description: text.optional(),
        settings: z
          .object({
            showMargin: z.boolean().optional(),
            marginLabel: z.string().max(100).optional(),
            supportingLabel: z.string().max(100).optional(),
            primaryLabel: z.string().max(100).optional(),
          })
          .optional(),
      }),
      req.body,
    );
    res.json(updateProject(db, req.params.id, body));
  });

  r.get('/projects/:id/value-chain', (req, res) => {
    res.json({ project: project(req.params.id), activities: getValueChain(db, req.params.id) });
  });

  r.put('/projects/:id/value-chain/order', (req, res) => {
    project(req.params.id);
    const body = parse(z.object({ primary: idList, supporting: idList }), req.body);
    reorderActivities(db, req.params.id, body.primary, body.supporting);
    res.json({ activities: getValueChain(db, req.params.id) });
  });

  r.get('/templates/value-chains', (_req, res) => {
    res.json(templates.listValueChainTemplates());
  });

  r.post('/projects/:id/value-chain/template', (req, res) => {
    project(req.params.id);
    const body = parse(z.object({ template: z.string().max(50) }), req.body);
    templates.applyValueChainTemplate(db, req.params.id, body.template);
    res.json({ activities: getValueChain(db, req.params.id) });
  });

  // ---- activities ---------------------------------------------------------
  r.post('/projects/:id/activities', (req, res) => {
    project(req.params.id);
    const body = parse(
      z.object({
        name,
        activityType: z.enum(['primary', 'supporting']),
        description: text.optional(),
        color: color.optional(),
      }),
      req.body,
    );
    res.status(201).json(createActivity(db, req.params.id, body));
  });

  r.get('/activities/:id', (req, res) => {
    const a = activity(req.params.id);
    res.json({ activity: a, processes: listProcessesForActivity(db, a.id) });
  });

  r.patch('/activities/:id', (req, res) => {
    activity(req.params.id);
    const body = parse(
      z.object({
        name: name.optional(),
        description: text.optional(),
        color: color.optional(),
        activityType: z.enum(['primary', 'supporting']).optional(),
        displayConfig: z
          .object({ width: z.number().min(0.3).max(6).optional(), height: z.number().min(40).max(400).optional() })
          .optional(),
      }),
      req.body,
    );
    res.json(updateActivity(db, req.params.id, body));
  });

  r.delete('/activities/:id', (req, res) => {
    activity(req.params.id);
    deleteActivity(db, req.params.id);
    res.json({ ok: true });
  });

  r.post('/activities/:id/duplicate', (req, res) => {
    activity(req.params.id);
    res.status(201).json(duplicateActivity(db, req.params.id));
  });

  r.put('/activities/:id/process-order', (req, res) => {
    activity(req.params.id);
    reorderProcesses(db, req.params.id, parse(z.object({ ids: idList }), req.body).ids);
    res.json({ processes: listProcessesForActivity(db, req.params.id) });
  });

  // ---- processes ----------------------------------------------------------
  r.post('/activities/:id/processes', (req, res) => {
    activity(req.params.id);
    const body = parse(z.object({ name, description: text.optional(), owner: z.string().max(200).optional() }), req.body);
    res.status(201).json(createProcess(db, req.params.id, body));
  });

  r.get('/processes/:id', (req, res) => {
    res.json(processDetail(req.params.id));
  });

  r.patch('/processes/:id', (req, res) => {
    const p = process(req.params.id);
    const body = parse(
      z.object({
        name: name.optional(),
        description: text.optional(),
        owner: z.string().max(200).optional(),
        status: statusEnum.optional(),
        metadata: processMetadata.optional(),
        activityId: z.string().max(100).optional(),
      }),
      req.body,
    );
    if (body.activityId) {
      const target = activity(body.activityId);
      if (target.projectId !== p.projectId) throw new HttpError(400, 'Zielaktivität gehört zu einem anderen Projekt.');
    }
    res.json(updateProcess(db, req.params.id, body));
  });

  r.delete('/processes/:id', (req, res) => {
    process(req.params.id);
    deleteProcess(db, req.params.id);
    res.json({ ok: true });
  });

  r.post('/processes/:id/duplicate', (req, res) => {
    process(req.params.id);
    res.status(201).json(duplicateProcess(db, req.params.id));
  });

  r.put('/processes/:id/diagram-order', (req, res) => {
    process(req.params.id);
    reorderLinks(db, req.params.id, parse(z.object({ ids: idList }), req.body).ids);
    res.json(processDetail(req.params.id));
  });

  r.put('/processes/:id/layout', (req, res) => {
    process(req.params.id);
    saveLayout(db, req.params.id, parse(layoutSchema, req.body));
    res.json({ ok: true });
  });

  /** Create a new (blank or imported) diagram and link it to the process. */
  r.post('/processes/:id/diagrams', (req, res) => {
    const p = process(req.params.id);
    const body = parse(z.object({ name, xml: bpmnXml.optional() }), req.body);
    const d = db.transaction(() => {
      const created = createDiagram(db, p.projectId, { name: body.name, xml: body.xml ?? blankDiagramXml(body.name) });
      linkDiagram(db, p.id, created.id);
      return created;
    })();
    res.status(201).json(getDiagram(db, d.id));
  });

  r.post('/processes/:id/links', (req, res) => {
    const p = process(req.params.id);
    const { diagramId } = parse(z.object({ diagramId: z.string().max(100) }), req.body);
    const d = diagramRow(diagramId);
    if (d.project_id !== p.projectId) throw new HttpError(400, 'Diagramm gehört zu einem anderen Projekt.');
    linkDiagram(db, p.id, diagramId);
    res.json(processDetail(p.id));
  });

  r.delete('/processes/:id/links/:diagramId', (req, res) => {
    process(req.params.id);
    if (!unlinkDiagram(db, req.params.id, req.params.diagramId)) throw notFound('Verknüpfung');
    res.json(processDetail(req.params.id));
  });

  // ---- diagrams / process library ----------------------------------------
  r.get('/projects/:id/diagrams', (req, res) => {
    project(req.params.id);
    res.json(listDiagrams(db, req.params.id));
  });

  r.post('/projects/:id/diagrams', (req, res) => {
    project(req.params.id);
    const body = parse(z.object({ name, xml: bpmnXml.optional(), description: text.optional() }), req.body);
    res.status(201).json(createDiagram(db, req.params.id, { ...body, xml: body.xml ?? blankDiagramXml(body.name) }));
  });

  r.get('/diagrams/:id', (req, res) => {
    res.json(getDiagram(db, req.params.id) ?? (() => { throw notFound('Diagramm'); })());
  });

  r.put('/diagrams/:id/xml', (req, res) => {
    diagramRow(req.params.id);
    const body = parse(
      z.object({ xml: bpmnXml, revision: z.number().int().min(1), createVersion: z.boolean().optional(), comment: z.string().max(200).optional() }),
      req.body,
    );
    res.json(saveDiagramXml(db, req.params.id, body.xml, body.revision, { forceVersion: body.createVersion, comment: body.comment }));
  });

  r.patch('/diagrams/:id', (req, res) => {
    diagramRow(req.params.id);
    const body = parse(z.object({ name: name.optional(), description: text.optional(), version: z.string().max(50).optional() }), req.body);
    res.json(updateDiagramInfo(db, req.params.id, body));
  });

  r.delete('/diagrams/:id', (req, res) => {
    diagramRow(req.params.id);
    deleteDiagram(db, req.params.id);
    res.json({ ok: true });
  });

  r.post('/diagrams/:id/duplicate', (req, res) => {
    diagramRow(req.params.id);
    const body = parse(z.object({ name: name.optional(), linkToProcessId: z.string().max(100).optional() }), req.body ?? {});
    const copy = db.transaction(() => {
      const c = duplicateDiagram(db, req.params.id, body.name)!;
      if (body.linkToProcessId) {
        process(body.linkToProcessId);
        linkDiagram(db, body.linkToProcessId, c.id);
      }
      return c;
    })();
    res.status(201).json(getDiagram(db, copy.id));
  });

  r.get('/diagrams/:id/versions', (req, res) => {
    diagramRow(req.params.id);
    res.json(listVersions(db, req.params.id));
  });

  r.post('/diagrams/:id/versions/:versionId/restore', (req, res) => {
    diagramRow(req.params.id);
    restoreVersion(db, req.params.id, req.params.versionId);
    res.json(getDiagram(db, req.params.id));
  });

  r.put('/diagrams/:id/elements/:elementId/metadata', (req, res) => {
    diagramRow(req.params.id);
    if (!/^[A-Za-z_][\w.-]{0,199}$/.test(req.params.elementId)) throw new HttpError(400, 'Ungültige Element-ID.');
    const data = parse(z.record(z.unknown()), req.body);
    if (JSON.stringify(data).length > 200_000) throw new HttpError(413, 'Die Elementdaten sind zu groß.');
    saveElementMetadata(db, req.params.id, req.params.elementId, data);
    res.json({ ok: true });
  });

  // ---- search ---------------------------------------------------------------
  r.get('/projects/:id/search', (req, res) => {
    project(req.params.id);
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 200) : '';
    res.json(search(db, req.params.id, q));
  });

  // ---- backup ---------------------------------------------------------------
  r.get('/projects/:id/backup', (req, res) => {
    const backup = exportProject(db, req.params.id);
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="valuechain-backup-${date}.json"`);
    res.json(backup);
  });

  r.post('/projects/:id/restore', (req, res) => {
    project(req.params.id);
    const result = importProject(db, req.params.id, req.body);
    res.json({ ok: true, ...result });
  });

  r.get('/backup/database', async (_req, res, next) => {
    const file = await createDatabaseSnapshot(db);
    const date = new Date().toISOString().slice(0, 10);
    res.download(file, `valuechain-db-${date}.sqlite`, (err) => {
      removeFileQuietly(file);
      if (err && !res.headersSent) next(err);
    });
  });

  // ---- user settings --------------------------------------------------------
  r.get('/user-settings', (req, res) => {
    res.json(getUserSettings(db, req.session.userId!));
  });
  r.put('/user-settings', (req, res) => {
    const data = parse(z.record(z.unknown()), req.body);
    if (JSON.stringify(data).length > 50_000) throw new HttpError(413, 'Einstellungen zu groß.');
    saveUserSettings(db, req.session.userId!, data);
    res.json({ ok: true });
  });

  return r;
}
