import { Link } from "react-router-dom";
import { StudioLogo } from "@/components/StudioLogo";

export function NotFoundPage() {
  return <main className="flex min-h-screen flex-col items-center justify-center px-5 text-center"><StudioLogo /><p className="eyebrow mt-16">404 · Off canvas</p><h1 className="mt-4 font-display text-4xl font-bold">This space doesn’t exist.</h1><p className="mt-4 text-muted-foreground">Return to your Studio workspace and keep creating.</p><Link to="/dashboard" className="button-primary mt-8">Back to Studio</Link></main>;
}
