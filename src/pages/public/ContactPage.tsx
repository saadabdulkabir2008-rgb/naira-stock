// The public contact page. Messages go to the "contact" server function, which checks
// every field, turns away simple robots and stores the message for support staff.
import { useState, type FormEvent } from "react";
import { Mail, Phone, Send } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { callFunction, friendlyError } from "../../lib/supabase";
import { loadContact } from "../../lib/public";
import { routes } from "../../lib/config";
import { useSession } from "../../lib/session";
import { Button, ErrorText, Field, Input, Notice, Textarea } from "../../components/ui";
import { PublicLayout, PublicState } from "./PublicLayout";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function ContactPage() {
  const session = useSession();
  const contact = useData(() => loadContact(), []);

  return (
    <PublicLayout>
      <PublicState loading={contact.initialLoading} error={contact.error} onRetry={contact.reload} />
      <section className="hero hero--slim">
        <div className="container">
          <span className="eyebrow">Contact</span>
          <h1>Talk to the academy</h1>
          <p className="hero__lead">Questions about the programme, packages or payments are welcome. We reply by email.</p>
        </div>
      </section>

      <section className="section">
        <div className="container two-col">
          <ContactForm />

          <aside className="stack">
            {contact.data ? (
              <div className="cohort-card">
                <h3>Reach us directly</h3>
                {contact.data.enquiry_phone ? (
                  <p className="cluster" style={{ justifyContent: "flex-start", gap: 10 }}><Phone size={18} aria-hidden /><a href={`tel:${contact.data.enquiry_phone.replace(/\s+/g, "")}`}>{contact.data.enquiry_phone}</a></p>
                ) : null}
                {contact.data.enquiry_email ? (
                  <p className="cluster" style={{ justifyContent: "flex-start", gap: 10 }}><Mail size={18} aria-hidden /><a href={`mailto:${contact.data.enquiry_email}`}>{contact.data.enquiry_email}</a></p>
                ) : null}
                {!contact.data.enquiry_phone && !contact.data.enquiry_email ? <p className="muted small">The enquiry phone number and email address will be published here shortly. The form on the left reaches us in the meantime.</p> : null}
              </div>
            ) : null}
            <div className="cohort-card">
              <h3>Before you write</h3>
              <p className="small" style={{ color: "#33415e" }}>
                {session.status === "authenticated" ? (
                  session.role === "student" ? (
                    <>You are signed in, so a request from the <Link to="/app/support">support page in your portal</Link> reaches the right person fastest and keeps the conversation together.</>
                  ) : (
                    <>You are signed in to the {session.role === "support" ? <Link to="/support">support area</Link> : "staff area"}; this form is mainly for visitors.</>
                  )
                ) : (
                  <>Already a student? <Link to={routes.login}>Sign in</Link> and raise a request from the support page in your portal, where it is tracked until it is resolved.</>
                )}
              </p>
              <p className="small" style={{ color: "#33415e" }}>
                Checking a certificate? Use the <Link to={routes.verify}>verification page</Link> instead.
              </p>
            </div>
            <div className="cohort-card">
              <h3>Common questions</h3>
              <p className="small" style={{ color: "#33415e" }}>Prices and what each package includes are on the <Link to={routes.packages}>packages page</Link>; dates for the next cohort are on the <Link to={routes.programme}>programme page</Link>.</p>
            </div>
          </aside>
        </div>
      </section>
    </PublicLayout>
  );
}

function ContactForm() {
  const [values, setValues] = useState({ name: "", email: "", phone: "", subject: "", message: "", company: "", website: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const set = (field: keyof typeof values) => (event: { target: { value: string } }) => {
    setValues((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: "" }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (values.name.trim().length < 2) found.name = "Enter your name.";
    if (!EMAIL.test(values.email.trim())) found.email = "Enter the email address we should reply to.";
    if (values.phone.trim() && !/^[+\d][\d\s()-]{6,29}$/.test(values.phone.trim())) found.phone = "Enter a phone number in the usual way, or leave this empty.";
    if (values.subject.trim().length < 3) found.subject = "Tell us what the message is about.";
    if (values.message.trim().length < 10) found.message = "Add a little more detail, so we can help.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSending(true);
    setFailure(null);
    try {
      const result = await callFunction<{ message?: string }>("contact", {
        name: values.name.trim(),
        email: values.email.trim(),
        phone: values.phone.trim(),
        subject: values.subject.trim(),
        message: values.message.trim(),
        company: values.company,
        website: values.website,
        page: window.location.pathname,
      });
      setSent(result.message ?? "Thank you. Your message has been received.");
      setValues({ name: "", email: "", phone: "", subject: "", message: "", company: "", website: "" });
    } catch (error) {
      setFailure(friendlyError(error));
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div className="card"><div className="card__body">
        <Notice tone="success" title="Message received">{sent}</Notice>
        <div className="cluster" style={{ marginTop: 16 }}>
          <Button variant="secondary" onClick={() => setSent(null)}>Send another message</Button>
          <Link to={routes.home} className="btn btn--ghost">Back to the home page</Link>
        </div>
      </div></div>
    );
  }

  return (
    <form className="card" onSubmit={submit} noValidate>
      <div className="card__body stack">
        <div>
          <h2 className="card__title" style={{ fontSize: "var(--text-xl)" }}>Send a message</h2>
          <p className="card__desc">Fields marked Required must be filled in.</p>
        </div>
        {failure ? <Notice tone="danger" title="Your message was not sent">{failure}</Notice> : null}
        <div className="grid grid--2">
          <Field label="Your name" required error={errors.name}>
            <Input value={values.name} onChange={set("name")} autoComplete="name" maxLength={120} />
          </Field>
          <Field label="Phone number" hint="Optional." error={errors.phone}>
            <Input value={values.phone} onChange={set("phone")} autoComplete="tel" inputMode="tel" maxLength={30} />
          </Field>
        </div>
        <Field label="Email address" hint="We reply to this address." required error={errors.email}>
          <Input type="email" value={values.email} onChange={set("email")} autoComplete="email" maxLength={254} />
        </Field>
        <Field label="Subject" required error={errors.subject}>
          <Input value={values.subject} onChange={set("subject")} maxLength={160} />
        </Field>
        <Field label="Message" required error={errors.message}>
          <Textarea value={values.message} onChange={set("message")} rows={6} maxLength={4000} />
        </Field>
        {/* Invisible to people. A robot that fills these in is ignored, and gets the same "thank you". */}
        <div className="honeypot" aria-hidden>
          <label>Company<input name="company" tabIndex={-1} autoComplete="off" value={values.company} onChange={set("company")} /></label>
          <label>Website<input name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={set("website")} /></label>
        </div>
        <div className="cluster cluster--between">
          <span className="muted small">Please do not include bank details or passwords.</span>
          <Button type="submit" loading={sending} icon={<Send size={16} aria-hidden />}>Send message</Button>
        </div>
      </div>
    </form>
  );
}
