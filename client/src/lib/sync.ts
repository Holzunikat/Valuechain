/**
 * Sync zwischen Geräten (z. B. iPad und Computer).
 *
 * Alles, was Änderungen verzögert speichert (Diagramm-Editor, Prozessinfos), meldet sich hier an. Der Sync-Knopf
 * speichert damit zuerst alles Ausstehende, und der automatische Abgleich weiß, ob gerade ungespeicherte Arbeit
 * offen ist und ein Neuladen noch warten muss.
 */

export interface SyncParticipant {
  /** Ungespeicherte Änderungen vorhanden? */
  isDirty(): boolean;
  /** Speichert alles Ausstehende. Dieses Gerät gewinnt: Konflikte werden mit der eigenen Fassung überschrieben. */
  flush(): Promise<boolean>;
}

const participants = new Set<SyncParticipant>();

export function registerSyncParticipant(p: SyncParticipant): () => void {
  participants.add(p);
  return () => participants.delete(p);
}

export function hasUnsavedChanges(): boolean {
  for (const p of participants) if (p.isDirty()) return true;
  return false;
}

/** Speichert alle ausstehenden Änderungen. Liefert false, wenn etwas nicht gespeichert werden konnte. */
export async function flushAllChanges(): Promise<boolean> {
  const results = await Promise.all([...participants].map((p) => p.flush().catch(() => false)));
  return results.every(Boolean);
}

const CLIENT_ID_KEY = 'vc.clientId';
let memoryClientId = '';

/** Zufällige, dauerhafte ID dieses Browsers, damit ein Gerät nicht auf seinen eigenen Sync reagiert. */
export function getClientId(): string {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    if (!memoryClientId) memoryClientId = Math.random().toString(36).slice(2) + Date.now().toString(36);
    return memoryClientId;
  }
}

/** Lesbarer Gerätename für Hinweise wie „Neue Version vom iPad geladen“. */
export function deviceName(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints ?? 0): string {
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android-Handy' : 'Android-Tablet';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows-PC';
  if (/Linux/.test(ua)) return 'Linux-PC';
  return 'anderen Gerät';
}

/** Darf jetzt automatisch neu geladen werden, ohne dem Benutzer etwas wegzunehmen? */
export function canReloadSafely(): boolean {
  if (hasUnsavedChanges()) return false;
  if (document.querySelector('[role="dialog"]')) return false;
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return false;
  return true;
}
