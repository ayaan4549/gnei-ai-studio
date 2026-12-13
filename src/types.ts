export type CreationKind = "image" | "video";
export type JobStatus = "queued" | "processing" | "completed" | "failed";

export interface Profile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  preferred_aspect_ratio: string;
  email_updates: boolean;
  created_at: string;
  updated_at: string;
}

export interface GenerationJob {
  id: string;
  user_id: string;
  kind: CreationKind;
  prompt: string;
  status: JobStatus;
  settings: Record<string, string | number>;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  provider: string;
  started_at: string | null;
}

export interface Creation {
  id: string;
  user_id: string;
  job_id: string | null;
  kind: CreationKind;
  title: string;
  prompt: string;
  result: { mock?: boolean; seed?: string; style?: string; aspectRatio?: string; duration?: number };
  is_favorite: boolean;
  storage_path: string | null;
  mime_type: string | null;
  model: string | null;
  created_at: string;
  updated_at: string;
}
