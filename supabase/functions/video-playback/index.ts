// Gives an entitled viewer a temporary link to watch one lesson video.
// Entitlement is decided by the database, using the viewer's own sign-in: the
// lesson must be published, the video verified and live, and the viewer enrolled
// with a package that includes it. The storage bucket stays private.
import { HttpError, json, readJson, uuid } from "../_shared/http.ts";
import { getActor, requireSignIn } from "../_shared/auth.ts";
import { context, type Env } from "../_shared/env.ts";
import { serve } from "../_shared/serve.ts";

const LINK_SECONDS = 60 * 60;

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const ctx = context(env);
  const actor = await getActor(env, request);
  requireSignIn(actor);
  const body = await readJson(request);
  const videoId = uuid(body.video_id, "Video");

  // Asked as the viewer, so the database's own rules give the answer.
  const viewer = ctx.asUser(actor.token!);
  if ((await viewer.rpc("can_view_video", { p_video_id: videoId })) !== true) {
    throw new HttpError(403, "forbidden", "You do not have access to this lesson video.");
  }
  const rows = (await ctx.admin.select("videos", `select=id,storage_key,content_type,processing_status,duration_seconds&limit=1&id=eq.${videoId}`)) as any[];
  const video = rows[0];
  if (!video || video.processing_status !== "ready" || !video.storage_key) {
    throw new HttpError(409, "not_available", "This video is not available right now.");
  }

  // An hour is long enough to watch a lesson and short enough that a leaked link stops working quickly.
  const link = await ctx.storage.presign({ method: "GET", key: video.storage_key, expiresInSeconds: LINK_SECONDS });
  return json({
    video_id: videoId,
    playback: {
      url: link.url,
      content_type: video.content_type,
      supports_range: true,
      expires_at: new Date(link.expiresAt).toISOString(),
    },
  });
}

serve(handleRequest);
