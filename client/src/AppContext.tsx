import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Project, User } from '../../shared/types';
import { api, setCsrfToken, setUnauthenticatedHandler } from './api/client';

interface AppState {
  user: User | null;
  project: Project | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  reloadProject: () => Promise<void>;
  /** Incremented whenever global data changed (e.g. library), so views can refresh. */
  dataVersion: number;
  bumpData: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [dataVersion, setDataVersion] = useState(0);

  const reloadProject = useCallback(async () => {
    const list = await api.get<Project[]>('/api/projects');
    setProject(list[0] ?? null);
  }, []);

  useEffect(() => {
    setUnauthenticatedHandler(() => {
      setUser(null);
      setProject(null);
    });
    api
      .get<{ user: User; csrfToken: string }>('/api/auth/me')
      .then(async (r) => {
        setCsrfToken(r.csrfToken);
        setUser(r.user);
        await reloadProject();
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, [reloadProject]);

  const login = useCallback(
    async (username: string, password: string) => {
      const r = await api.post<{ user: User; csrfToken: string }>('/api/auth/login', { username, password });
      setCsrfToken(r.csrfToken);
      setUser(r.user);
      await reloadProject();
    },
    [reloadProject],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } finally {
      setCsrfToken('');
      setUser(null);
      setProject(null);
    }
  }, []);

  const bumpData = useCallback(() => setDataVersion((v) => v + 1), []);

  return <Ctx.Provider value={{ user, project, loading, login, logout, reloadProject, dataVersion, bumpData }}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const c = useContext(Ctx);
  if (!c) throw new Error('AppProvider missing');
  return c;
}

export function useProject(): Project {
  const { project } = useApp();
  if (!project) throw new Error('Kein Projekt geladen');
  return project;
}
