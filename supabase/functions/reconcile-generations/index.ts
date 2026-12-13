// Safety net, called every 30 s by pg_cron while GPU jobs are running: polls RunPod
// for jobs whose webhook has not arrived and finishes them the same way.
import { json, serviceClient } from "../_shared/http.ts";
import { checkWorkerToken, fetchRunpodStatus, finalizeFromRunpod, runpodConfigured } from "../_shared/runpod.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  const admin = serviceClient();
  if (!(await checkWorkerToken(admin, req.headers.get("x-worker-token")))) return json(req, { error: "Forbidden" }, 403);
  if (!runpodConfigured()) return json(req, { error: "RunPod not configured" }, 500);

  const { data: jobs } = await admin.from("generation_jobs")
    .select("id, provider_job_id")
    .eq("status", "processing").eq("provider", "runpod").not("provider_job_id", "is", null)
    .lt("started_at", new Date(Date.now() - 20000).toISOString())
    .order("started_at").limit(10);

  const results: Record<string, string> = {};
  for (const job of jobs ?? []) {
    const status = await fetchRunpodStatus(job.provider_job_id!);
    results[job.id] = status ? await finalizeFromRunpod(admin, status) : "status-unavailable";
  }
  return json(req, { checked: jobs?.length ?? 0, results });
});
