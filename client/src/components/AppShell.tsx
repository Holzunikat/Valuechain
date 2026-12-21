import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Library, LogOut, Settings } from 'lucide-react';
import { Logo } from './Logo';
import { GlobalSearch } from './GlobalSearch';
import { useApp } from '../AppContext';
import { LibraryDialog } from '../features/library/LibraryDialog';
import { SettingsDialog } from './SettingsDialog';
import { SyncButton } from './SyncButton';

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout, reloadProject, bumpData } = useApp();
  const [library, setLibrary] = useState(false);
  // Wird nach einem Sync eines anderen Geräts erhöht: die aktuelle Seite wird neu aufgebaut und lädt frisch.
  const [epoch, setEpoch] = useState(0);
  const [settings, setSettings] = useState(false);
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-slate-200 bg-white px-4">
        <Link to="/" title="Zur Wertschöpfungskette">
          <Logo />
        </Link>
        <div className="mx-auto w-full max-w-xl">
          <GlobalSearch />
        </div>
        <nav className="flex items-center gap-1">
          <button className="btn-ghost" onClick={() => setLibrary(true)} title="Prozessbibliothek: alle BPMN-Diagramme">
            <Library size={16} /> <span className="hidden lg:inline">Prozessbibliothek</span>
          </button>
          <button className="btn-ghost" onClick={() => setSettings(true)} title="Einstellungen, Vorlagen, Import/Export und Sicherung">
            <Settings size={16} /> <span className="hidden lg:inline">Einstellungen</span>
          </button>
          <SyncButton
            onRemoteUpdate={async () => {
              await reloadProject().catch(() => undefined);
              bumpData();
              setEpoch((e) => e + 1);
            }}
          />
          <button className="btn-ghost" onClick={() => logout()} title={`Abmelden (${user?.username})`}>
            <LogOut size={16} />
          </button>
        </nav>
      </header>
      <main className="min-h-0 flex-1">
        <Fragment key={epoch}>{children}</Fragment>
      </main>
      {library && <LibraryDialog onClose={() => setLibrary(false)} />}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </div>
  );
}
