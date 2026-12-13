import { useEffect, useState } from "react";
import { Cpu } from "lucide-react";
import { supabase } from "@/lib/supabase";

type GpuJob = { id: string; created_at: string; status: string; gpu_seconds: number | null; cost_usd: number | null; cost_estimated: boolean; total_seconds: number | null; prompt: string };
type GpuUsage = {
  month: string; budget_usd: number; recorded_usd: number; operator_usd: number; reserved_in_flight_usd: number;
  remaining_usd: number | null; cap_reached: boolean | null; jobs_completed: number; jobs_failed: number; jobs_in_progress: number;
  jobs_estimated_cost: number; avg_cost_usd: number | null; avg_gpu_seconds: number | null; avg_total_seconds: number | null;
  rate_usd_per_second: number; overhead_seconds_per_job: number; jobs: GpuJob[];
};

const usd = (value: number | null | undefined, digits = 2) => (value == null ? "—" : `$${Number(value).toFixed(digits)}`);
const secs = (value: number | null | undefined) => (value == null ? "—" : `${Number(value).toFixed(1)} s`);

/** Admin-only: the database function refuses anyone who is not an admin. */
export function GpuUsagePanel() {
  const [usage, setUsage] = useState<GpuUsage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void supabase.rpc("admin_gpu_usage").then(({ data, error: rpcError }) => {
      if (rpcError) setError(rpcError.message);
      else setUsage(data as GpuUsage);
    });
  }, []);

  if (error) return <section className="panel mt-6 p-6 text-sm text-danger">GPU usage could not be loaded: {error}</section>;
  if (!usage) return <section className="panel mt-6 p-6 text-sm text-muted-foreground">Loading GPU usage…</section>;

  const committed = Number(usage.recorded_usd) + Number(usage.reserved_in_flight_usd);
  const spentPct = usage.budget_usd > 0 ? Math.min(100, (committed / usage.budget_usd) * 100) : 100;
  const tiles = [
    { label: `GPU spend · ${usage.month}`, value: usd(usage.recorded_usd, 4) },
    { label: "Monthly budget (hard cap)", value: usd(usage.budget_usd) },
    { label: "Remaining", value: usd(usage.remaining_usd, 4) },
    { label: "Completed / failed", value: `${usage.jobs_completed} / ${usage.jobs_failed}` },
    { label: "Average cost per image", value: usd(usage.avg_cost_usd, 4) },
    { label: "Average GPU time / total wait", value: `${secs(usage.avg_gpu_seconds)} / ${secs(usage.avg_total_seconds)}` },
  ];

  return (
    <section className="panel mt-6 overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold"><Cpu size={18} className="text-accent" /> GPU usage and cost</h2>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Estimated from RunPod execution time × ${usage.rate_usd_per_second}/s plus {usage.overhead_seconds_per_job} s start-up per job. Your RunPod billing page is the exact figure.
          </p>
        </div>
        <span className={`w-fit rounded-full px-3 py-1.5 text-xs font-semibold ${usage.cap_reached ? "bg-danger/10 text-danger" : "bg-success/10 text-success"}`}>
          {usage.cap_reached ? "Cap reached: new images paused" : "Under budget"}
        </span>
      </div>
      <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((tile) => (
          <div key={tile.label} className="bg-background p-5">
            <p className="text-[0.65rem] uppercase tracking-[0.14em] text-muted-foreground">{tile.label}</p>
            <p className="mt-2 font-display text-xl font-bold">{tile.value}</p>
          </div>
        ))}
      </div>
      <div className="p-6">
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div className={`h-full ${usage.cap_reached ? "bg-danger" : "bg-accent"}`} style={{ width: `${spentPct}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Includes {usd(usage.reserved_in_flight_usd)} held for jobs still running and {usd(usage.operator_usd, 4)} of operator tests.
          {usage.jobs_estimated_cost > 0 && ` ${usage.jobs_estimated_cost} job(s) booked at worst-case cost because RunPod reported no duration.`}
        </p>
      </div>
      <div className="overflow-x-auto border-t border-border">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-muted/60 text-[0.65rem] uppercase tracking-[0.14em] text-muted-foreground">
            <tr><th className="px-6 py-3">Job</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">GPU time</th><th className="px-4 py-3">Total</th><th className="px-6 py-3">Cost</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {usage.jobs.map((job) => (
              <tr key={job.id}>
                <td className="max-w-[260px] px-6 py-3"><p className="truncate">{job.prompt}</p><p className="text-xs text-muted-foreground">{new Date(job.created_at).toLocaleString()}</p></td>
                <td className="px-4 py-3 capitalize">{job.status}</td>
                <td className="px-4 py-3">{secs(job.gpu_seconds)}</td>
                <td className="px-4 py-3">{secs(job.total_seconds)}</td>
                <td className="px-6 py-3">{usd(job.cost_usd, 4)}{job.cost_estimated && <span className="ml-1 text-xs text-muted-foreground">(worst case)</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!usage.jobs.length && <p className="p-8 text-center text-sm text-muted-foreground">No GPU jobs this month.</p>}
      </div>
    </section>
  );
}
