import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock3, Folder, Image, Sparkles, Video } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/PageHeader";
import { MockArtwork } from "@/components/MockArtwork";
import type { Creation } from "@/types";

export function DashboardPage() {
  const { user, profile } = useAuth();
  const [counts, setCounts] = useState({ creations: 0, jobs: 0, favourites: 0 });
  const [recent, setRecent] = useState<Creation[]>([]);
  const [loading, setLoading] = useState(true);
  const name = profile?.display_name || "Creator";

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      const [creations, jobs, favourites, recentResult] = await Promise.all([
        supabase.from("creations").select("id", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("generation_jobs").select("id", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("creations").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("is_favorite", true),
        supabase.from("creations").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(3),
      ]);
      setCounts({ creations: creations.count ?? 0, jobs: jobs.count ?? 0, favourites: favourites.count ?? 0 });
      setRecent((recentResult.data as Creation[]) ?? []);
      setLoading(false);
    };
    void load();
  }, [user]);

  const stats = [{ label: "My creations", value: counts.creations, icon: Folder }, { label: "Mock jobs", value: counts.jobs, icon: Clock3 }, { label: "Favourites", value: counts.favourites, icon: Sparkles }];

  return (
    <>
      <PageHeader eyebrow="Studio overview" title={`Good to see you, ${name}.`} description="Shape a new concept, revisit your library, or pick up where your imagination left off." action={<Link to="/image-studio" className="button-primary">Create something <ArrowRight size={16} /></Link>} />
      <section className="grid gap-4 sm:grid-cols-3">{stats.map((stat) => <div key={stat.label} className="panel flex items-center justify-between p-5 sm:p-6"><div><p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{stat.label}</p><p className="mt-3 font-display text-4xl font-bold">{loading ? "—" : stat.value}</p></div><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent"><stat.icon size={20} /></span></div>)}</section>

      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <Link to="/image-studio" className="panel group relative overflow-hidden p-7 transition hover:border-accent/50 sm:p-8"><div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-accent/5 blur-2xl" /><Image className="text-accent" size={26} /><p className="eyebrow mt-8">Image Studio</p><h2 className="mt-3 font-display text-2xl font-bold">Start with a still.</h2><p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">Compose an image prompt, choose your visual direction and create a mock result.</p><span className="mt-7 flex items-center gap-2 text-sm font-semibold text-accent">Open Image Studio <ArrowRight size={16} className="transition group-hover:translate-x-1" /></span></Link>
        <Link to="/video-studio" className="panel group relative overflow-hidden p-7 transition hover:border-gold/50 sm:p-8"><div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold/5 blur-2xl" /><Video className="text-gold" size={26} /><p className="eyebrow mt-8 !text-gold">Video Studio</p><h2 className="mt-3 font-display text-2xl font-bold">Set an idea in motion.</h2><p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">Develop a video concept with motion direction, duration and format controls.</p><span className="mt-7 flex items-center gap-2 text-sm font-semibold text-gold">Open Video Studio <ArrowRight size={16} className="transition group-hover:translate-x-1" /></span></Link>
      </section>

      <section className="mt-10"><div className="mb-5 flex items-center justify-between"><div><p className="eyebrow">Your private library</p><h2 className="mt-2 font-display text-xl font-bold">Recent creations</h2></div><Link to="/library" className="text-sm text-accent">View all</Link></div>{recent.length ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{recent.map((creation) => <Link to="/library" key={creation.id} className="panel overflow-hidden transition hover:border-accent/40"><MockArtwork kind={creation.kind} seed={creation.result.seed || creation.id} /><div className="p-5"><p className="truncate font-display text-sm font-bold">{creation.title}</p><p className="mt-2 text-xs uppercase tracking-wider text-muted-foreground">{creation.kind} · {new Date(creation.created_at).toLocaleDateString()}</p></div></Link>)}</div> : <div className="panel flex flex-col items-center px-6 py-12 text-center"><Folder className="text-muted-foreground" size={28} /><h3 className="mt-4 font-display text-lg font-bold">Your canvas is wide open.</h3><p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">Your first mock creation will appear here. No AI provider is connected in this phase.</p><Link to="/image-studio" className="button-secondary mt-6">Make your first concept</Link></div>}</section>
    </>
  );
}
