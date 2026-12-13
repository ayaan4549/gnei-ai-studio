import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { CreationKind, GenerationJob } from "@/types";

/** Calls a backend function and turns its JSON `error` field into a readable message. */
async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null);
      throw new Error(payload?.error || "Something went wrong. Please try again.");
    }
    throw new Error("Studio could not be reached. Check your connection and try again.");
  }
  return data as T;
}

export interface SubmitResult { job: { id: string; status: string }; mock: boolean }

export function submitGeneration(kind: CreationKind, prompt: string, settings: Record<string, string | number>, idempotencyKey: string) {
  return callFunction<SubmitResult>("submit-generation", { kind, prompt, settings, idempotencyKey });
}

export function deleteAccount(confirm: string) {
  return callFunction<{ deleted: boolean }>("delete-account", { confirm });
}

/** Polls a job until it finishes. The work itself continues on the server if this page closes. */
export async function waitForJob(jobId: string, { intervalMs = 2000, timeoutMs = 180000 } = {}): Promise<GenerationJob> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { data, error } = await supabase.from("generation_jobs").select("*").eq("id", jobId).single();
    if (error) throw new Error(error.message);
    const job = data as GenerationJob;
    if (job.status === "completed" || job.status === "failed") return job;
    if (Date.now() > deadline) return job;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
