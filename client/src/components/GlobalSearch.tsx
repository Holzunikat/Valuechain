import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Layers, FileText, Workflow, Square } from 'lucide-react';
import type { SearchResult } from '../../../shared/types';
import { api } from '../api/client';
import { useProject } from '../AppContext';

export function resultUrl(r: SearchResult): string {
  if (r.kind === 'activity') return `/bereich/${r.activityId}`;
  if (r.kind === 'process') return `/prozess/${r.processId}`;
  const params = new URLSearchParams();
  if (r.diagramId) params.set('d', r.diagramId);
  if (r.elementId) params.set('el', r.elementId);
  return r.processId ? `/prozess/${r.processId}?${params}` : `/diagramm/${r.diagramId}?${params}`;
}

const ICON = { activity: Layers, process: FileText, diagram: Workflow, element: Square };

export function GlobalSearch() {
  const project = useProject();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => {
      api
        .get<SearchResult[]>(`/api/projects/${project.id}/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => {
          setResults(r);
          setActive(0);
        })
        .catch(() => setResults([]));
    }, 220);
    return () => clearTimeout(t);
  }, [q, project.id]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        ref.current?.querySelector('input')?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const go = (r: SearchResult) => {
    setOpen(false);
    setQ('');
    navigate(resultUrl(r));
  };

  return (
    <div className="relative" ref={ref}>
      <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        className="input h-8 bg-slate-50 pl-8"
        placeholder="Suchen: Aktivitäten, Prozesse, Diagramme, Aufgaben, Rollen, Maschinen … (Strg+K)"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, results.length - 1));
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
          else if (e.key === 'Enter' && results[active]) go(results[active]);
          else if (e.key === 'Escape') setOpen(false);
        }}
        aria-label="Globale Suche"
      />
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[60vh] overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {results.length === 0 && <div className="px-3 py-2 text-sm text-slate-500">Keine Treffer.</div>}
          {results.map((r, i) => {
            const Icon = ICON[r.kind];
            return (
              <button
                key={r.kind + r.id}
                className={`flex w-full items-start gap-2 px-3 py-1.5 text-left text-sm ${i === active ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(r)}
              >
                <Icon size={15} className="mt-0.5 shrink-0 text-slate-400" />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-slate-900">{r.title}</span>
                  <span className="block truncate text-xs text-slate-500">{r.subtitle}</span>
                  {r.match && <span className="block truncate text-xs text-slate-400">{r.match}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
