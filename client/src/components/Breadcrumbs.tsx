import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export interface Crumb {
  label: string;
  to?: string;
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Brotkrümelnavigation" className="flex min-w-0 items-center gap-1 text-sm text-slate-500">
      {items.map((c, i) => (
        <span key={i} className="flex min-w-0 items-center gap-1">
          {i > 0 && <ChevronRight size={14} className="shrink-0 text-slate-300" />}
          {c.to ? (
            <Link to={c.to} className="truncate hover:text-slate-900 hover:underline">
              {c.label}
            </Link>
          ) : (
            <span className="truncate font-medium text-slate-900">{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
