// Called by RunPod when an image job finishes. Authenticated by the worker token in the URL.
import { json, serviceClient } from "../_shared/http.ts";
import { checkWorkerToken, finalizeFromRunpod } from "../_shared/runpod.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  const admin = serviceClient();
  if (!(await checkWorkerToken(admin, new URL(req.url).searchParams.get("token")))) {
    return json(req, { error: "Forbidden" }, 403);
  }
  const payload = await req.json().catch(() => null);
  if (!payload || typeof payload.id !== "string") return json(req, { error: "Invalid payload" }, 400);
  const outcome = await finalizeFromRunpod(admin, payload);
  // A non-2xx makes RunPod retry the webhook; only ask for that when a retry could help.
  return json(req, { outcome }, outcome === "upload-error" || outcome === "complete-error" ? 500 : 200);
});
