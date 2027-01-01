// Assignments and practical work. The student submits text; the instructor grades it.
import { useState, type FormEvent } from "react";
import { Paperclip, Send } from "lucide-react";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { dateShort, dateTime, score } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, Field, Loading, Notice, Table, Textarea, type Column, useToast } from "../../components/ui";
import type { Assignment, Submission } from "../../lib/types";
import { NotEnrolled, useStudent } from "./shared";

const STATUS: Record<string, { label: string; tone: "blue" | "green" | "gold" | "neutral" | "red" }> = {
  submitted: { label: "Submitted", tone: "blue" },
  under_review: { label: "Being reviewed", tone: "gold" },
  graded: { label: "Graded", tone: "green" },
  returned: { label: "Returned for changes", tone: "gold" },
};

export default function AssignmentsPage() {
  usePageTitle("Assignments");
  const student = useStudent();
  const s = student.data;
  const page = useData(() => loadAssignments(s!.cohort!.id, s!.features.premium_content), [s?.cohort?.id], { enabled: Boolean(s?.cohort && s.enrolment) });

  return (
    <AppShell area="student" title="Assignments" description="Written work set by your instructor, and your grades.">
      {student.initialLoading || page.initialLoading ? <Loading label="Loading assignments…" /> : null}
      {student.error || page.error ? <Notice tone="danger" title="Assignments could not be loaded">{student.error ?? page.error}</Notice> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {page.data ? (
        page.data.length === 0 ? (
          <div className="card"><div className="card__body"><p className="muted">Nothing has been set yet. Your instructor's assignments appear here.</p></div></div>
        ) : (
          <div className="stack stack--lg">
            {page.data.map((item) => <AssignmentCard key={item.assignment.id} assignment={item.assignment} submissions={item.submissions} onSubmitted={() => page.reload()} />)}
          </div>
        )
      ) : null}
    </AppShell>
  );
}

interface AssignmentItem { assignment: Assignment; submissions: Submission[] }

async function loadAssignments(cohortId: string, premium: boolean): Promise<AssignmentItem[]> {
  const [assignments, submissions] = await Promise.all([
    supabase.from("assignments").select("id,cohort_id,lesson_id,title,instructions,kind,due_at,max_score,is_premium_only,is_published").eq("cohort_id", cohortId).eq("is_published", true).order("due_at", { ascending: true, nullsFirst: false }),
    supabase.from("submissions").select("id,assignment_id,student_id,body,status,score,feedback,attempt,submitted_at,graded_at"),
  ]);
  const failure = assignments.error ?? submissions.error;
  if (failure) throw failure;
  const mine = (submissions.data as Submission[]).sort((a, b) => b.attempt - a.attempt);
  return (assignments.data as Assignment[])
    .filter((assignment) => !assignment.is_premium_only || premium)
    .map((assignment) => ({ assignment, submissions: mine.filter((row) => row.assignment_id === assignment.id) }));
}

function AssignmentCard({ assignment, submissions, onSubmitted }: { assignment: Assignment; submissions: Submission[]; onSubmitted: () => void }) {
  const toast = useToast();
  const latest = submissions[0] ?? null;
  const graded = latest?.status === "graded";
  const closed = assignment.due_at ? new Date(assignment.due_at).getTime() < Date.now() : false;
  const canSubmit = !graded && !closed;
  const [draft, setDraft] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (body.length < 5) return setFailure("Write your answer in the box first.");
    setBusy(true);
    setFailure(null);
    try {
      // New attempt, or another try after the work was returned.
      const { error } = await supabase.from("submissions").insert({ assignment_id: assignment.id, body, attempt: (latest?.attempt ?? 0) + 1 });
      if (error) throw error;
      toast("Your work has been sent to your instructor.");
      setDraft("");
      onSubmitted();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title={assignment.title}
      description={`${assignment.kind === "practical" ? "Practical work" : "Assignment"}${assignment.due_at ? ` · due ${dateShort(assignment.due_at)}` : ""} · up to ${score(assignment.max_score)}`}
      actions={
        assignment.is_premium_only ? <Badge tone="gold">Premium</Badge> :
        latest ? <Badge tone={STATUS[latest.status]?.tone ?? "neutral"}>{STATUS[latest.status]?.label ?? latest.status}</Badge> :
        closed ? <Badge tone="neutral">Closed</Badge> : <Badge tone="blue">To do</Badge>
      }
    >
      <div className="stack">
        {assignment.instructions ? <p className="small" style={{ whiteSpace: "pre-line", color: "#33415e" }}>{assignment.instructions}</p> : null}
        {graded && latest ? (
          <div className="stack">
            <div className="cluster">
              <Badge tone="green">Scored {score(latest.score)} / {score(assignment.max_score)}</Badge>
              {latest.graded_at ? <span className="muted small">graded {dateTime(latest.graded_at)}</span> : null}
            </div>
            {latest.feedback ? <div className="notice notice--info"><div className="notice__text"><strong className="notice__title">Feedback</strong><div>{latest.feedback}</div></div></div> : null}
          </div>
        ) : null}
        {latest && !graded ? (
          <p className="muted small">Your {latest.attempt === 1 ? "" : `attempt ${latest.attempt}, `}sent {dateTime(latest.submitted_at)}, is with your instructor{latest.feedback ? `: ${latest.feedback}` : " and has not been graded yet"}.</p>
        ) : null}
        {canSubmit ? (
          <form className="stack" onSubmit={submit} noValidate>
            {failure ? <Notice tone="danger">{failure}</Notice> : null}
            <Field label={latest ? `New attempt (attempt ${latest.attempt + 1})` : "Your answer"} hint="Write or paste your work. Charts and files belong in your workspaces; link them by name here.">
              <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={5} maxLength={20000} placeholder={latest?.status === "returned" ? "Address the feedback and send it again…" : "Write your answer…"} />
            </Field>
            <div className="cluster cluster--between">
              <span className="muted small"><Paperclip size={14} aria-hidden /> {latest ? `This will be attempt ${latest.attempt + 1}` : "You can send one attempt; further attempts open if work is returned."}</span>
              <Button type="submit" loading={busy} icon={<Send size={16} aria-hidden />}>{latest ? "Send new attempt" : "Send to instructor"}</Button>
            </div>
          </form>
        ) : null}
        {closed && !graded ? <Notice tone="warning" title="The deadline has passed">This assignment is closed. If something went wrong, raise a support request and your instructor will look at it.</Notice> : null}
      </div>
    </Card>
  );
}
