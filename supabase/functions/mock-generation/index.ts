import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";

const BodySchema = z.object({ jobId: z.string().uuid() });

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  let body: unknown;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) return json({ error: "A valid jobId is required" }, 400);

  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: claimsError } = await userClient.auth.getClaims(token);
  if (claimsError || !claimsData?.claims?.sub) return json({ error: "Unauthorized" }, 401);
  const userId = claimsData.claims.sub;

  const { data: job, error: jobError } = await userClient
    .from("generation_jobs").select("*").eq("id", parsed.data.jobId).maybeSingle();
  if (jobError) return json({ error: "Unable to read job" }, 500);
  if (!job || job.user_id !== userId) return json({ error: "Job not found" }, 404);
  if (job.status !== "queued") return json({ error: "Only queued jobs can be processed" }, 409);

  const worker = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { error: processingError } = await worker.from("generation_jobs")
    .update({ status: "processing" }).eq("id", job.id).eq("status", "queued");
  if (processingError) return json({ error: "Unable to start job" }, 500);

  const settings = job.settings && typeof job.settings === "object" ? job.settings : {};
  const cleanPrompt = String(job.prompt).trim().replace(/\s+/g, " ");
  const title = cleanPrompt.length <= 56 ? cleanPrompt : `${cleanPrompt.slice(0, 55)}…`;
  const result = {
    mock: true,
    seed: job.id.replaceAll("-", "").slice(0, 12),
    style: "style" in settings ? settings.style : "Cinematic",
    aspectRatio: "aspectRatio" in settings ? settings.aspectRatio : "16:9",
    ...("duration" in settings ? { duration: settings.duration } : {}),
  };

  const { data: creation, error: creationError } = await worker.from("creations").insert({
    user_id: job.user_id,
    job_id: job.id,
    kind: job.kind,
    title,
    prompt: job.prompt,
    result,
  }).select().single();

  if (creationError) {
    await worker.from("generation_jobs").update({ status: "failed", error_message: "Mock result could not be created" }).eq("id", job.id);
    return json({ error: "Unable to create mock result" }, 500);
  }

  const { error: completeError } = await worker.from("generation_jobs")
    .update({ status: "completed", completed_at: new Date().toISOString(), error_message: null }).eq("id", job.id);
  if (completeError) return json({ error: "Result created, but job completion failed", creation }, 500);

  return json({ creation, mock: true }, 201);
});
