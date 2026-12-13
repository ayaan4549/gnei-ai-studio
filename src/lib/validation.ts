import type { CreationKind } from "@/types";

export const ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:5"] as const;
export const VIDEO_DURATIONS = [4, 6, 8] as const;

export function validatePrompt(prompt: string): string | null {
  const length = prompt.trim().length;
  if (length < 3) return "Describe your idea in at least 3 characters.";
  if (length > 2000) return "Keep your prompt under 2,000 characters.";
  return null;
}

export function validateStudioSettings(kind: CreationKind, aspectRatio: string, duration: number): string | null {
  if (!ASPECT_RATIOS.includes(aspectRatio as (typeof ASPECT_RATIOS)[number])) return "Choose a supported aspect ratio.";
  if (kind === "video" && !VIDEO_DURATIONS.includes(duration as (typeof VIDEO_DURATIONS)[number])) return "Choose a 4, 6 or 8 second duration.";
  return null;
}

export function mockTitle(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, " ");
  return clean.length <= 56 ? clean : `${clean.slice(0, 55)}…`;
}

export function isOwnedQueuedJob(job: { user_id: string; status: string }, userId: string): boolean {
  return job.user_id === userId && job.status === "queued";
}
