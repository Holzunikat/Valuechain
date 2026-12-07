import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { Dialog } from './Dialog';

type ToastKind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}
interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}
interface PromptOptions {
  title: string;
  label: string;
  value?: string;
  confirmLabel?: string;
}

interface FeedbackApi {
  toast: (text: string, kind?: ToastKind) => void;
  confirm: (o: ConfirmOptions) => Promise<boolean>;
  prompt: (o: PromptOptions) => Promise<string | null>;
}

const Ctx = createContext<FeedbackApi | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirm] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const [promptState, setPrompt] = useState<(PromptOptions & { resolve: (v: string | null) => void }) | null>(null);
  const [promptValue, setPromptValue] = useState('');
  const idRef = useRef(0);

  const toast = useCallback((text: string, kind: ToastKind = 'success') => {
    const id = ++idRef.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setConfirm({ ...o, resolve })), []);
  const prompt = useCallback(
    (o: PromptOptions) =>
      new Promise<string | null>((resolve) => {
        setPromptValue(o.value ?? '');
        setPrompt({ ...o, resolve });
      }),
    [],
  );

  const closeConfirm = (v: boolean) => {
    confirmState?.resolve(v);
    setConfirm(null);
  };
  const closePrompt = (v: string | null) => {
    promptState?.resolve(v);
    setPrompt(null);
  };

  return (
    <Ctx.Provider value={{ toast, confirm, prompt }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[200] flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex max-w-sm items-start gap-2 rounded-lg border px-3 py-2 text-sm shadow-md ${
              t.kind === 'error' ? 'border-red-200 bg-red-50 text-red-800' : t.kind === 'info' ? 'border-slate-200 bg-white text-slate-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {t.kind === 'error' ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : t.kind === 'info' ? <Info size={16} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
      {confirmState && (
        <Dialog
          title={confirmState.title}
          onClose={() => closeConfirm(false)}
          footer={
            <>
              <button className="btn" onClick={() => closeConfirm(false)}>
                Abbrechen
              </button>
              <button data-autofocus className={confirmState.danger ? 'btn-danger' : 'btn-primary'} onClick={() => closeConfirm(true)}>
                {confirmState.confirmLabel ?? 'OK'}
              </button>
            </>
          }
        >
          <div className="text-sm text-slate-700">{confirmState.message}</div>
        </Dialog>
      )}
      {promptState && (
        <Dialog
          title={promptState.title}
          onClose={() => closePrompt(null)}
          footer={
            <>
              <button className="btn" onClick={() => closePrompt(null)}>
                Abbrechen
              </button>
              <button className="btn-primary" disabled={!promptValue.trim()} onClick={() => closePrompt(promptValue.trim())}>
                {promptState.confirmLabel ?? 'Speichern'}
              </button>
            </>
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (promptValue.trim()) closePrompt(promptValue.trim());
            }}
          >
            <label className="label">{promptState.label}</label>
            <input className="input" value={promptValue} onChange={(e) => setPromptValue(e.target.value)} maxLength={300} />
          </form>
        </Dialog>
      )}
    </Ctx.Provider>
  );
}

export function useFeedback(): FeedbackApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('FeedbackProvider missing');
  return c;
}
