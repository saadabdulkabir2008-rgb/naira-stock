// Finishes a lesson-video upload.
// Management only, called once the browser's upload has finished. The file is
// checked in private storage — it exists, it is the size and type that were
// declared, and its header really is a video — and only then is it marked ready.
// Nothing a client sends can mark an upload ready on its own.
import { HttpError, json, readJson, uuid } from "../_shared/http.ts";
import { getActor, OPS, requireRole } from "../_shared/auth.ts";
import { context, type Env } from "../_shared/env.ts";
import { probeMedia } from "../_shared/mp4.ts";
import { serve } from "../_shared/serve.ts";

const HEAD_BYTES = 262_144;
const TAIL_BYTES = 524_288;

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const ctx = context(env);
  const actor = await getActor(env, request);
  await requireRole(env, actor, OPS, "publish lesson videos");

  const body = await readJson(request);
  const videoId = uuid(body.video_id, "Video");
  const rows = (await ctx.admin.select("videos", `select=*&limit=1&id=eq.${videoId}`)) as any[];
  const video = rows[0];
  if (!video) throw new HttpError(404, "not_found", "That video does not exist.");
  if (video.processing_status === "ready") throw new HttpError(409, "already_verified", "This video has already been verified.");
  if (!video.storage_key) throw new HttpError(409, "no_upload", "Start the upload first.");

  const fail = async (reason: string) => {
    await ctx.admin.update("videos", { processing_status: "failed", processing_error: reason, updated_at: new Date().toISOString() }, `id=eq.${videoId}`);
    return json({ video_id: videoId, status: "failed", reason }, 200);
  };

  const info = await ctx.storage.head(video.storage_key);
  if (!info.exists) return fail("The upload did not arrive in storage. Upload the file again.");
  const size = info.size ?? 0;
  if (size === 0) return fail("The uploaded file is empty.");
  if (size > ctx.maxVideoBytes) return fail("The uploaded file is larger than the limit.");
  if (size !== Number(video.file_size)) return fail("The uploaded file's size does not match what was declared. Start the upload again.");
  // R2 reports the content type the upload was signed for; a mismatch means the wrong file was sent.
  if (info.contentType && info.contentType.split(";")[0].trim() !== video.content_type) {
    return fail("The uploaded file is not the type of video that was declared.");
  }

  const head = (await ctx.storage.readRange(video.storage_key, 0, Math.min(HEAD_BYTES, size) - 1)).bytes;
  let tail: Uint8Array | null = null;
  if (video.content_type === "video/mp4" && size > head.length) {
    tail = (await ctx.storage.readTail(video.storage_key, size, Math.min(TAIL_BYTES, size))).bytes;
  }
  const probe = probeMedia(video.content_type, head, tail, size);
  if (probe.container === "unknown") {
    return fail(`The file is not a valid ${video.content_type === "video/webm" ? "WebM" : "MP4"} video. Export it again from your video editor.`);
  }

  const patch: Record<string, unknown> = {
    processing_status: "ready",
    processing_error: null,
    file_size: size,
    updated_at: new Date().toISOString(),
  };
  // When the file itself yields a duration, it replaces whatever the uploader declared.
  if (probe.durationSeconds !== null) patch.duration_seconds = Math.round(probe.durationSeconds);
  await ctx.admin.update("videos", patch, `id=eq.${videoId}`);

  return json({
    video_id: videoId,
    status: "ready",
    file_size: size,
    duration_seconds: patch.duration_seconds ?? null,
    // Honest about the limits of what was done: the file was checked, not converted.
    transcoded: false,
    note: "The file was checked and is published as uploaded. It was not converted or optimised.",
  });
}

serve(handleRequest);
