import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { fluxSchnellWorkflow } from "./flux.ts";
import { titleFromPrompt } from "./mock.ts";

const RUNPOD = "https://api.runpod.ai/v2";
export const IMAGE_MODEL = "flux1-schnell";

// FLUX works best at ~1 megapixel with sides divisible by 16.
const SIZES: Record<string, [number, number]> = {
  "1:1": [1024, 1024],
  "16:9": [1344, 768],
  "9:16": [768, 1344],
  "4:5": [896, 1120],
};

export function runpodConfigured(): boolean {
  return Boolean(Deno.env.get("RUNPOD_API_KEY") && Deno.env.get("RUNPOD_ENDPOINT_ID"));
}

function runpodHeaders() {
  return { Authorization: `Bearer ${Deno.env.get("RUNPOD_API_KEY")}`, "Content-Type": "application/json" };
}

export interface ImageJob {
  id: string;
  user_id: string;
  prompt: string;
  settings: Record<string, unknown>;
}

async function setting(admin: SupabaseClient, key: string): Promise<unknown> {
  const { data } = await admin.from("admin_settings").select("value").eq("key", key).maybeSingle();
  return data?.value;
}

/** Sends an image job to RunPod. Returns the RunPod job id, or throws. */
export async function dispatchImageJob(admin: SupabaseClient, job: ImageJob): Promise<string> {
  const aspect = String(job.settings.aspectRatio ?? "1:1");
  const [width, height] = SIZES[aspect] ?? SIZES["1:1"];
  const style = String(job.settings.style ?? "").trim();
  const prompt = style ? `${job.prompt}\n\nStyle: ${style}.` : job.prompt;
  const seed = parseInt(job.id.replaceAll("-", "").slice(0, 12), 16) % 2 ** 48;

  const base = await setting(admin, "functions_base_url");
  const token = await setting(admin, "worker_token");
  const webhook = typeof base === "string" && typeof token === "string"
    ? `${base}/generation-webhook?token=${encodeURIComponent(token)}`
    : undefined;

  const res = await fetch(`${RUNPOD}/${Deno.env.get("RUNPOD_ENDPOINT_ID")}/run`, {
    method: "POST",
    headers: runpodHeaders(),
    body: JSON.stringify({
      input: { workflow: fluxSchnellWorkflow(prompt, seed, width, height) },
      ...(webhook ? { webhook } : {}),
      // Fail rather than wait forever: 10 min in queue, 5 min running.
      policy: { ttl: 600000, executionTimeout: 300000 },
    }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || typeof body?.id !== "string") {
    throw new Error(`RunPod rejected the job (HTTP ${res.status})`);
  }
  return body.id;
}

export async function fetchRunpodStatus(providerJobId: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(`${RUNPOD}/${Deno.env.get("RUNPOD_ENDPOINT_ID")}/status/${encodeURIComponent(providerJobId)}`, {
    headers: runpodHeaders(),
  });
  if (!res.ok) return null;
  return await res.json().catch(() => null);
}

const FINAL_FAILURES = new Set(["FAILED", "CANCELLED", "TIMED_OUT"]);

/**
 * Applies a RunPod status payload (from the webhook or a status poll) to our job.
 * Safe to call more than once: completion and failure are idempotent in the database.
 */
export async function finalizeFromRunpod(admin: SupabaseClient, payload: Record<string, unknown>): Promise<string> {
  const providerJobId = String(payload.id ?? "");
  const status = String(payload.status ?? "");
  const { data: job } = await admin.from("generation_jobs")
    .select("id, user_id, prompt, settings, status")
    .eq("provider", "runpod").eq("provider_job_id", providerJobId).maybeSingle();
  if (!job) return "unknown-job";
  if (job.status !== "processing" && job.status !== "queued") return "already-final";

  const reportedMs = Number(payload.executionTime ?? NaN);
  const recordFailureCost = () => admin.rpc("record_gpu_cost", {
    _job_id: job.id,
    _gpu_seconds: Number.isFinite(reportedMs) ? Math.round(reportedMs / 10) / 100 : null,
    // No duration reported: book the worst case, because RunPod may still have billed it.
    _estimated: !Number.isFinite(reportedMs),
  });

  if (FINAL_FAILURES.has(status)) {
    console.error("runpod job failed", job.id, status, payload.error);
    await recordFailureCost();
    await admin.rpc("fail_generation_job", { _job_id: job.id, _message: "The image could not be generated. Your credit was refunded." });
    return "failed";
  }
  if (status !== "COMPLETED") return "pending";

  const output = (payload.output ?? {}) as { images?: Array<{ type?: string; data?: string }> };
  const image = output.images?.[0];
  if (image?.type !== "base64" || typeof image.data !== "string") {
    await recordFailureCost();
    await admin.rpc("fail_generation_job", { _job_id: job.id, _message: "The GPU returned no image. Your credit was refunded." });
    return "failed";
  }

  const bytes = Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0));
  const storagePath = `${job.user_id}/${job.id}.png`;
  const { error: uploadError } = await admin.storage.from("creations")
    .upload(storagePath, bytes, { contentType: "image/png", upsert: true });
  if (uploadError) {
    // Leave the job processing; the reconciler retries, and the sweeper refunds after 15 minutes.
    console.error("upload failed", job.id, uploadError);
    return "upload-error";
  }

  const executionMs = Number(payload.executionTime ?? 0);
  const gpuSeconds = Math.round(executionMs / 10) / 100;
  const settings = job.settings as Record<string, unknown>;
  const { error } = await admin.rpc("complete_generation_job", {
    _job_id: job.id,
    _title: titleFromPrompt(job.prompt),
    _result: { aspectRatio: settings.aspectRatio, style: settings.style, executionMs, delayMs: Number(payload.delayTime ?? 0) },
    _storage_path: storagePath,
    _mime_type: "image/png",
    _model: IMAGE_MODEL,
    _gpu_seconds: gpuSeconds,
    _cost_usd: null, // derived in the database (rate + overhead settings)
  });
  if (error) {
    console.error("complete failed", job.id, error);
    return "complete-error";
  }
  return "completed";
}

export async function checkWorkerToken(admin: SupabaseClient, provided: string | null): Promise<boolean> {
  const expected = await setting(admin, "worker_token");
  if (typeof expected !== "string" || !provided || provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return diff === 0;
}
