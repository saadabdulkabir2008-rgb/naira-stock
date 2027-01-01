// Starts a lesson-video upload.
// Management only. Creates the video record as an unverified draft and hands back a
// short-lived link that accepts exactly one PUT of one file type. The file goes
// straight from the browser to private storage: it never passes through a server.
import { HttpError, boolean, integer, json, readJson, text, uuid } from "../_shared/http.ts";
import { getActor, OPS, requireRole } from "../_shared/auth.ts";
import { context, type Env } from "../_shared/env.ts";
import { serve } from "../_shared/serve.ts";

const EXTENSIONS: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm" };
const UPLOAD_WINDOW_SECONDS = 15 * 60;

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const ctx = context(env);
  const actor = await getActor(env, request);
  await requireRole(env, actor, OPS, "upload lesson videos");

  const body = await readJson(request);
  const title = text(body.title, "Title", { min: 3, max: 200 })!;
  const description = text(body.description, "Description", { max: 2_000, optional: true }) ?? "";
  const contentType = text(body.content_type, "Video type", { max: 40 })!;
  if (!(contentType in EXTENSIONS)) throw new HttpError(400, "invalid_request", "Videos must be MP4 or WebM files.");
  const fileSize = integer(body.file_size, "File size", { min: 1 })!;
  if (fileSize > ctx.maxVideoBytes) {
    throw new HttpError(413, "too_large", `Videos are limited to ${Math.round(ctx.maxVideoBytes / 1_048_576)} MB. Compress the file and try again.`);
  }
  const durationSeconds = integer(body.duration_seconds, "Duration", { min: 1, max: 43_200, optional: true });
  const sortOrder = integer(body.sort_order, "Order", { min: 0, max: 10_000, optional: true }) ?? 0;
  const lessonId = uuid(body.lesson_id, "Lesson");
  const cohortId = body.cohort_id == null || body.cohort_id === "" ? null : uuid(body.cohort_id, "Cohort");
  const premiumOnly = boolean(body.is_premium_only, "Premium only") ?? false;

  if (!(await ctx.admin.select("lessons", `select=id&id=eq.${lessonId}`)).length) {
    throw new HttpError(404, "not_found", "That lesson does not exist.");
  }
  if (cohortId && !(await ctx.admin.select("cohorts", `select=id&id=eq.${cohortId}`)).length) {
    throw new HttpError(404, "not_found", "That cohort does not exist.");
  }

  const videoId = crypto.randomUUID();
  const storageKey = `videos/${videoId}.${EXTENSIONS[contentType]}`;
  await ctx.admin.insert("videos", {
    id: videoId,
    lesson_id: lessonId,
    cohort_id: cohortId,
    title,
    description,
    storage_key: storageKey,
    original_filename: text(body.original_filename, "File name", { max: 255, optional: true }) ?? "",
    content_type: contentType,
    file_size: fileSize,
    duration_seconds: durationSeconds,
    sort_order: sortOrder,
    is_premium_only: premiumOnly,
    status: "draft",
    processing_status: "awaiting_upload",
    created_by: actor.id,
  }, "select=id");

  // The link is bound to this one object, this one method and this one content type.
  const link = await ctx.storage.presign({
    method: "PUT",
    key: storageKey,
    expiresInSeconds: UPLOAD_WINDOW_SECONDS,
    requireHeaders: { "content-type": contentType },
  });
  return json({
    video_id: videoId,
    upload: {
      method: "PUT",
      url: link.url,
      headers: { "Content-Type": contentType },
      expires_at: new Date(link.expiresAt).toISOString(),
    },
  }, 201);
}

serve(handleRequest);
