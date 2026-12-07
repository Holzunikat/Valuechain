import type { AppConfig } from './config.js';
import type { DB } from './db/database.js';
import { countUsers, createUser } from './repositories/users.js';
import { createProject, listProjects } from './repositories/projects.js';
import type { TemplateService } from './services/templates.js';
import { PASSWORD_MIN_LENGTH } from './auth/password.js';

/** Creates the initial admin account (from env) and the default project with the carpentry template. */
export async function bootstrap(db: DB, config: AppConfig, templates: TemplateService): Promise<void> {
  if (countUsers(db) === 0) {
    if (config.adminUsername && config.adminPassword) {
      if (config.adminPassword.length < PASSWORD_MIN_LENGTH) {
        console.warn(`[setup] ADMIN_PASSWORD ist zu kurz (mind. ${PASSWORD_MIN_LENGTH} Zeichen). Kein Administrator angelegt.`);
      } else {
        await createUser(db, config.adminUsername, config.adminPassword, 'admin');
        if (config.env !== 'test') console.log(`[setup] Administrator „${config.adminUsername}" wurde angelegt.`);
      }
    } else if (config.env !== 'production') {
      await createUser(db, 'admin', 'admin-passwort', 'admin');
      console.log('[setup] Entwicklungs-Administrator angelegt: admin / admin-passwort');
    } else {
      console.warn('[setup] Kein Benutzer vorhanden. Bitte ADMIN_USERNAME und ADMIN_PASSWORD setzen und neu starten.');
    }
  }
  if (listProjects(db).length === 0) {
    const project = createProject(db, 'Meine Tischlerei');
    templates.applyValueChainTemplate(db, project.id, 'carpentry');
    templates.seedExamples(db, project.id);
    if (config.env !== 'test') console.log('[setup] Projekt mit Tischlerei-Vorlage und Beispielprozessen angelegt.');
  }
}
