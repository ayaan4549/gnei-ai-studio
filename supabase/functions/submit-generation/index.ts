import { z } from "npm:zod@3.25.76";
import { authenticate, corsHeaders, json, serviceClient } from "../_shared/http.ts";
import { runMockJob, type ClaimedJob } from "../_shared/mock.ts";
import { dispatchImageJob, runpodConfigured } from "../_shared/runpod.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const BodySchema = z.object({
  kind: z.enum(["image", "video"]),
  prompt: z.string().min(3).max(2000),
  settings: z.record(z.union([z.string().max(40), z.number()])).default({}),
  idempotencyKey: z.string().uuid(),
});

// Maps errors raised by create_generation_job() to HTTP responses.
function statusForDbError(code: string | undefined): number {
  switch (code) {
    case "28000": return 401;
    case "42501": return 403;
    case "22023": return 400;
    case "P0001": return 429;
    default: return 500;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  const auth = await authenticate(req);
  if (!auth) return json(req, { error: "Please sign in again." }, 401);

  let body: unknown;
  try { body = await req.json(); } catch { return json(req, { error: "Invalid request." }, 400); }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) return json(req, { error: "Check your prompt and settings." }, 400);
  const { kind, prompt, settings, idempotencyKey } = parsed.data;

  // Runs as the caller: the database checks ownership, limits, suspension and idempotency.
  const { data: job, error } = await auth.userClient.rpc("create_generation_job", {
    _kind: kind, _prompt: prompt, _settings: settings, _idempotency_key: idempotencyKey,
  });
  if (error || !job) {
    const status = statusForDbError(error?.code);
    if (status === 500) console.error("create_generation_job failed", error);
    return json(req, { error: status === 500 ? "The job could not be created." : error?.message }, status);
  }

  // Claim the job exactly once. A retried request for the same job finds it already claimed.
  const worker = serviceClient();
  const useGpu = kind === "image";
  if (useGpu && !runpodConfigured()) {
    await worker.rpc("fail_generation_job", { _job_id: job.id, _message: "Image generation is not configured." });
    return json(req, { error: "Image generation is temporarily unavailable. Your credit was refunded." }, 503);
  }
  const { data: claimed, error: claimError } = await worker.from("generation_jobs")
    .update({ status: "processing", started_at: new Date().toISOString(), attempts: 1, provider: useGpu ? "runpod" : "mock" })
    .eq("id", job.id).eq("status", "queued").eq("attempts", 0)
    .select("id, user_id, kind, prompt, settings").maybeSingle();
  if (claimError) {
    console.error("claim failed", claimError);
    return json(req, { error: "The job could not be started." }, 500);
  }

  if (claimed && useGpu) {
    // Real image: hand the job to the RunPod queue. The result arrives by webhook
    // (with a 30-second polling safety net), so the browser can close at any time.
    try {
      const providerJobId = await dispatchImageJob(worker, claimed as ClaimedJob);
      await worker.from("generation_jobs").update({ provider_job_id: providerJobId }).eq("id", claimed.id);
    } catch (dispatchError) {
      console.error("dispatch failed", claimed.id, dispatchError);
      await worker.rpc("fail_generation_job", { _job_id: claimed.id, _message: "The GPU service could not accept the job. Your credit was refunded." });
      return json(req, { error: "The GPU service is unavailable right now. Your credit was refunded." }, 502);
    }
  } else if (claimed) {
    // Video is still mock-only.
    EdgeRuntime.waitUntil(runMockJob(worker, claimed as ClaimedJob));
  }

  return json(req, { job: { id: job.id, status: claimed ? "processing" : job.status }, mock: !useGpu }, 202);
});
