import type {
  DiagramLayout,
  DiagramSummary,
  Process,
  ProcessSummary,
  Project,
  ValueChainActivity,
} from '../../../shared/types.js';

export function json<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const mapProject = (r: any): Project => ({
  id: r.id,
  name: r.name,
  description: r.description,
  settings: json(r.settings, {}),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const mapActivity = (r: any): ValueChainActivity => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  description: r.description,
  activityType: r.activity_type,
  displayOrder: r.display_order,
  color: r.color,
  displayConfig: json(r.display_config, {}),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const mapProcessSummary = (r: any): ProcessSummary => ({
  id: r.id,
  activityId: r.activity_id,
  name: r.name,
  description: r.description,
  owner: r.owner,
  status: r.status,
  displayOrder: r.display_order,
  diagramCount: r.diagram_count ?? 0,
  updatedAt: r.updated_at,
});

export const mapProcess = (r: any): Process => ({
  ...mapProcessSummary(r),
  projectId: r.project_id,
  metadata: json(r.metadata, {}),
  createdAt: r.created_at,
});

export const mapDiagramSummary = (r: any): DiagramSummary => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  description: r.description,
  version: r.version,
  revision: r.revision,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  usage: [],
});

export const mapLayout = (r: any): DiagramLayout | null => (r ? json<DiagramLayout | null>(r.layout, null) : null);
