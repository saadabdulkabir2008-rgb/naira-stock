// Produces the downloadable PDF for an issued certificate.
// A student may download only their own; management may download any. The same
// message covers "no such certificate" and "not yours", so nothing is revealed
// about other people's certificates. A revoked certificate is not issued again
// as a PDF; the public verification page shows its true status.
import { HttpError, uuid } from "../_shared/http.ts";
import { getActor, requireSignIn } from "../_shared/auth.ts";
import { ACADEMY, context, type Env } from "../_shared/env.ts";
import { buildCertificatePdf, type CertificateData } from "../_shared/certificate.ts";
import { serve } from "../_shared/serve.ts";

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const ctx = context(env);
  const actor = await getActor(env, request);
  requireSignIn(actor);
  const certificateId = uuid(new URL(request.url).searchParams.get("id"), "Certificate");

  // Read as the caller, so the database decides whether this certificate is theirs to see.
  const document = (await ctx.asUser(actor.token!).rpc("certificate_document", { p_certificate_id: certificateId })) as (CertificateData & { status: string }) | null;
  if (!document) throw new HttpError(404, "not_found", "That certificate does not exist, or it is not yours to download.");
  if (document.status !== "issued") {
    throw new HttpError(410, "revoked", "This certificate has been revoked and can no longer be downloaded.");
  }

  const site = (env.PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const pdf = buildCertificatePdf(document, ACADEMY(env), `${site}/verify`);
  return new Response(pdf as unknown as BodyInit, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="NairaStock-Certificate-${document.certificate_number}.pdf"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

serve(handleRequest);
