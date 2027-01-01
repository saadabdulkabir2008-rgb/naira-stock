import Activate from "./Activate";
// Signing in. Also where invited staff choose their own password the first time,
// and where someone who opened a password-reset link sets a new one.
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { friendlyError, supabase } from "../../lib/supabase";
import { Link, navigate, useRouter } from "../../lib/router";
import { homeFor, useSession } from "../../lib/session";
import { IS_LOCAL, SITE_URL, routes } from "../../lib/config";
import { Button, Field, Input, Loading, Notice, useToast } from "../../components/ui";
import { SetPasswordForm } from "../../components/SetPasswordForm";
import { PublicLayout } from "./PublicLayout";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** After signing in, only a page inside this site may be opened. */
function safeNext(value: string | null): string | null {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/login") ? value : null;
}

export default function LoginPage() {
  const session = useSession();
  const { query } = useRouter();
  const next = safeNext(query.get("next"));
  const needsPassword = session.status === "authenticated" && (Boolean(session.profile?.must_change_password) || session.recovery);

  useEffect(() => {
    if (session.status === "authenticated" && !needsPassword) navigate(next ?? homeFor(session.role), { replace: true });
  }, [session.status, session.role, needsPassword, next]);

  return (
    <PublicLayout>
      <section className="auth-page academy-login">
        <aside className="login-intro">
          <span className="academy-label">NairaStock Academy</span>
          <h2>Welcome back.</h2>
          <p>Sign in with your academy email. Your student or admin dashboard opens automatically.</p>
          <img className="market-art" src="/market.svg" alt="" />
        </aside>
        {session.status === "loading" ? (
          <Loading label="Signing you in…" />
        ) : needsPassword ? (
          <div className="auth-card">
            <SetPasswordForm
              title="Choose your own password"
              description="This keeps your account yours alone. You only do this once."
              temporary={Boolean(session.profile?.must_change_password)}
              onDone={() => navigate(homeFor(session.role), { replace: true })}
            />
          </div>
        ) : session.status === "authenticated" ? (
          <Loading label="Opening your area…" />
        ) : (
          <SignInCard next={next} />
        )}
      </section>
    </PublicLayout>
  );
}

function SignInCard({ next }: { next: string | null }) {
  const session = useSession();
  const toast = useToast();
  const [mode, setMode] = useState<"sign-in" | "reset">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [setup,setSetup]=useState<"owner"|"member"|null>(null);
  const [resetSent, setResetSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!EMAIL.test(email.trim())) {
      setError("Enter your email address.");
      return;
    }
    if (mode === "sign-in" && !password) {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === "reset") {
        const { error: failure } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${SITE_URL}${routes.login}` });
        if (failure) throw failure;
        setResetSent(true);
        return;
      }
      if(password.startsWith("NS-")||password.length===72){
        const {data}=await supabase.rpc("pending_login",{p_email:email.trim(),p_password:password});
        if(data==="owner"||data==="member"){setSetup(data);return;}
      }
      const { error: failure } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (failure) throw failure;
      const profile = await session.refresh();
      if (!profile) throw new Error("Your account could not be loaded.");
      // An account still on a temporary password switches to the password step above.
      if (profile.must_change_password) return;
      session.finishRecovery();
      toast(`Welcome back, ${profile.full_name.split(/\s+/)[0]}.`);
      navigate(next ?? homeFor(profile.role), { replace: true });
    } catch (cause) {
      const raw = cause instanceof Error ? cause.message : String(cause);
      setError(
        /invalid login credentials|invalid_credentials/i.test(raw)
          ? "The email address or password is not right. Check them and try again."
          : /email not confirmed|email_not_confirmed/i.test(raw)
            ? "Please confirm your email address first, using the link that was sent to you."
            : /fetch|network|load failed/i.test(raw)
              ? "Could not reach the server. Check your connection and try again."
              : friendlyError(cause),
      );
    } finally {
      setBusy(false);
    }
  };

  if(setup)return <Activate owner={setup==="owner"} initial={email.trim().toLowerCase()} temporary={password} cancel={()=>{setPassword("");setSetup(null)}}/>;
  return (
    <div className="auth-card">
      {resetSent ? (
        <>
          <h1>Check your email</h1>
          <Notice tone="success" title="Reset link requested">
            If an account uses <strong>{email.trim()}</strong>, a link to choose a new password is on its way. It expires after a while.
          </Notice>
          <p className="auth-switch"><Link to={routes.login}>Back to signing in</Link></p>
        </>
      ) : (
        <>
          <h1>{mode === "sign-in" ? "Sign in" : "Reset your password"}</h1>
          <p>{mode === "sign-in" ? "Students and admins sign in here. If you received a temporary password, enter it here." : "Enter the email address on your account."}</p>
          <form onSubmit={submit} noValidate className="stack">
            <Field label="Email address" required error={error}>
              <Input type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(null); }} autoComplete="email" maxLength={254} spellCheck={false} autoFocus />
            </Field>
            {mode === "sign-in" ? (
              <Field label="Password" required>
                <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" maxLength={128} />
              </Field>
            ) : null}
            <Button type="submit" size="lg" block loading={busy}>
              {mode === "sign-in" ? "Sign in" : "Send reset link"}
              {mode === "sign-in" ? <ArrowRight size={18} aria-hidden /> : null}
            </Button>
          </form>
          <p className="auth-switch">
            {mode === "sign-in" ? (
              <>
                <button type="button" className="link-btn" onClick={() => { setMode("reset"); setError(null); }}>Forgotten your password?</button>
                <br />
                <Link className="btn btn--gold btn--md" to={routes.register}>Create student account</Link>
              </>
            ) : (
              <button type="button" className="link-btn" onClick={() => { setMode("sign-in"); setError(null); }}>I remember it — back to signing in</button>
            )}
          </p>
          {mode === "sign-in" && IS_LOCAL ? (
            <p className="muted small" style={{ marginTop: 12 }}>
              Local environment: this computer cannot send email. A new staff invitation is accepted with <code>POST /__local/invitations/accept</code> (see the local guide); the temporary password is printed by <code>npm run dev</code>.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

