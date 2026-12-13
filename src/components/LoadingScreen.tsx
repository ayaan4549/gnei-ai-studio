import { StudioLogo } from "./StudioLogo";

export function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background">
      <StudioLogo />
      <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted-foreground"><span className="status-dot animate-pulse" /> Opening your workspace</div>
    </div>
  );
}
