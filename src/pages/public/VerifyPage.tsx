// Anyone can check a certificate by its number. The answer comes from the database
// through a public function that reveals only what a verifier needs.
import { useEffect,useState, type FormEvent } from "react";
import { Award, BadgeCheck, Search } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { dateLong } from "../../lib/format";
import { ACADEMY_NAME } from "../../lib/config";
import { Link } from "../../lib/router";
import { Button, Field, Input, KeyValues, Notice } from "../../components/ui";
import { PublicLayout } from "./PublicLayout";

interface Verification {
  title?:string; found: boolean;
  certificate_number?: string;
  recipient_name?: string;
  programme_title?: string;
  cohort_name?: string;
  issue_date?: string;
  status?: "issued" | "revoked";
  valid?: boolean;
}

export default function VerifyPage() {
  const [number, setNumber] = useState(()=>new URLSearchParams(location.search).get("number")||"");
  const [searched, setSearched] = useState<string | null>(null);
  const [result, setResult] = useState<Verification | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const cleaned = number.trim().toUpperCase();
    if (cleaned.length < 4 || cleaned.length>80) {
      setError("Enter the certificate number exactly as printed on the certificate.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const original=await supabase.rpc("original_check",{code:cleaned})
      if(original.error)throw original.error
      if(original.data){setResult(original.data);setSearched(cleaned);return}
      const { data, error: failure } = await supabase.rpc("verify_certificate", { p_certificate_number: cleaned });
      if (failure) throw failure;
      setResult(data as unknown as Verification);
      setSearched(cleaned);
    } catch {
      setError("The check could not be completed. Please try again.");
      setResult(null);
    } finally {
      setBusy(false);
    }
  };

  useEffect(()=>{if(number)void submit()},[]);
  return (
    <PublicLayout>
      <section className="hero hero--slim">
        <div className="container">
          <span className="eyebrow">Certificate verification</span>
          <h1>Check a certificate</h1>
          <p className="hero__lead">Every {ACADEMY_NAME} certificate carries a unique number. Enter it below to confirm that the certificate was issued and is still valid.</p>
        </div>
      </section>

      <section className="section">
        <div className="container" style={{ maxWidth: 720 }}>
          <form className="card" onSubmit={submit}>
            <div className="card__body">
              <Field label="Certificate number" hint="For Cohort 1, use the unique online number from your portal." error={error}>
                <div className="cluster" style={{ flexWrap: "nowrap" }}>
                  <Input value={number} onChange={(event) => { setNumber(event.target.value); setError(null); }} placeholder="For example NSA-2026-0001" autoComplete="off" spellCheck={false} className="mono" style={{ textTransform: "uppercase" }} />
                  <Button type="submit" loading={busy} icon={<Search size={16} aria-hidden />}>Check</Button>
                </div>
              </Field>
            </div>
          </form>

          <div className="stack" style={{ marginTop: "var(--space-6)" }}>
            {result ? (
              result.found && result.valid ? (
                <div className="verify-result" role="status">
                  <BadgeCheck size={40} style={{ color: "var(--green)" }} aria-hidden />
                  <h2 style={{ margin: "12px 0 4px" }}>Valid certificate</h2>
                  <p className="muted small" style={{ marginBottom: 16 }}>Certificate number {searched} was issued by {ACADEMY_NAME} and has not been revoked.</p>
                  <KeyValues
                    items={[
                      { label:"Award",value:result.title||"Certificate of completion" },{ label: "Holder", value: result.recipient_name },
                      { label: "Programme", value: result.programme_title },
                      { label: "Cohort", value: result.cohort_name },
                      { label: "Issued", value: result.issue_date?dateLong(result.issue_date):"Not recorded" },
                      { label: "Status", value: "Issued" },
                    ]}
                  />
                </div>
              ) : result.found ? (
                <div className="verify-result verify-result--invalid" role="status">
                  <Award size={40} style={{ color: "var(--red)" }} aria-hidden />
                  <h2 style={{ margin: "12px 0 4px" }}>Certificate revoked</h2>
                  <p className="muted small" style={{ marginBottom: 16 }}>Certificate number {searched} was issued by {ACADEMY_NAME} but has since been revoked{result.recipient_name ? ` (${result.recipient_name})` : ""}. It should not be accepted as current.</p>
                  <p className="small">If you are checking it on someone's behalf, please <Link to="/contact">contact the academy</Link>.</p>
                </div>
              ) : (
                <div className="verify-result verify-result--missing" role="status">
                  <Search size={40} style={{ color: "var(--muted)" }} aria-hidden />
                  <h2 style={{ margin: "12px 0 4px" }}>No certificate found</h2>
                  <p className="muted small">No confirmed record matches {searched}. For archived awards, use the unique online number. Check the number and try again; if it still does not appear, <Link to="/contact">contact the academy</Link>.</p>
                </div>
              )
            ) : (
              <Notice tone="info" title="How verification works">
                The check compares the number with the academy's register of issued certificates. It shows the holder's name, programme, cohort and issue date, and whether the certificate has been revoked. Nothing else is revealed.
              </Notice>
            )}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
