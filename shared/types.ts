// Shared domain types used by client and server.

export type ActivityType = 'primary' | 'supporting';
export type ProcessStatus = 'draft' | 'in_review' | 'released' | 'archived';

export const PROCESS_STATUS_LABELS: Record<ProcessStatus, string> = {
  draft: 'Entwurf',
  in_review: 'In Prüfung',
  released: 'Freigegeben',
  archived: 'Archiviert',
};

export interface ProjectSettings {
  showMargin?: boolean;
  marginLabel?: string;
  supportingLabel?: string;
  primaryLabel?: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  settings: ProjectSettings;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityDisplayConfig {
  /** Relative width for primary activities (flex grow), default 1 */
  width?: number;
  /** Height in px for supporting activities, default 72 */
  height?: number;
}

export interface ValueChainActivity {
  id: string;
  projectId: string;
  name: string;
  description: string;
  activityType: ActivityType;
  displayOrder: number;
  color: string;
  displayConfig: ActivityDisplayConfig;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessMetadata {
  objective?: string;
  department?: string;
  trigger?: string;
  input?: string;
  output?: string;
  relatedProcessIds?: string[];
  version?: string;
}

export interface ProcessSummary {
  id: string;
  activityId: string;
  name: string;
  description: string;
  owner: string;
  status: ProcessStatus;
  displayOrder: number;
  diagramCount: number;
  updatedAt: string;
}

export interface Process extends ProcessSummary {
  projectId: string;
  metadata: ProcessMetadata;
  createdAt: string;
}

export interface ActivityWithProcesses extends ValueChainActivity {
  processes: ProcessSummary[];
}

export interface DiagramUsage {
  processId: string;
  processName: string;
  activityId: string;
  activityName: string;
}

export interface DiagramSummary {
  id: string;
  projectId: string;
  name: string;
  description: string;
  version: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  usage: DiagramUsage[];
}

export interface Diagram extends DiagramSummary {
  xml: string;
  metadata: Record<string, ElementMetadata>;
}

export interface DiagramVersion {
  id: string;
  diagramId: string;
  revision: number;
  comment: string;
  createdAt: string;
}

export type ElementMetadata = Record<string, unknown> & {
  description?: string;
  responsible?: string;
  input?: string;
  output?: string;
  workInstructions?: string;
  documents?: string;
  software?: string;
  machines?: string;
  tools?: string;
  materials?: string;
  processingTime?: string;
  waitingTime?: string;
  qualityRequirements?: string;
  checklist?: ChecklistItem[];
  risks?: string;
  notes?: string;
  links?: string;
  keywords?: string;
  /** Diagram referenced by a call activity */
  linkedDiagramId?: string;
  /** Quality control fields */
  qc?: QualityControlData;
};

export interface ChecklistItem {
  id: string;
  text: string;
}

export interface QualityControlData {
  criteria?: string;
  targetValues?: string;
  tolerances?: string;
  instruments?: string;
  instructions?: string;
  releaseCriteria?: string;
  correctiveActions?: string;
}

export interface DiagramLayout {
  mode: 'single' | 'horizontal' | 'vertical' | 'grid';
  visible: string[];
  sizes?: number[];
}

export interface ProcessDetail {
  process: Process;
  activity: ValueChainActivity;
  diagrams: DiagramSummary[];
  layout: DiagramLayout | null;
}

export interface SearchResult {
  kind: 'activity' | 'process' | 'diagram' | 'element';
  id: string;
  title: string;
  subtitle: string;
  activityId?: string;
  processId?: string;
  diagramId?: string;
  elementId?: string;
  match?: string;
}

export interface User {
  id: string;
  username: string;
  role: string;
}

export interface ProjectBackup {
  format: 'valuechain-backup';
  formatVersion: 1;
  exportedAt: string;
  project: Project;
  activities: ValueChainActivity[];
  processes: Process[];
  diagrams: Array<Omit<Diagram, 'usage' | 'metadata'>>;
  links: Array<{ processId: string; diagramId: string; displayOrder: number }>;
  elementMetadata: Array<{ diagramId: string; elementId: string; data: ElementMetadata }>;
  layouts: Array<{ processId: string; layout: DiagramLayout }>;
}

export interface ValueChainTemplateInfo {
  id: string;
  name: string;
  description: string;
}
