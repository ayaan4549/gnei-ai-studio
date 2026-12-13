import { useEffect, useState } from "react";
import { Clock3, Folder, ShieldCheck, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { PageHeader } from "@/components/PageHeader";
import { GpuUsagePanel } from "@/components/GpuUsagePanel";
import type { GenerationJob, Profile } from "@/types";

export function AdminPage() {
  const [counts, setCounts] = useState({ users: 0, jobs: 0, creations: 0 });
  const [recentJobs, setRecentJobs] = useState<GenerationJob[]>([]);
  const [recentProfiles, setRecentProfiles] = useState<Profile[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      const [users, jobs, creations, jobsResult, profilesResult] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        supabase.from("generation_jobs").select("id", { count: "exact", head: true }),
        supabase.from("creations").select("id", { count: "exact", head: true }),
        supabase.from("generation_jobs").select("*").order("created_at", { ascending: false }).limit(8),
        supabase.from("profiles").select("*").order("created_at", { ascending: false }).limit(6),
      ]);
      const firstError = users.error || jobs.error || creations.error || jobsResult.error || profilesResult.error;
      if (firstError) setError(firstError.message);
      setCounts({ users: users.count ?? 0, jobs: jobs.count ?? 0, creations: creations.count ?? 0 });
      setRecentJobs((jobsResult.data as GenerationJob[]) ?? []); setRecentProfiles((profilesResult.data as Profile[]) ?? []);
    };
    void load();
  }, []);

  const stats = [{ label: "Registered creators", value: counts.users, icon: Users }, { label: "Generation jobs", value: counts.jobs, icon: Clock3 }, { label: "Library items", value: counts.creations, icon: Folder }];
  return (
    <><PageHeader eyebrow="Admin · Read only" title="Studio at a glance." description="Operational visibility across Studio accounts and generation activity. Role policies protect every query." action={<span className="flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-4 py-2 text-xs font-semibold text-gold"><ShieldCheck size={15} /> Admin access</span>} />
      {error && <p role="alert" className="mb-6 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}
      <section className="grid gap-4 sm:grid-cols-3">{stats.map((stat) => <div key={stat.label} className="panel p-6"><stat.icon className="text-gold" size={21} /><p className="mt-5 font-display text-4xl font-bold">{stat.value}</p><p className="mt-2 text-xs uppercase tracking-[0.13em] text-muted-foreground">{stat.label}</p></div>)}</section>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.25fr_0.75fr]"><section className="panel overflow-hidden"><div className="border-b border-border p-6"><h2 className="font-display text-lg font-bold">Recent jobs</h2><p className="mt-2 text-xs text-muted-foreground">Newest activity across creator accounts</p></div><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-muted/60 text-[0.65rem] uppercase tracking-[0.14em] text-muted-foreground"><tr><th className="px-6 py-4">Prompt</th><th className="px-4 py-4">Type</th><th className="px-4 py-4">Status</th><th className="px-6 py-4">Created</th></tr></thead><tbody className="divide-y divide-border">{recentJobs.map((job) => <tr key={job.id}><td className="max-w-[280px] truncate px-6 py-4">{job.prompt}</td><td className="px-4 py-4 capitalize text-muted-foreground">{job.kind}</td><td className="px-4 py-4"><span className="rounded-full bg-success/10 px-2.5 py-1 text-xs capitalize text-success">{job.status}</span></td><td className="px-6 py-4 text-xs text-muted-foreground">{new Date(job.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!recentJobs.length && <p className="p-8 text-center text-sm text-muted-foreground">No generation jobs yet.</p>}</div></section>
      <section className="panel p-6"><h2 className="font-display text-lg font-bold">Newest creators</h2><div className="mt-6 space-y-5">{recentProfiles.map((profile) => <div key={profile.id} className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/10 font-display text-xs font-bold text-accent">{profile.display_name.charAt(0).toUpperCase()}</span><div className="min-w-0"><p className="truncate text-sm font-semibold">{profile.display_name}</p><p className="mt-1 text-xs text-muted-foreground">Joined {new Date(profile.created_at).toLocaleDateString()}</p></div></div>)}{!recentProfiles.length && <p className="text-sm text-muted-foreground">No creators yet.</p>}</div><div className="mt-8 rounded-xl border border-border bg-muted/50 p-4 text-xs leading-5 text-muted-foreground">Admin permissions are read-only in this phase. Role grants must be changed through the protected backend, never from this screen.</div></section></div>
      <GpuUsagePanel />
    </>
  );
}
