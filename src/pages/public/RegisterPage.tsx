
// Applying for a cohort. Two steps on one page: create an account, then choose a
// cohort and package. Payment comes next, on the student's own payments page.
import { useState, type FormEvent } from "react";
import { ArrowRight, Check } from "lucide-react";
import { friendlyError, supabase } from "../../lib/supabase";
import { Link, navigate, useRouter } from "../../lib/router";
import { useData } from "../../lib/data";
import { homeFor, useSession } from "../../lib/session";
import { loadPublicSite } from "../../lib/public";
import { FUNCTIONS, SUPABASE_ANON_KEY, routes } from "../../lib/config";
import { dateLong, money } from "../../lib/format";
import type { Application, Cohort, Enrolment, PackagePricing, Profile } from "../../lib/types";
import { Badge, Button, Field, Input, Loading, Notice, Select, Textarea, confirmed, useToast } from "../../components/ui";

import { PublicLayout, PublicState } from "./PublicLayout";


const OPEN: Application["status"][] = ["submitted", "waitlisted", "admitted"];

export default function RegisterPage() {
  const session = useSession();
  const { query } = useRouter();
  return (
    <PublicLayout>
      {session.status === "loading" ? (
        <section className="auth-page"><Loading label="One moment…" /></section>
      ) : session.status === "anonymous" ? (
        <StudentSignup />
      ) : (
        <section className="auth-page auth-page--top"><ApplicationCard profile={session.profile!} preferred={query.get("package")} /></section>
      )}
    </PublicLayout>
  );
}

async function loadHistory() {
  const [applications, enrolments] = await Promise.all([
    supabase.from("applications").select("id,cohort_id,package_id,status,decision_note,created_at").order("created_at", { ascending: false }),
    supabase.from("enrolments").select("id,cohort_id,package_id,status"),
  ]);
  if (applications.error) throw applications.error;
  if (enrolments.error) throw enrolments.error;
  return { applications: applications.data as Application[], enrolments: enrolments.data as Enrolment[] };
}

const STATUS: Record<string, { label: string; tone: "blue" | "gold" | "green" | "neutral" | "red" }> = {
  submitted: { label: "Application received", tone: "blue" },
  waitlisted: { label: "On the waitlist", tone: "gold" },
  admitted: { label: "Admitted", tone: "green" },
  rejected: { label: "Not successful", tone: "red" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

function ApplicationCard({ profile, preferred }: { profile: Profile; preferred: string | null }) {
  const site = useData(() => loadPublicSite(), []);
  const history = useData(() => loadHistory(), [profile.id]);
  const data = site.data;
  const past = history.data;

  if (profile.role !== "student") {
    return (
      <div className="auth-card">
        <h1>This page is for applicants</h1>
        <p>You are signed in as a member of staff, so there is nothing to apply for here.</p>
        <Link to={homeFor(profile.role)} className="btn btn--primary btn--block">Go to your area</Link>
      </div>
    );
  }

  if (site.error || history.error) {
    return <div className="auth-card"><Notice tone="danger" title="Your application could not be loaded">{site.error ?? history.error}</Notice></div>;
  }
  if (!data || !past) return <div className="auth-card"><Loading label="Loading your application…" /></div>;

  const nameOf = (id: string | null) => data.cohorts.find((cohort) => cohort.id === id)?.name ?? "your cohort";
  const enrolled = past.enrolments.find((enrolment) => enrolment.status === "active" || enrolment.status === "suspended");
  const pending = past.enrolments.find((enrolment) => enrolment.status === "pending_payment");
  const open = past.applications.find((application) => OPEN.includes(application.status));

  if (enrolled) {
    return (
      <div className="auth-card">
        <Badge tone={enrolled.status === "active" ? "green" : "gold"}>{enrolled.status === "active" ? "Enrolled" : "Enrolment paused"}</Badge>
        <h1 style={{ marginTop: 12 }}>You are on {nameOf(enrolled.cohort_id)}</h1>
        <p>{enrolled.status === "active" ? "There is no need to apply again. Your lessons, live classes and assignments are in the student portal." : "Your enrolment is paused. Please contact support from inside the portal and we will help."}</p>
        <Link to={routes.app} className="btn btn--primary btn--lg btn--block">Open my portal<ArrowRight size={18} aria-hidden /></Link>
      </div>
    );
  }

  if (pending) {
    return (
      <div className="auth-card">
        <Badge tone="blue">Payment being confirmed</Badge>
        <h1 style={{ marginTop: 12 }}>We are confirming your payment</h1>
        <p>Your application for {nameOf(pending.cohort_id)} has a payment awaiting confirmation. Your place is held meanwhile, and you are enrolled as soon as finance confirms it against our bank statement.</p>
        <Link to={routes.payments} className="btn btn--primary btn--lg btn--block">See payment status<ArrowRight size={18} aria-hidden /></Link>
      </div>
    );
  }

  if (open) {
    const state = STATUS[open.status] ?? { label: open.status, tone: "neutral" as const };
    return <ApplicationStatus application={open} cohort={nameOf(open.cohort_id)} state={state} onWithdrawn={() => history.reload()} />;
  }

  return <ApplicationForm pricing={data.pricing} recruiting={data.recruiting} profile={profile} preferred={preferred} />;
}

function ApplicationStatus({ application, cohort, state, onWithdrawn }: { application: Application; cohort: string; state: { label: string; tone: "blue" | "gold" | "green" | "neutral" | "red" }; onWithdrawn: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const withdraw = async () => {
    if (!confirmed(`Withdraw your application for ${cohort}? You can apply again later.`)) return;
    setBusy(true);
    setFailure(null);
    try {
      const { error } = await supabase.rpc("withdraw_application", { p_application_id: application.id });
      if (error) throw error;
      toast("Your application has been withdrawn.");
      onWithdrawn();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="auth-card">
      <Badge tone={state.tone}>{state.label}</Badge>
      <h1 style={{ marginTop: 12 }}>Your application for {cohort}</h1>
      <p>
        {application.status === "admitted"
          ? "You have been admitted. Complete your payment to activate your place."
          : application.status === "waitlisted"
            ? application.decision_note || "You are on the waitlist. We will contact you if a place becomes available."
            : "We have your application. The next step is payment: the bank-transfer details are on your payments page, and your place is confirmed once finance matches your transfer."}
      </p>
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      <div className="stack stack--sm">
        <Link to={routes.payments} className="btn btn--primary btn--lg btn--block">Go to payments<ArrowRight size={18} aria-hidden /></Link>
        <Button variant="ghost" block loading={busy} onClick={withdraw}>Withdraw this application</Button>
      </div>
    </div>
  );
}

function ApplicationForm({ pricing, recruiting, profile, preferred }: { pricing: PackagePricing[]; recruiting: Cohort[]; profile: Profile; preferred: string | null }) {
  const toast = useToast();
  const [cohortId, setCohortId] = useState(recruiting[0]?.id ?? "");
  const preferredPackage = pricing.find((pkg) => pkg.code === preferred) ?? pricing[0];
  const [packageId, setPackageId] = useState(preferredPackage?.id ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [motivation, setMotivation] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (recruiting.length === 0 || pricing.length === 0) {
    return (
      <div className="auth-card">
        <h1>Applications are closed at the moment</h1>
        <p>No cohort is open for applications right now. Leave a message and we will let you know when the next one opens.</p>
        <Link to={routes.contact} className="btn btn--primary btn--block">Contact the academy</Link>
      </div>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!recruiting.some((cohort) => cohort.id === cohortId)) found.cohort_id = "Choose a cohort.";
    if (!pricing.some((pkg) => pkg.id === packageId)) found.package_id = "Choose a package.";
    if (phone.trim() && !/^[+\d][\d\s()-]{6,29}$/.test(phone.trim())) found.phone = "Enter a phone number in the usual way, or leave this empty.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    setFailure(null);
    try {
      // The student is taken from the signed-in session by the database; it is never sent.
      // "motivation" cannot be empty-by-null in the database, so it is always sent as text.
      const { error } = await supabase.from("applications").insert({ cohort_id: cohortId, package_id: packageId, phone: phone.trim() || null, motivation: motivation.trim().slice(0, 1000) });
      if (error) throw error;
      toast("Application received. The next step is payment.");
      navigate(routes.payments);
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-card auth-card--xl">
      <h1>Apply for the bootcamp</h1>
      <p>Choose your cohort and package. You are applying as <strong>{profile.full_name}</strong> ({profile.email}).</p>
      {failure ? <Notice tone="danger" title="Your application was not sent">{failure}</Notice> : null}
      <form onSubmit={submit} noValidate className="stack">
        <Field label="Cohort" required error={errors.cohort_id}>
          <Select value={cohortId} onChange={(event) => setCohortId(event.target.value)}>
            {recruiting.map((cohort) => (
              <option key={cohort.id} value={cohort.id}>
                {cohort.name} · starts {cohort.start_date ? dateLong(cohort.start_date) : "on a date to be announced"}
                {cohort.registration_deadline ? ` · apply by ${dateLong(cohort.registration_deadline)}` : ""}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Package" required error={errors.package_id}>
          <div className="package-picker">
            {pricing.map((pkg) => (
              <label key={pkg.id} className="package-option">
                <input type="radio" name="package" value={pkg.id} checked={packageId === pkg.id} onChange={() => setPackageId(pkg.id)} />
                <span className="package-option__box">
                  <span style={{ display: "block" }}>
                    <span className="package-option__name">{pkg.name}</span>
                    <span className="muted small" style={{ display: "block" }}>{pkg.tier_label}</span>
                    <span className="package-option__price">{money(pkg.price)}</span>
                    {pkg.discount_percent > 0 && pkg.price < pkg.original_price ? <s className="muted small" style={{ marginLeft: 8 }}>{money(pkg.original_price)}</s> : null}
                    <ul className="package-option__list check-list">
                      {pkg.benefits.slice(0, 3).map((benefit) => <li key={benefit}><Check size={14} aria-hidden /> <span>{benefit}</span></li>)}
                      {pkg.benefits.length > 3 ? <li className="muted">and {pkg.benefits.length - 3} more</li> : null}
                    </ul>
                  </span>
                </span>
              </label>
            ))}
          </div>
        </Field>

        <div className="grid grid--2">
          <Field label="Phone number" hint="So we can reach you about your place." error={errors.phone}>
            <Input value={phone} onChange={(event) => { setPhone(event.target.value); setErrors((current) => ({ ...current, phone: "" })); }} autoComplete="tel" inputMode="tel" maxLength={30} />
          </Field>
          <Field label="Why do you want to join?" hint="Optional. A sentence or two helps us get to know you.">
            <Textarea value={motivation} onChange={(event) => setMotivation(event.target.value)} rows={3} maxLength={1000} />
          </Field>
        </div>

        <Button type="submit" size="lg" block loading={busy}>Send application<ArrowRight size={18} aria-hidden /></Button>
        <p className="muted small">
          Sending your application does not take money. The bank-transfer details appear on the next page, and your place is confirmed only after the academy receives the payment. <Link to={routes.packages}>How payment works</Link>.
        </p>
      </form>
    </div>
  );
}



function StudentSignup(){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const session=useSession();
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const fields=new FormData(e.currentTarget);
  const email=String(fields.get("email")).trim().toLowerCase(),password=String(fields.get("password")),full_name=String(fields.get("full_name")).trim();
  if(password!==fields.get("confirm"))return setError("Passwords do not match.");
  if(full_name.length<2)return setError("Enter your full name.");
  if(!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password)||new TextEncoder().encode(password).length>72)return setError("Include uppercase and lowercase letters and a number. Use at most 72 bytes.");
  setBusy(true);setError("");
  try{
   const response=await fetch(FUNCTIONS+"/register-student",{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:JSON.stringify({email,password,full_name})});
   if(!response.ok)return setError(response.status===429?"Too many attempts. Try again in 15 minutes.":"Could not create your account. Check your details or sign in if you already have an account or invitation.");
   const login=await supabase.auth.signInWithPassword({email,password});
   if(login.error)return setError("Account created. Please sign in below.");
   await session.refresh();
  }catch{setError("Connection interrupted. Try signing in before you register again.")}
  finally{setBusy(false)}
 }
 return <section className="auth-page auth-page--top"><form className="auth-card stack" onSubmit={submit}>
 <h1>Create student account</h1>
 <p>Next, choose your cohort and package.</p>
 <Field label="Full name"><Input name="full_name" autoComplete="name" required minLength={2} maxLength={100}/></Field>
 <Field label="Email address"><Input name="email" autoComplete="email" type="email" required maxLength={254}/></Field>
 <Field label="Password" hint="Use at least 12 characters, including uppercase and lowercase letters and a number."><Input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72}/></Field>
 <Field label="Repeat password"><Input name="confirm" type="password" autoComplete="new-password" required/></Field>
 {error && <p role="alert">{error}</p>}
 <button className="btn btn--gold btn--lg" disabled={busy}>{busy?"Creating account…":"Create student account"}</button>
 <p>Already have an account or temporary password? <Link to={routes.login}>Sign in</Link></p>
 </form></section>
}
