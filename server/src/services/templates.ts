import fs from 'node:fs';
import path from 'node:path';
import type { DB } from '../db/database.js';
import type { ActivityType, DiagramLayout, ElementMetadata, ValueChainTemplateInfo } from '../../../shared/types.js';
import { createActivity } from '../repositories/activities.js';
import { createProcess, saveLayout } from '../repositories/processes.js';
import { createDiagram, linkDiagram, saveElementMetadata } from '../repositories/diagrams.js';
import { HttpError } from '../http.js';

interface TemplateProcess {
  name: string;
  description?: string;
}
interface TemplateActivity {
  name: string;
  type: ActivityType;
  color?: string;
  description?: string;
  processes?: Array<string | TemplateProcess>;
}
export interface ValueChainTemplate extends ValueChainTemplateInfo {
  activities: TemplateActivity[];
}

interface ExampleLink {
  activity: string;
  process: string;
}
interface ExampleDiagram {
  key: string;
  file: string;
  name: string;
  description?: string;
  links: ExampleLink[];
  metadata?: Record<string, ElementMetadata>;
}
interface ExampleManifest {
  diagrams: ExampleDiagram[];
  layouts: Array<{ activity: string; process: string; layout: Omit<DiagramLayout, 'visible'> & { visible: string[] } }>;
}

export class TemplateService {
  constructor(private root: string) {}

  private dir(...p: string[]) {
    return path.join(this.root, 'templates', ...p);
  }

  listValueChainTemplates(): ValueChainTemplateInfo[] {
    return fs
      .readdirSync(this.dir('value-chains'))
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const t = this.loadValueChainTemplate(f.replace(/\.json$/, ''));
        return { id: t.id, name: t.name, description: t.description };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  loadValueChainTemplate(id: string): ValueChainTemplate {
    if (!/^[a-z0-9-]+$/.test(id)) throw new HttpError(400, 'Unbekannte Vorlage.');
    const file = this.dir('value-chains', `${id}.json`);
    if (!fs.existsSync(file)) throw new HttpError(404, 'Vorlage nicht gefunden.', 'not_found');
    return { ...(JSON.parse(fs.readFileSync(file, 'utf8')) as ValueChainTemplate), id };
  }

  /**
   * Replaces the project's value chain (activities + processes) with a template.
   * BPMN diagrams are never deleted: their references are removed and they stay in the library.
   */
  applyValueChainTemplate(db: DB, projectId: string, id: string): void {
    const t = this.loadValueChainTemplate(id);
    db.transaction(() => {
      db.prepare('DELETE FROM value_chain_activities WHERE project_id = ?').run(projectId);
      for (const a of t.activities) {
        const act = createActivity(db, projectId, {
          name: a.name,
          activityType: a.type,
          color: a.color,
          description: a.description,
        });
        for (const p of a.processes ?? []) {
          const proc = typeof p === 'string' ? { name: p } : p;
          createProcess(db, act.id, { name: proc.name, description: proc.description });
        }
      }
      if (id === 'carpentry') this.relinkExamples(db, projectId);
    })();
  }

  private loadExamples(): ExampleManifest | null {
    const file = this.dir('examples.json');
    return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as ExampleManifest) : null;
  }

  private findProcess(db: DB, projectId: string, link: ExampleLink): string | undefined {
    const r = db
      .prepare(
        `SELECT p.id FROM processes p JOIN value_chain_activities a ON a.id = p.activity_id
         WHERE p.project_id = ? AND a.name = ? AND p.name = ? LIMIT 1`,
      )
      .get(projectId, link.activity, link.process) as { id: string } | undefined;
    return r?.id;
  }

  /** Imports the example BPMN diagrams into the library and links them to the template processes. */
  seedExamples(db: DB, projectId: string): void {
    const manifest = this.loadExamples();
    if (!manifest) return;
    db.transaction(() => {
      const keyToId = new Map<string, string>();
      for (const ex of manifest.diagrams) {
        const xml = fs.readFileSync(this.dir('diagrams', ex.file), 'utf8');
        const d = createDiagram(db, projectId, { name: ex.name, xml, description: ex.description });
        keyToId.set(ex.key, d.id);
        for (const link of ex.links) {
          const pid = this.findProcess(db, projectId, link);
          if (pid) linkDiagram(db, pid, d.id);
        }
      }
      for (const ex of manifest.diagrams) {
        for (const [elementId, raw] of Object.entries(ex.metadata ?? {})) {
          const { linkedDiagramKey, ...data } = raw as ElementMetadata & { linkedDiagramKey?: string };
          if (linkedDiagramKey && keyToId.has(linkedDiagramKey)) data.linkedDiagramId = keyToId.get(linkedDiagramKey);
          saveElementMetadata(db, keyToId.get(ex.key)!, elementId, data);
        }
      }
      for (const l of manifest.layouts) {
        const pid = this.findProcess(db, projectId, l);
        if (!pid) continue;
        saveLayout(db, pid, { ...l.layout, visible: l.layout.visible.map((k) => keyToId.get(k)).filter(Boolean) as string[] });
      }
    })();
  }

  /** Re-links existing example diagrams (matched by name) after restoring the carpentry template. */
  private relinkExamples(db: DB, projectId: string): void {
    const manifest = this.loadExamples();
    if (!manifest) return;
    for (const ex of manifest.diagrams) {
      const d = db.prepare('SELECT id FROM bpmn_diagrams WHERE project_id = ? AND name = ? ORDER BY created_at LIMIT 1').get(projectId, ex.name) as
        | { id: string }
        | undefined;
      if (!d) continue;
      for (const link of ex.links) {
        const pid = this.findProcess(db, projectId, link);
        if (pid) linkDiagram(db, pid, d.id);
      }
    }
  }
}
