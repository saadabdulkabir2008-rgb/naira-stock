// Invites a member of staff by email.
// Administrators may invite instructors and support staff; only the CEO may
// invite finance officers or administrators. There is no CEO invitation: a
// second CEO is appointed by the CEO changing an existing account's role.
import { HttpError, json, readJson, text } from "../_shared/http.ts";
import { getActor, requireRole } from "../_shared/auth.ts";
import { context, type Env } from "../_shared/env.ts";
import { serve } from "../_shared/serve.ts";

const STAFF_ROLES = ["instructor", "support", "finance", "admin"];
const SENIOR_ROLES = ["finance", "admin"];

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const ctx = context(env);
  const actor = await getActor(env, request);
  const callerRole = await requireRole(env, actor, ["ceo", "admin"], "invite staff");

  const body = await readJson(request);
  const role = text(body.role, "Role", { max: 20 })!;
  if (!STAFF_ROLES.includes(role)) {
    throw new HttpError(400, "invalid_request", "Staff can be invited as an instructor, support officer, finance officer or administrator.");
  }
  const email = text(body.email, "Email address", { max: 254 })!.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "invalid_request", "Enter a valid email address.");
  const fullName = text(body.full_name, "Full name", { min: 2, max: 120 })!;
  // Checked before anything is sent, so nobody is left invited with the wrong role.
  if (SENIOR_ROLES.includes(role) && callerRole !== "ceo") {
    throw new HttpError(403, "forbidden", "Only the CEO can invite finance officers or administrators.");
  }

  // The sign-in service emails the invitation and the person sets their own password.
  // No password is created here, so none can be leaked or reused.
  const invitation = await ctx.auth.invite(email, { full_name: fullName });
  if (invitation.status === 422) {
    throw new HttpError(409, "already_registered", "Someone with that email address already has an account. Change their role from the Staff page instead.");
  }
  if (!invitation.ok || !invitation.data?.id) {
    console.error("Invitation failed", invitation.status, invitation.data?.error_code || invitation.data?.msg || "");
    throw new HttpError(502, "invitation_failed", "The invitation could not be sent. Check the email address and try again.");
  }

  // The database function applies the same rule once more and writes the audit entry.
  await ctx.asUser(actor.token!).rpc("claim_invited_staff", { p_user_id: invitation.data.id, p_role: role });

  return json({
    user_id: invitation.data.id,
    email,
    role,
    message: `An invitation email is on its way to ${email}. They sign in with the link in it and choose their own password.`,
  }, 201);
}

serve(handleRequest);
