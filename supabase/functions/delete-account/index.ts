import { z } from "npm:zod@3.25.76";
import { authenticate, corsHeaders, json, serviceClient } from "../_shared/http.ts";

const CONFIRMATION = "DELETE MY ACCOUNT";
const BodySchema = z.object({ confirm: z.literal(CONFIRMATION) });
const BUCKET = "creations";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  const auth = await authenticate(req);
  if (!auth) return json(req, { error: "Please sign in again." }, 401);

  let body: unknown;
  try { body = await req.json(); } catch { return json(req, { error: "Invalid request." }, 400); }
  if (!BodySchema.safeParse(body).success) return json(req, { error: `Type ${CONFIRMATION} to confirm.` }, 400);

  const admin = serviceClient();

  // 1. Remove every stored file under the user's folder.
  for (;;) {
    const { data: files, error } = await admin.storage.from(BUCKET).list(auth.userId, { limit: 100 });
    if (error) {
      console.error("list files failed", error);
      return json(req, { error: "Your files could not be removed. Nothing was deleted." }, 500);
    }
    if (!files?.length) break;
    const { error: removeError } = await admin.storage.from(BUCKET).remove(files.map((file) => `${auth.userId}/${file.name}`));
    if (removeError) {
      console.error("remove files failed", removeError);
      return json(req, { error: "Your files could not be removed. Please try again." }, 500);
    }
  }

  // 2. Delete the auth user. Profiles, roles, jobs and creations cascade from it.
  const { error: deleteError } = await admin.auth.admin.deleteUser(auth.userId);
  if (deleteError) {
    console.error("delete user failed", deleteError);
    return json(req, { error: "Your account could not be deleted. Please contact support." }, 500);
  }
  return json(req, { deleted: true });
});
