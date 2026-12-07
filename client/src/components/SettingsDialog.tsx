import { useRef, useState } from 'react';
import { Database, Download, Upload } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { useApp, useProject } from '../AppContext';
import { Dialog } from './Dialog';
import { useFeedback } from './feedback';
import { downloadText, readFileAsText } from '../lib/download';

type Tab = 'project' | 'backup' | 'account';

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const project = useProject();
  const { reloadProject, bumpData } = useApp();
  const { toast, confirm } = useFeedback();
  const [tab, setTab] = useState<Tab>('project');
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [labels, setLabels] = useState({
    marginLabel: project.settings.marginLabel ?? '',
    primaryLabel: project.settings.primaryLabel ?? '',
    supportingLabel: project.settings.supportingLabel ?? '',
  });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', repeat: '' });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const saveProject = async () => {
    setBusy(true);
    try {
      await api.patch(`/api/projects/${project.id}`, { name: name.trim() || project.name, description, settings: labels });
      await reloadProject();
      toast('Projekteinstellungen gespeichert.');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportBackup = async () => {
    try {
      const data = await api.get<unknown>(`/api/projects/${project.id}/backup`);
      downloadText(JSON.stringify(data, null, 2), `valuechain-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
      toast('Projektsicherung heruntergeladen.');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const restoreBackup = async (file: File) => {
    let data: unknown;
    try {
      data = JSON.parse(await readFileAsText(file));
    } catch {
      return toast('Die Datei ist keine gültige JSON-Sicherung.', 'error');
    }
    if ((data as { format?: string })?.format !== 'valuechain-backup') return toast('Die Datei ist keine Valuechain-Projektsicherung.', 'error');
    const ok = await confirm({
      title: 'Projekt wiederherstellen',
      message: 'Der gesamte aktuelle Projektinhalt (Wertschöpfungskette, Prozesse, Diagramme, Details) wird durch die Sicherung ersetzt. Erstellen Sie vorher eine aktuelle Sicherung. Fortfahren?',
      confirmLabel: 'Wiederherstellen',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await api.post<{ activities: number; processes: number; diagrams: number }>(`/api/projects/${project.id}/restore`, data);
      await reloadProject();
      bumpData();
      toast(`Wiederhergestellt: ${r.activities} Aktivitäten, ${r.processes} Prozesse, ${r.diagrams} Diagramme.`);
      onClose();
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async () => {
    if (pw.newPassword !== pw.repeat) return toast('Die neuen Passwörter stimmen nicht überein.', 'error');
    setBusy(true);
    try {
      await api.post('/api/auth/password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: '', newPassword: '', repeat: '' });
      toast('Passwort geändert. Andere Sitzungen wurden abgemeldet.');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const TabBtn = ({ id, label }: { id: Tab; label: string }) => (
    <button className={`px-3 py-2 text-sm ${tab === id ? 'border-b-2 border-brand-600 font-medium text-slate-900' : 'text-slate-500'}`} onClick={() => setTab(id)}>
      {label}
    </button>
  );

  return (
    <Dialog title="Einstellungen" onClose={onClose} width="max-w-2xl">
      <div className="-mt-2 mb-4 flex border-b border-slate-200">
        <TabBtn id="project" label="Projekt" />
        <TabBtn id="backup" label="Import, Export & Sicherung" />
        <TabBtn id="account" label="Konto" />
      </div>
      {tab === 'project' && (
        <div className="space-y-3">
          <div>
            <label className="label">Projektname (Unternehmen)</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={300} />
          </div>
          <div>
            <label className="label">Beschreibung</label>
            <textarea className="input min-h-16" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="label">Bezeichnung „Unterstützend"</label>
              <input className="input" placeholder="Unterstützende Aktivitäten" value={labels.supportingLabel} onChange={(e) => setLabels({ ...labels, supportingLabel: e.target.value })} />
            </div>
            <div>
              <label className="label">Bezeichnung „Primär"</label>
              <input className="input" placeholder="Primäre Aktivitäten" value={labels.primaryLabel} onChange={(e) => setLabels({ ...labels, primaryLabel: e.target.value })} />
            </div>
            <div>
              <label className="label">Bezeichnung Marge</label>
              <input className="input" placeholder="Gewinnspanne" value={labels.marginLabel} onChange={(e) => setLabels({ ...labels, marginLabel: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-slate-500">Vorlagen (leer, Porter, Tischlerei) lassen sich im Bearbeitungsmodus der Wertschöpfungskette laden.</p>
          <div className="flex justify-end">
            <button className="btn-primary" disabled={busy} onClick={saveProject}>
              Speichern
            </button>
          </div>
        </div>
      )}
      {tab === 'backup' && (
        <div className="space-y-4 text-sm">
          <section className="card p-4">
            <h3 className="mb-1 font-semibold">Projektsicherung (JSON)</h3>
            <p className="mb-3 text-slate-600">Vollständige Sicherung: Wertschöpfungskette, Prozesse, Prozessbibliothek inkl. BPMN-XML, Verknüpfungen, Elementdetails, Checklisten und Layouts.</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn" onClick={exportBackup}>
                <Download size={15} /> Sicherung herunterladen
              </button>
              <button className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
                <Upload size={15} /> Sicherung wiederherstellen …
              </button>
              <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) restoreBackup(f); e.target.value = ''; }} />
            </div>
          </section>
          <section className="card p-4">
            <h3 className="mb-1 font-semibold">Datenbanksicherung (SQLite)</h3>
            <p className="mb-3 text-slate-600">Konsistente Kopie der gesamten Datenbank (alle Projekte und Benutzer) – z. B. für den Umzug zu einem anderen Hosting-Anbieter. Bewahren Sie Sicherungen außerhalb des Servers auf.</p>
            <a className="btn" href="/api/backup/database" download>
              <Database size={15} /> Datenbank herunterladen
            </a>
          </section>
          <section className="card p-4">
            <h3 className="mb-1 font-semibold">BPMN, SVG, PNG und PDF</h3>
            <p className="text-slate-600">Einzelne Diagramme exportieren oder importieren Sie direkt im Prozess-Arbeitsbereich bzw. in der Prozessbibliothek. Die Wertschöpfungskette exportieren Sie auf der Startseite.</p>
          </section>
        </div>
      )}
      {tab === 'account' && (
        <form className="max-w-sm space-y-3" onSubmit={(e) => { e.preventDefault(); changePassword(); }}>
          <div>
            <label className="label">Aktuelles Passwort</label>
            <input type="password" className="input" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          </div>
          <div>
            <label className="label">Neues Passwort (mind. 10 Zeichen)</label>
            <input type="password" className="input" autoComplete="new-password" minLength={10} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          </div>
          <div>
            <label className="label">Neues Passwort wiederholen</label>
            <input type="password" className="input" autoComplete="new-password" value={pw.repeat} onChange={(e) => setPw({ ...pw, repeat: e.target.value })} />
          </div>
          <button className="btn-primary" disabled={busy || pw.newPassword.length < 10}>
            Passwort ändern
          </button>
        </form>
      )}
    </Dialog>
  );
}
