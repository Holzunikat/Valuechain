import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './AppContext';
import { LoginPage } from './pages/LoginPage';
import { AppShell } from './components/AppShell';
import { ValueChainPage } from './pages/ValueChainPage';
import { ActivityPage } from './pages/ActivityPage';
import { ProcessPage } from './pages/ProcessPage';
import { DiagramPage } from './pages/DiagramPage';

export function App() {
  const { user, project, loading } = useApp();
  if (loading) return <div className="flex h-full items-center justify-center text-sm text-slate-500">Wird geladen …</div>;
  if (!user) return <LoginPage />;
  if (!project) return <div className="flex h-full items-center justify-center text-sm text-slate-500">Kein Projekt vorhanden.</div>;
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<ValueChainPage />} />
        <Route path="/bereich/:activityId" element={<ActivityPage />} />
        <Route path="/prozess/:processId" element={<ProcessPage />} />
        <Route path="/diagramm/:diagramId" element={<DiagramPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}
