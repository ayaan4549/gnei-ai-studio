// One-off operator tool: sends a single FLUX.1 Schnell prompt to the RunPod
// serverless endpoint and stores the image privately. Not callable by users:
// requires the x-smoke-token header to match admin_settings.smoke_test_token.
// Actions: {"action":"start","prompt":"..."} then {"action":"status","id":"..."}.
import { json, serviceClient } from "../_shared/http.ts";
import { fluxSchnellWorkflow } from "../_shared/flux.ts";

const RUNPOD = "https://api.runpod.ai/v2";

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  const admin = serviceClient();

  const { data: setting } = await admin.from("admin_settings").select("value").eq("key", "smoke_test_token").maybeSingle();
  const expected = typeof setting?.value === "string" ? setting.value : "";
  if (!expected || req.headers.get("x-smoke-token") !== expected) return json(req, { error: "Forbidden" }, 403);

  const apiKey = Deno.env.get("RUNPOD_API_KEY");
  const endpointId = Deno.env.get("RUNPOD_ENDPOINT_ID");
  if (!apiKey || !endpointId) return json(req, { error: "RUNPOD_API_KEY / RUNPOD_ENDPOINT_ID not set" }, 500);
  const headers = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };

  const body = await req.json().catch(() => ({}));
  if (body.action === "start") {
    // The monthly GPU cap applies to operator tests too.
    const { data: allowed, error: capError } = await admin.rpc("gpu_budget_allows_new_job");
    if (capError || allowed !== true) return json(req, { error: "Monthly GPU budget reached (or could not be checked)." }, 429);
    const prompt = String(body.prompt ?? "").slice(0, 2000);
    const started = Date.now();
    const res = await fetch(`${RUNPOD}/${endpointId}/run`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        input: { workflow: fluxSchnellWorkflow(prompt, Number(body.seed ?? 42), 1024, 1024) },
        policy: { executionTimeout: 300000, ttl: 600000 },
      }),
    });
    const runpod = await res.clone().json().catch(() => null);
    if (runpod?.id) await admin.rpc("record_operator_gpu_usage", { _provider_job_id: String(runpod.id), _gpu_seconds: null });
    return json(req, { httpStatus: res.status, runpod, startedAt: started });
  }

  if (body.action === "status") {
    const res = await fetch(`${RUNPOD}/${endpointId}/status/${encodeURIComponent(String(body.id))}`, { headers });
    const status = await res.json().catch(() => null);
    if (["COMPLETED", "FAILED", "CANCELLED", "TIMED_OUT"].includes(status?.status) && Number.isFinite(Number(status.executionTime))) {
      await admin.rpc("record_operator_gpu_usage", { _provider_job_id: String(body.id), _gpu_seconds: Math.round(Number(status.executionTime) / 10) / 100 });
    }
    if (status?.status !== "COMPLETED") return json(req, { httpStatus: res.status, status });
    const image = status.output?.images?.[0];
    let storagePath: string | null = null;
    if (image?.type === "base64" && typeof image.data === "string") {
      const bytes = Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0));
      storagePath = `_smoke-tests/${body.id}.png`;
      const { error } = await admin.storage.from("creations").upload(storagePath, bytes, { contentType: "image/png", upsert: true });
      if (error) return json(req, { error: `upload failed: ${error.message}` }, 500);
    }
    return json(req, {
      status: "COMPLETED",
      delayTimeMs: status.delayTime,
      executionTimeMs: status.executionTime,
      workerId: status.workerId,
      storagePath,
      imageBytes: image?.data?.length ?? 0,
    });
  }

  if (body.action === "signed-url") {
    const path = String(body.path ?? "");
    if (!path.startsWith("_smoke-tests/")) return json(req, { error: "Only smoke-test files" }, 400);
    const { data, error } = await admin.storage.from("creations").createSignedUrl(path, 60 * 60 * 24);
    return json(req, error ? { error: error.message } : { url: data.signedUrl });
  }

  if (body.action === "health") {
    const res = await fetch(`${RUNPOD}/${endpointId}/health`, { headers });
    return json(req, { httpStatus: res.status, health: await res.json().catch(() => null) });
  }

  // Endpoint configuration (management API). Only GPU types and CUDA versions can be
  // changed here, and worker limits are forced to min 0 / max 1 to cap spending.
  const REST = "https://rest.runpod.io/v1/endpoints";
  const summarise = (e: Record<string, unknown> | null) => e && ({
    id: e.id, name: e.name, gpuTypeIds: e.gpuTypeIds, gpuCount: e.gpuCount, allowedCudaVersions: e.allowedCudaVersions,
    minCudaVersion: e.minCudaVersion, dataCenterIds: e.dataCenterIds, workersMin: e.workersMin, workersMax: e.workersMax,
    idleTimeout: e.idleTimeout, executionTimeoutMs: e.executionTimeoutMs, flashboot: e.flashboot, networkVolumeId: e.networkVolumeId,
  });
  if (body.action === "endpoint-get") {
    const res = await fetch(`${REST}/${endpointId}`, { headers });
    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try { parsed = JSON.parse(text); } catch { /* not JSON */ }
    return json(req, { httpStatus: res.status, endpoint: parsed ? summarise(parsed) : text.slice(0, 300) });
  }
  if (body.action === "endpoint-update") {
    const patch: Record<string, unknown> = { workersMin: 0, workersMax: 1 };
    if (Array.isArray(body.gpuTypeIds)) patch.gpuTypeIds = body.gpuTypeIds.map(String).slice(0, 10);
    if (Array.isArray(body.allowedCudaVersions)) patch.allowedCudaVersions = body.allowedCudaVersions.map(String);
    if (Array.isArray(body.dataCenterIds)) patch.dataCenterIds = body.dataCenterIds.map(String);
    const res = await fetch(`${REST}/${endpointId}`, { method: "PATCH", headers, body: JSON.stringify(patch) });
    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try { parsed = JSON.parse(text); } catch { /* not JSON */ }
    return json(req, { httpStatus: res.status, sent: patch, endpoint: parsed ? summarise(parsed) : text.slice(0, 500) });
  }

  return json(req, { error: "Unknown action" }, 400);
});
