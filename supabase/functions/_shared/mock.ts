import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";

export interface ClaimedJob {
  id: string;
  user_id: string;
  kind: "image" | "video";
  prompt: string;
  settings: Record<string, unknown>;
}

export function titleFromPrompt(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, " ");
  return clean.length <= 56 ? clean : `${clean.slice(0, 55)}…`;
}

/**
 * Mock provider: produces a clearly labelled placeholder record, never AI output.
 * Runs in the background after the HTTP response, so closing the browser does not stop it.
 */
export async function runMockJob(worker: SupabaseClient, job: ClaimedJob): Promise<void> {
  try {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const result = {
      mock: true,
      seed: job.id.replaceAll("-", "").slice(0, 12),
      style: job.settings.style ?? "Cinematic",
      aspectRatio: job.settings.aspectRatio ?? "16:9",
      ...("duration" in job.settings ? { duration: job.settings.duration } : {}),
    };
    // job_id is unique, so a repeated run cannot create a second creation.
    const { error: creationError } = await worker.from("creations").upsert({
      user_id: job.user_id,
      job_id: job.id,
      kind: job.kind,
      title: titleFromPrompt(job.prompt),
      prompt: job.prompt,
      result,
      model: "mock",
    }, { onConflict: "job_id", ignoreDuplicates: true });
    if (creationError) throw creationError;
    await worker.from("generation_jobs")
      .update({ status: "completed", completed_at: new Date().toISOString(), error_message: null })
      .eq("id", job.id).eq("status", "processing");
  } catch (error) {
    console.error("mock job failed", job.id, error);
    await worker.from("generation_jobs")
      .update({ status: "failed", completed_at: new Date().toISOString(), error_message: "The mock result could not be created." })
      .eq("id", job.id).eq("status", "processing");
  }
}
