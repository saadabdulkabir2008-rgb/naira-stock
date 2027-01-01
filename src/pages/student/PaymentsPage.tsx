// Payments and enrolment. The bank details are shown only to signed-in applicants, the
// amount comes from the catalogue (never typed by the student), and nothing here can
// mark a payment as received: only finance can, after checking the academy's statement.
import { useState, type FormEvent } from "react";
import { Landmark, Send } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { routes } from "../../lib/config";
import { dateShort, dateTime, money } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, Field, Input, Loading, Notice, Table, type Column, useToast } from "../../components/ui";
import type { Application, Cohort, Enrolment, PackagePricing, Payment, PaymentInstructions } from "../../lib/types";
const PAYMENT_STATUS: Record<string, { label: string; tone: "blue" | "green" | "red" | "neutral" | "gold" }> = {
  pending_verification: { label: "Awaiting confirmation", tone: "blue" },
  verified: { label: "Confirmed", tone: "green" },
  rejected: { label: "Could not be matched", tone: "red" },
  refunded: { label: "Refunded", tone: "neutral" },
};

export default function PaymentsPage() {
  usePageTitle("Payments & enrolment");
  const history = useData(() => loadHistory(), []);
  return (
    <AppShell area="student" title="Payments & enrolment" description="Your application, your payment and your place on the programme, in one place.">
      {history.initialLoading ? <Loading label="Loading your payments…" /> : null}
      {history.error ? <Notice tone="danger" title="Your payments could not be loaded">{history.error}</Notice> : null}
      {history.data ? <PaymentsBody data={history.data} reload={history.reload} /> : null}
    </AppShell>
  );
}

interface History {
  applications: Application[];
  payments: Payment[];
  enrolments: Enrolment[];
  instructions: PaymentInstructions | null;
  cohorts: Cohort[];
  pricing: PackagePricing[];
}

async function loadHistory(): Promise<History> {
  const [applications, payments, enrolments, instructions, cohorts, pricing] = await Promise.all([
    supabase.from("applications").select("id,cohort_id,package_id,status,decision_note,created_at,decided_at").order("created_at", { ascending: false }),
    supabase.from("payments").select("id,application_id,cohort_id,package_id,amount,currency,method,reference,payer_name,evidence_filename,status,amount_received,verification_note,submitted_at,verified_at").order("submitted_at", { ascending: false }),
    supabase.from("enrolments").select("id,cohort_id,package_id,status,status_note,enrolled_at,activated_at,completed_at").order("enrolled_at", { ascending: false }),
    supabase.from("checkout_payment_instructions").select("bank_name,account_name,account_number,note").maybeSingle(),
    supabase.from("public_cohorts").select("id,name,status,start_date"),
    supabase.from("public_package_pricing").select("*"),
  ]);
  const failure = applications.error ?? payments.error ?? enrolments.error ?? instructions.error ?? cohorts.error ?? pricing.error;
  if (failure) throw failure;
  return {
    applications: applications.data as Application[],
    payments: payments.data as Payment[],
    enrolments: enrolments.data as Enrolment[],
    instructions: (instructions.data as PaymentInstructions | null) ?? null,
    cohorts: cohorts.data as Cohort[],
    pricing: pricing.data as PackagePricing[],
  };
}

function PaymentsBody({ data, reload }: { data: History; reload: () => void }) {
 const [copy,setCopy]=useState("Copy number");
  const enrolled = data.enrolments.find((row) => ["active", "suspended", "pending_payment"].includes(row.status)) ?? null;
  const open = data.applications.find((row) => ["submitted", "waitlisted", "admitted"].includes(row.status)) ?? null;
  const live = data.payments.find((row) => (!open || row.application_id===open.id) && ["pending_verification", "verified"].includes(row.status)) ?? null;
  const cohortName = (id: string) => data.cohorts.find((row) => row.id === id)?.name ?? "your cohort";
  const packageName = (id: string) => data.pricing.find((row) => row.id === id)?.name ?? "your package";
  const price = data.pricing.find((row) => row.id === open?.package_id) ?? null;

  return (
    <div className="stack stack--lg">
 <div className="portal-banner"><div><small>{enrolled?.status==="active"?"ENROLLED":live?"PAYMENT REVIEW":open?"AMOUNT DUE":"GET STARTED"}</small><h2>{enrolled?.status==="active"?"Your place is confirmed":enrolled?.status==="suspended"?"Enrolment paused":live?"Transfer submitted":open&&price?money(price.price):"Choose a package"}</h2><p>{open?cohortName(open.cohort_id)+" · "+packageName(open.package_id):"NairaStock Academy"}</p></div><button className="btn btn--secondary btn--sm" onClick={reload}>Refresh status</button></div>
      {(!open||live||enrolled||!price)&&<Card>
        <div className="card__body">
          {enrolled?.status === "active" ? (
            <>
              <Badge tone="green">Enrolled</Badge>
              <h2 style={{ marginTop: 12, fontSize: "var(--text-xl)" }}>Your place on {cohortName(enrolled.cohort_id)} is confirmed</h2>
              <p className="muted small" style={{ marginTop: 4 }}>Package: {packageName(enrolled.package_id)}. {enrolmentText(enrolled)}</p>
              <Link to={routes.app} className="btn btn--primary" style={{ marginTop: 16 }}>Go to my dashboard</Link>
            </>
          ) : enrolled?.status === "pending_payment" ? (
            <>
              <Badge tone="blue">Place held</Badge>
              <h2 style={{ marginTop: 12, fontSize: "var(--text-xl)" }}>We are waiting for your payment</h2>
              <p className="muted small" style={{ marginTop: 4 }}>Your application for {cohortName(enrolled.cohort_id)} was admitted. Make the transfer below to activate your place.</p>
            </>
          ) : enrolled?.status === "suspended" ? (
            <>
              <Badge tone="gold">Enrolment paused</Badge>
              <h2 style={{ marginTop: 12, fontSize: "var(--text-xl)" }}>Your enrolment is suspended</h2>
              <p className="muted small" style={{ marginTop: 4 }}>{enrolled.status_note || "Please raise a support request and we will explain what is needed."}</p>
              <Link to={routes.support} className="btn btn--secondary" style={{ marginTop: 16 }}>Contact support</Link>
            </>
          ) : live?.status === "pending_verification" ? (
            <>
              <Badge tone="blue">Payment being confirmed</Badge>
              <h2 style={{ marginTop: 12, fontSize: "var(--text-xl)" }}>We have your transfer details</h2>
              <p className="muted small" style={{ marginTop: 4 }}>
                Reference <strong className="mono">{live.reference}</strong>, {money(live.amount)}. An admin matches it against the academy's bank statement; you are enrolled as soon as it is confirmed, usually within one working day.
              </p>
            </>
          ) : open ? (
            <>
              <Badge tone="gold">Action needed</Badge>
              <h2 style={{ marginTop: 12, fontSize: "var(--text-xl)" }}>Pay the programme fee to secure your place</h2>
              <p className="muted small" style={{ marginTop: 4 }}>Application for {cohortName(open.cohort_id)}, {packageName(open.package_id)}. {price ? `The amount due is ${money(price.price)}${price.discount_percent > 0 && price.price < price.original_price ? ` (${price.discount_percent}% off ${money(price.original_price)})` : ""}.` : ""}</p>
            </>
          ) : data.applications.length > 0 ? (
            <>
              <Badge tone="neutral">No open application</Badge>
              <h2 style={{ marginTop: 12, fontSize: "var(--text-xl)" }}>You have no application waiting</h2>
              <p className="muted small" style={{ marginTop: 4 }}>Your earlier {data.applications[0].status === "rejected" ? "application was not successful" : "application was withdrawn"}. You are welcome to apply again.</p>
              <Link to={routes.register} className="btn btn--primary" style={{ marginTop: 16 }}>Apply again</Link>
            </>
          ) : (
            <>
              <Badge tone="neutral">Not applied yet</Badge>
              <h2 style={{ marginTop: 12, fontSize: "var(--text-xl)" }}>You have not applied for a cohort</h2>
              <p className="muted small" style={{ marginTop: 4 }}>Apply first; the payment step follows straight after.</p>
              <Link to={routes.register} className="btn btn--primary" style={{ marginTop: 16 }}>Apply now</Link>
            </>
          )}
        </div>
      </Card>}

      {open && !live && (!enrolled||enrolled.status==="pending_payment") && price ? (
        <div className="grid grid--2">
          <Card title="1. Transfer the fee" description="Bank transfer to the academy's account." flush>
            <div className="card__body stack">
              {data.instructions ? (
                <>
                  <button className="btn btn--secondary btn--sm" onClick={async()=>{try{await navigator.clipboard.writeText(data.instructions!.account_number);setCopy("Number copied")}catch{setCopy("Select the number to copy it")}}}>{copy}</button><div className="cluster" style={{ justifyContent: "flex-start", gap: 10 }}><Landmark size={18} className="muted" aria-hidden /><strong>{data.instructions.bank_name}</strong></div>
                  <dl className="key-values">
                    <div className="key-values__row"><dt>Account name</dt><dd>{data.instructions.account_name}</dd></div>
                    <div className="key-values__row"><dt>Account number</dt><dd className="mono" style={{ fontSize: "var(--text-lg)" }}>{data.instructions.account_number}</dd></div>
                    <div className="key-values__row"><dt>Amount</dt><dd><strong>{money(price.price)}</strong> exactly</dd></div>
                  </dl>
                  {data.instructions.note ? <p className="small muted">{data.instructions.note}</p> : null}
                  <Notice tone="info">We will never ask for your ATM PIN, your banking password or a one-time passcode. Only a reference from a transfer you made yourself.</Notice>
                </>
              ) : (
                <Notice tone="warning" title="Bank details are not available yet">The academy is confirming the account to pay into. Please check back shortly; your application is safe meanwhile.</Notice>
              )}
            </div>
          </Card>
          <PaymentForm application={open} amount={price.price} disabled={!data.instructions} onSubmitted={reload} />
        </div>
      ) : null}

      {data.payments.length > 0 ? (
        <Card title="Payment history" flush>
          <Table
            rows={data.payments}
            rowKey={(row) => row.id}
            columns={[
              { key: "reference", label: "Reference", render: (row) => <span className="mono">{row.reference}</span> },
              { key: "payer_name", label: "Paid from", render: (row) => row.payer_name ?? "—" },
              { key: "amount", label: "Amount", align: "right", render: (row) => money(row.amount, row.currency) },
              { key: "status", label: "Status", render: (row) => <Badge tone={PAYMENT_STATUS[row.status]?.tone ?? "neutral"}>{PAYMENT_STATUS[row.status]?.label ?? row.status}</Badge> },
              { key: "submitted_at", label: "Sent", secondary: true, render: (row) => dateTime(row.submitted_at) },
              { key: "verified_at", label: "Confirmed", secondary: true, render: (row) => (row.verified_at ? dateTime(row.verified_at) : "—") },
            ] satisfies Column<Payment>[]}
          />
          {data.payments.some((row) => row.status === "rejected") ? (
            <div style={{ padding: "0 var(--space-6) var(--space-4)" }}>
              {data.payments.filter((row) => row.status === "rejected").map((row) => (
                <Notice key={row.id} tone="warning" title="A payment could not be matched">{row.verification_note || "Finance could not find this transfer on the academy's statement."} If you have since completed the transfer, send the new reference above.</Notice>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}

      {data.applications.length > 0 ? (
        <Card title="Applications" flush>
          <Table
            rows={data.applications}
            rowKey={(row) => row.id}
            columns={[
              { key: "cohort", label: "Cohort", render: (row) => cohortName(row.cohort_id) },
              { key: "package", label: "Package", render: (row) => packageName(row.package_id) },
              { key: "status", label: "Status", render: (row) => title(row.status) },
              { key: "decision_note", label: "Note", secondary: true, render: (row) => row.decision_note ?? "—" },
              { key: "created_at", label: "Applied", secondary: true, render: (row) => dateShort(row.created_at) },
            ] satisfies Column<Application>[]}
          />
        </Card>
      ) : null}
    </div>
  );
}

function enrolmentText(enrolment: Enrolment) {
  if (enrolment.status === "active" && enrolment.activated_at) return `Activated ${dateShort(enrolment.activated_at)}.`;
  return "";
}

const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function PaymentForm({ application, amount, disabled, onSubmitted }: { application: Application; amount: number; disabled: boolean; onSubmitted: () => void }) {
  const toast = useToast();
  const [reference, setReference] = useState("");
  const [payerName, setPayerName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (reference.trim().length < 4) found.reference = "Copy the transfer reference from your bank receipt.";
    if (payerName.trim().length < 2) found.payer_name = "Enter the name on the account you paid from.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    setFailure(null);
    try {
      // The amount, package and promotion are read from the catalogue by the database.
      const { error } = await supabase.rpc("submit_payment", { p_application_id: application.id, p_reference: reference.trim(), p_payer_name: payerName.trim() });
      if (error) throw error;
      setSent(true);
      toast("Thank you. Finance has been told to expect your transfer.");
      onSubmitted();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="2. Submit your transfer" description="After transferring, enter the details from your receipt for admin review." flush>
      <form className="card__body stack" onSubmit={submit} noValidate>
        {sent ? <Notice tone="success">Received. Finance will confirm it here and you will be notified.</Notice> : null}
        {failure ? <Notice tone="danger" title="Not sent">{failure}</Notice> : null}
        <Field label="Transfer reference" hint="On your bank receipt or transfer history." required error={errors.reference}>
          <Input value={reference} onChange={(event) => { setReference(event.target.value); setErrors((current) => ({ ...current, reference: "" })); }} className="mono" maxLength={100} autoComplete="off" />
        </Field>
        <Field label="Account name you paid from" hint="As it appears on your bank account." required error={errors.payer_name}>
          <Input value={payerName} onChange={(event) => { setPayerName(event.target.value); setErrors((current) => ({ ...current, payer_name: "" })); }} maxLength={255} />
        </Field>
        <p className="muted small">Amount to transfer: <strong style={{ color: "var(--navy)" }}>{money(amount)}</strong>. If a different amount arrives, finance will contact you rather than guess.</p>
        <Button type="submit" loading={busy} disabled={disabled} icon={<Send size={16} aria-hidden />}>Send payment details</Button>
      </form>
    </Card>
  );
}
