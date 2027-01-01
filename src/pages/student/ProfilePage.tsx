// The student's own details. The role, email and account status are managed by the
// academy and are shown read-only; everything editable here is the student's own profile.
import { useState, type FormEvent } from "react";
import { friendlyError, supabase } from "../../lib/supabase";
import { usePageTitle } from "../../lib/title";
import { useSession } from "../../lib/session";
import { AppShell } from "../../components/layout/AppShell";
import { Button, Card, Field, Input, Notice, Select, Textarea, useToast } from "../../components/ui";
import { ROLE_LABEL } from "../../lib/navigation";
import { SetPasswordForm } from "../../components/SetPasswordForm";

const ZONES = ["Africa/Lagos", "Africa/Abidjan", "Africa/Accra", "Africa/Nairobi", "Africa/Johannesburg", "Africa/Cairo", "Europe/London", "America/New_York", "Asia/Dubai"];

export default function ProfilePage({ area = "student" }: { area?: "student" | "instructor" | "finance" | "support" | "admin" }) {
  usePageTitle("My profile");
  const session = useSession();
  const profile = session.profile;
  return (
    <AppShell area={area} title="My profile" description="Your details, and how to change your password.">
      {!profile ? null : (
        <div className="grid grid--2">
          <DetailsForm key={profile.id} />
          <div className="stack">
            <Card title="Account" flush>
              <div className="card__body">
                <dl className="key-values">
                  <div className="key-values__row"><dt>Email</dt><dd>{profile.email}</dd></div>
                  <div className="key-values__row"><dt>Role</dt><dd>{ROLE_LABEL[profile.role]}</dd></div>
                  {profile.role === "student" ? <div className="key-values__row"><dt>Student ID</dt><dd><strong>{profile.student_identifier || "Assigned after verification"}</strong></dd></div> : null}
                  <div className="key-values__row"><dt>Status</dt><dd>{profile.is_active ? "Active" : "Not active"}</dd></div>
                </dl>
                <p className="muted small" style={{ marginTop: 12 }}>Your email address and role are managed by the academy. To change them, {profile.role === "student" ? "raise a support request" : "ask an Administrator"}.</p>
              </div>
            </Card>
            <Card title="Change your password" flush>
              <div className="card__body">
                <SetPasswordForm
                  title={null}
                  description="Choose a new password. It takes effect immediately on every device you are signed in on."
                  temporary={false}
                  onDone={() => undefined}
                />
              </div>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function DetailsForm() {
  const session = useSession();
  const toast = useToast();
  const profile = session.profile!;
  const [values, setValues] = useState({ full_name: profile.full_name ?? "", phone: profile.phone ?? "", headline: profile.headline ?? "", bio: profile.bio ?? "", timezone: profile.timezone || "Africa/Lagos" });
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (field: keyof typeof values) => (event: { target: { value: string } }) => setValues((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (values.full_name.trim().length < 3) return setFailure("Enter your full name.");
    setBusy(true);
    setFailure(null);
    try {
      const { error } = await supabase.from("profiles").update({
        full_name: values.full_name.trim(),
        phone: values.phone.trim() || null,
        headline: values.headline.trim() || null,
        bio: values.bio.trim() || null,
        timezone: values.timezone,
      }).eq("id", profile.id);
      if (error) throw error;
      await session.refresh();
      toast("Your details have been saved.");
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Your details" description="Your name is what appears on your certificate." flush>
      <form className="card__body stack" onSubmit={submit} noValidate>
        {failure ? <Notice tone="danger">{failure}</Notice> : null}
        <Field label="Full name" required>
          <Input value={values.full_name} onChange={set("full_name")} maxLength={120} autoComplete="name" />
        </Field>
        <div className="grid grid--2">
          <Field label="Phone number" hint="Optional.">
            <Input value={values.phone} onChange={set("phone")} maxLength={30} autoComplete="tel" inputMode="tel" />
          </Field>
          <Field label="Time zone" hint="Times are shown in this zone.">
            <Select value={values.timezone} onChange={set("timezone")}>
              {ZONES.includes(values.timezone) ? null : <option value={values.timezone}>{values.timezone}</option>}
              {ZONES.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Headline" hint="Optional. A line about yourself, for example your work or studies.">
          <Input value={values.headline} onChange={set("headline")} maxLength={160} />
        </Field>
        <Field label="About you" hint="Optional.">
          <Textarea value={values.bio} onChange={set("bio")} rows={4} maxLength={2000} />
        </Field>
        <div><Button type="submit" loading={busy}>Save details</Button></div>
      </form>
    </Card>
  );
}
