import request from 'supertest';
import path from 'node:path';
import { openDatabase } from '../../server/src/db/database';
import { createApp, type AppOptions } from '../../server/src/app';
import { bootstrap } from '../../server/src/bootstrap';
import { loadConfig } from '../../server/src/config';

export async function setup(options: AppOptions = {}) {
  const config = loadConfig({ NODE_ENV: 'test', APP_ROOT: path.resolve(import.meta.dirname, '../..'), ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'test-passwort-123' });
  const db = openDatabase(':memory:');
  const { app, templates, store } = createApp(db, config, options);
  await bootstrap(db, config, templates);
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').set('X-Requested-With', 'valuechain').send({ username: 'admin', password: 'test-passwort-123' });
  const csrf = login.body.csrfToken as string;
  const projectId = (await agent.get('/api/projects')).body[0].id as string;
  const h = { 'X-CSRF-Token': csrf };
  return {
    db,
    app,
    agent,
    projectId,
    close: () => {
      store.close();
      db.close();
    },
    get: (url: string) => agent.get(url),
    post: (url: string, body: object = {}) => agent.post(url).set(h).send(body),
    put: (url: string, body: object = {}) => agent.put(url).set(h).send(body),
    patch: (url: string, body: object = {}) => agent.patch(url).set(h).send(body),
    del: (url: string) => agent.delete(url).set(h),
  };
}
