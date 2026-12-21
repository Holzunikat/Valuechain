import { randomUUID } from 'node:crypto';

/** Wer zuletzt auf „Sync“ gedrückt hat. Andere Geräte laden daraufhin automatisch neu. */
export interface SyncInfo {
  /** Ändert sich bei jedem Sync und bei jedem Serverstart. */
  stamp: string;
  /** Zeitpunkt des letzten Syncs (ISO) oder null seit Serverstart. */
  at: string | null;
  /** Geräte-ID (im Browser erzeugt) des Geräts, das zuletzt synchronisiert hat. */
  clientId: string | null;
  /** Lesbarer Gerätename, z. B. „iPad“. */
  device: string | null;
}

/**
 * Hält den Sync-Zähler im Speicher. Nach einem Neustart beginnt er neu; die Geräte merken das am geänderten
 * `stamp`, laden aber nur nach einem echten Sync (clientId gesetzt) neu.
 */
export class SyncState {
  private readonly boot = randomUUID().slice(0, 8);
  private seq = 0;
  private info: Omit<SyncInfo, 'stamp'> = { at: null, clientId: null, device: null };

  constructor(private readonly now: () => Date = () => new Date()) {}

  get(): SyncInfo {
    return { stamp: `${this.boot}-${this.seq}`, ...this.info };
  }

  mark(clientId: string, device: string): SyncInfo {
    this.seq += 1;
    this.info = { at: this.now().toISOString(), clientId, device };
    return this.get();
  }
}
