import { useState } from 'react';
import { useApp } from '../AppContext';
import { LogoMark } from '../components/Logo';
import { errorMessage } from '../api/client';

export function LoginPage() {
  const { login } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-50 p-4">
      <form
        className="card w-full max-w-sm p-8 shadow-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await login(username, password);
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <LogoMark size={48} />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Valuechain</h1>
            <p className="text-sm text-slate-500">Business Process Manager</p>
          </div>
        </div>
        <label className="label" htmlFor="u">
          Benutzername
        </label>
        <input id="u" className="input mb-3" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
        <label className="label" htmlFor="p">
          Passwort
        </label>
        <input id="p" type="password" className="input mb-4" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full justify-center py-2" disabled={busy}>
          {busy ? 'Anmeldung …' : 'Anmelden'}
        </button>
      </form>
    </div>
  );
}
