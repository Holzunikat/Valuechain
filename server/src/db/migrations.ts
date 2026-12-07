// Versioned schema migrations. Never edit an applied migration – append a new one.
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE sessions (
  sid TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  settings TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE value_chain_activities (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  activity_type TEXT NOT NULL CHECK (activity_type IN ('primary', 'supporting')),
  display_order INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#e2e8f0',
  display_config TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_activities_project ON value_chain_activities(project_id, activity_type, display_order);

CREATE TABLE processes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  activity_id TEXT NOT NULL REFERENCES value_chain_activities(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  owner TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'released', 'archived')),
  display_order INTEGER NOT NULL DEFAULT 0,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_processes_activity ON processes(activity_id, display_order);
CREATE INDEX idx_processes_project ON processes(project_id);

-- BPMN diagrams belong to the project-wide process library only.
-- They intentionally have NO reference to activities or processes.
CREATE TABLE bpmn_diagrams (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  bpmn_xml TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '1.0',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_diagrams_project ON bpmn_diagrams(project_id);

-- Explicit n:m relationship between company structure and process library.
CREATE TABLE process_diagram_links (
  process_id TEXT NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
  diagram_id TEXT NOT NULL REFERENCES bpmn_diagrams(id) ON DELETE CASCADE,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (process_id, diagram_id)
);
CREATE INDEX idx_links_diagram ON process_diagram_links(diagram_id);

CREATE TABLE diagram_element_metadata (
  diagram_id TEXT NOT NULL REFERENCES bpmn_diagrams(id) ON DELETE CASCADE,
  element_id TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (diagram_id, element_id)
);

CREATE TABLE diagram_layouts (
  process_id TEXT PRIMARY KEY REFERENCES processes(id) ON DELETE CASCADE,
  layout TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE diagram_versions (
  id TEXT PRIMARY KEY,
  diagram_id TEXT NOT NULL REFERENCES bpmn_diagrams(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  bpmn_xml TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_versions_diagram ON diagram_versions(diagram_id, created_at);

CREATE TABLE user_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  settings TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
`,
  },
];
