// Choosing a new password. Used when invited staff first sign in (their account
// starts with a temporary password), after a password-reset link is opened, and on
// the profile page.
import { useState, type FormEvent } from "react";
import { supabase, friendlyError } from "../lib/supabase";
import { useSession } from "../lib/session";
import { Button, Field, Input, Notice, useToast } from "./ui";

/** What every password must satisfy. Checked before anything is sent. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Use at least 8 characters. A short sentence you will remember works well.";
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password)) return "Include an upper-case and a lower-case letter.";
  if (!/\d/.test(password)) return "Include a number.";
  if (password.length > 128) return "Use at most 128 characters.";
  if (/^(\d)\1+$/.test(password) || /^(.)\1+$/.test(password)) return "Do not use the same character throughout.";
  return null;
}

interface Props {
  /** Null when the page already provides a heading. */
  title: string | null;
  description: string;
  /** Whether the account is flagged as still using a temporary password. */
  temporary: boolean;
  onDone: () => void;
}

export function SetPasswordForm({ title, description, temporary, onDone }: Props) {
  const session = useSession();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== confirm) return setError("The two passwords do not match.");
    setBusy(true);
    setError(null);
    try {
      const { error: failure } = await supabase.auth.updateUser({ password });
      if (failure) throw failure;
      // Note on the profile that the person has now chosen their own password.
      const profile = await session.refresh();
      if (profile?.must_change_password) {
        const { error: note } = await supabase.from("profiles").update({ must_change_password: false }).eq("id", profile.id);
        if (note) throw note;
        await session.refresh();
      }
      session.finishRecovery();
      toast("Your password has been updated.");
      onDone();
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="stack">
      <div>
        {title ? <h1>{title}</h1> : null}
        <p className="muted small" style={{ marginTop: 4 }}>{description}</p>
      </div>
      {temporary ? (
        <Notice tone="warning" title="This account started with a temporary password">
          Choose your own password before continuing. Until then, the rest of the application stays closed.
        </Notice>
      ) : null}
      <Field label="New password" hint="At least 8 characters, with an upper-case letter, a lower-case letter and a number." error={error}>
        <Input type={show ? "text" : "password"} value={password} onChange={(event) => { setPassword(event.target.value); setError(null); }} autoComplete="new-password" minLength={8} maxLength={128} />
      </Field>
      <Field label="Repeat the new password">
        <Input type={show ? "text" : "password"} value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" maxLength={128} />
      </Field>
      <div className="cluster cluster--between">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShow((value) => !value)}>{show ? "Hide passwords" : "Show passwords"}</button>
        <Button type="submit" loading={busy}>Save password</Button>
      </div>
      <p className="muted small">Never share your password, and never reuse the password of your brokerage or bank accounts here.</p>
    </form>
  );
}
