import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { useFeedback } from './feedback';
import { canReloadSafely, deviceName, flushAllChanges, getClientId } from '../lib/sync';

interface SyncInfo {
  stamp: string;
  at: string | null;
  clientId: string | null;
  device: string | null;
  storage?: { ok: boolean; error?: string } | null;
}

const POLL_MS = 15_000;
const RETRY_MS = 3_000;

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/**
 * Knopf „Sync“ oben rechts.
 * - Drücken: alles Ausstehende speichern (dieses Gerät gewinnt), Datenbank sofort in den Speicher hochladen.
 * - Im Hintergrund: fragt regelmäßig, ob ein anderes Gerät synchronisiert hat, und lädt dann automatisch neu –
 *   sobald hier nichts Ungespeichertes offen ist.
 */
export function SyncButton({ onRemoteUpdate }: { onRemoteUpdate: () => Promise<void> }) {
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<SyncInfo | null>(null);
  const [incoming, setIncoming] = useState<SyncInfo | null>(null);
  const known = useRef<string | null>(null);
  const incomingRef = useRef<SyncInfo | null>(null);
  const clientId = useRef(getClientId());
  const onRemoteRef = useRef(onRemoteUpdate);
  useEffect(() => {
    onRemoteRef.current = onRemoteUpdate;
  });

  const apply = useCallback(
    async (force = false) => {
      const info = incomingRef.current;
      if (!info || (!force && !canReloadSafely())) return;
      incomingRef.current = null;
      setIncoming(null);
      known.current = info.stamp;
      await onRemoteRef.current();
      toast(`Neue Version vom ${info.device ?? 'anderen Gerät'} geladen.`, 'info');
    },
    [toast],
  );

  const check = useCallback(async () => {
    let info: SyncInfo;
    try {
      info = await api.get<SyncInfo>('/api/sync');
    } catch {
      return; // offline oder Server schläft – beim nächsten Mal wieder
    }
    setLast(info);
    if (known.current === null || info.stamp === known.current) {
      known.current = info.stamp;
      return;
    }
    if (info.clientId && info.clientId !== clientId.current) {
      incomingRef.current = info;
      setIncoming(info);
      await apply();
    } else known.current = info.stamp;
  }, [apply]);

  // regelmäßig nachsehen, solange die Seite sichtbar ist; beim Zurückkehren sofort
  useEffect(() => {
    void check();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void check();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [check]);

  // wartende fremde Version laden, sobald hier nichts mehr offen ist
  useEffect(() => {
    if (!incoming) return;
    const id = setInterval(() => void apply(), RETRY_MS);
    return () => clearInterval(id);
  }, [incoming, apply]);

  const sync = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await flushAllChanges();
      if (!saved) {
        toast('Nicht alle Änderungen konnten gespeichert werden. Bitte Verbindung prüfen und erneut synchronisieren.', 'error');
        return;
      }
      const r = await api.post<SyncInfo>('/api/sync', { clientId: clientId.current, device: deviceName() });
      known.current = r.stamp;
      incomingRef.current = null;
      setIncoming(null);
      setLast(r);
      if (r.storage && !r.storage.ok) toast(`Gespeichert, aber das Hochladen in den Datenspeicher ist fehlgeschlagen: ${r.storage.error ?? 'unbekannter Fehler'}`, 'error');
      else toast('Synchronisiert. Andere Geräte laden diese Version automatisch.');
    } catch (e) {
      toast(`Sync fehlgeschlagen: ${errorMessage(e)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const title = incoming
    ? `Neue Version vom ${incoming.device ?? 'anderen Gerät'} – wird geladen, sobald hier alles gespeichert ist`
    : last?.at
      ? `Zuletzt synchronisiert: ${last.clientId === clientId.current ? 'dieses Gerät' : last.device} um ${timeOf(last.at)}`
      : 'Änderungen dieses Geräts hochladen; andere Geräte laden sie automatisch';

  return (
    <div className="flex items-center gap-1">
      {incoming && (
        <button className="btn-ghost text-amber-700" onClick={() => void apply(true)} title="Jetzt laden. Ungespeicherte Änderungen hier gehen dabei verloren.">
          <span className="hidden sm:inline">Neue Version vom {incoming.device ?? 'anderen Gerät'}</span>
          <span className="sm:hidden">Neu</span>
        </button>
      )}
      <button className="btn-primary" onClick={sync} disabled={busy} title={title} data-testid="sync-button">
        <RefreshCw size={16} className={busy ? 'animate-spin' : undefined} /> Sync
      </button>
    </div>
  );
}
