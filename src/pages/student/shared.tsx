// What every student page starts from: the signed-in student's enrolment, their cohort
// and the features their package includes. All of it comes from the database under the
// student's own access, so nothing here can be claimed by editing the browser.
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { supabase } from "../../lib/supabase";
import { routes } from "../../lib/config";
import type { Cohort, Enrolment } from "../../lib/types";
import { Button, Notice } from "../../components/ui";

export interface StudentState {
  enrolment: Enrolment | null;
  cohort: Cohort | null;
  /** Each feature of the package access rules, answered by the database. */
  features: Record<Feature, boolean>;
}

export type Feature = "premium_content" | "mentorship" | "trading_sessions" | "guidance" | "premium_support";
const FEATURES: Feature[] = ["premium_content", "mentorship", "trading_sessions", "guidance", "premium_support"];

export async function loadStudent(): Promise<StudentState> {
  const [enrolments, cohorts, ...flags] = await Promise.all([
    supabase.from("enrolments").select("id,student_id,cohort_id,package_id,status,status_note,enrolled_at,activated_at,completed_at").in("status", ["active", "completed"]).order("enrolled_at", { ascending: false }),
    supabase.from("cohorts").select("id,programme_id,name,status,start_date,end_date,timezone,capacity"),
    ...FEATURES.map((feature) => supabase.rpc("has_package_feature", { p_feature: feature })),
  ]);
  const failure = enrolments.error ?? cohorts.error ?? flags.find((flag) => flag.error)?.error;
  if (failure) throw failure;
  const rows = enrolments.data as Enrolment[];
  const enrolment = rows.find((row) => row.status === "active") ?? rows[0] ?? null;
  const cohort = (cohorts.data as Cohort[]).find((row) => row.id === enrolment?.cohort_id) ?? null;
  const features = Object.fromEntries(FEATURES.map((feature, index) => [feature, flags[index].data === true])) as Record<Feature, boolean>;
  return { enrolment, cohort, features };
}

export const useStudent = () => useData(() => loadStudent(), []);

/** Shown when a page needs an enrolment the student does not have yet. */
export function NotEnrolled({ student, feature }: { student: StudentState | null; feature?: Feature }) {
  const featureText: Record<Feature, string> = {
    premium_content: "This lesson is part of the Premium package.",
    mentorship: "One-to-one mentorship is part of the Premium package.",
    trading_sessions: "The live trading room is part of the Premium package.",
    guidance: "Personal guidance from your instructor is part of the Premium package.",
    premium_support: "Priority support is part of the Premium package.",
  };
  if (feature && student) {
    return (
      <Notice tone="info" title="Part of the Premium package">
        {featureText[feature]}
        {student.enrolment ? " Contact the academy if you would like to move to Premium; the difference is settled by bank transfer and confirmed by finance." : null}
      </Notice>
    );
  }
  return (
    <div className="card"><div className="card__body stack">
      <h2 className="card__title" style={{ fontSize: "var(--text-xl)" }}>Your place is not confirmed yet</h2>
      <p className="muted small">Lessons, live classes and assignments open once the academy has received your payment. Check the status of your application and payment, or send the transfer reference, on the payments page.</p>
      <div className="cluster"><Link to={routes.payments} className="btn btn--primary">Go to payments</Link></div>
    </div></div>
  );
}

export const ErrorMessage = ({ error }: { error: string | null }) => (error ? <Notice tone="danger" title="Something did not load">{error}</Notice> : null);

export function ReloadButton({ onClick }: { onClick: () => void }) {
  return <Button variant="secondary" size="sm" onClick={onClick}>Try again</Button>;
}
