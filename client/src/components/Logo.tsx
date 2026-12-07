/** Valuechain logo: an open hand holding a star. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0f766e" />
      <path
        d="M20 54V30a4 4 0 0 1 8 0v-14a4 4 0 0 1 8 0v12a4 4 0 0 1 8 0v4a4 4 0 0 1 8 0v12c0 6-4 10-10 10H26a6 6 0 0 1-6-4z"
        fill="#fff"
      />
      <path d="M36 33l2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7z" fill="#f59e0b" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-tight text-slate-900">Valuechain</span>
    </span>
  );
}
