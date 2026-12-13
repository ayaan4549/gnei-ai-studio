import { Link } from "react-router-dom";

export function StudioLogo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/dashboard" className="inline-flex items-center gap-3 text-foreground no-underline" aria-label="GNEI AI Studio dashboard">
      <span className="studio-orbit flex h-10 w-10 shrink-0 items-center justify-center">
        <span className="font-display text-sm font-extrabold text-accent">G</span>
      </span>
      {!compact && (
        <span className="leading-none">
          <span className="block font-display text-sm font-extrabold tracking-[0.08em]">GNEI AI</span>
          <span className="mt-1 block text-[0.58rem] font-semibold uppercase tracking-[0.3em] text-muted-foreground">Studio</span>
        </span>
      )}
    </Link>
  );
}
