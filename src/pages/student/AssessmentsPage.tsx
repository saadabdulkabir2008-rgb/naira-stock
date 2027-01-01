// Quizzes. The questions and the answer key travel separately: the browser only ever
// receives the questions, and the database marks the attempt against the key it keeps.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Timer, XCircle } from "lucide-react";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { dateTime, percent, score } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, EmptyState, Loading, Notice, useToast } from "../../components/ui";
import type { Assessment, AssessmentAttempt, AssessmentQuestion } from "../../lib/types";
import { NotEnrolled, useStudent } from "./shared";

interface QuestionRow extends AssessmentQuestion { assessment_id: string; options: string[] }

export default function AssessmentsPage() {
  usePageTitle("Quizzes");
  const student = useStudent();
  const s = student.data;
  const page = useData(() => loadAssessments(s!.cohort!.id, s!.features.premium_content), [s?.cohort?.id], { enabled: Boolean(s?.cohort && s.enrolment) });

  return (
    <AppShell area="student" title="Quizzes" description="Short checks on what you have learned. Your score is worked out on the server.">
      {student.initialLoading || page.initialLoading ? <Loading label="Loading quizzes…" /> : null}
      {student.error || page.error ? <Notice tone="danger" title="Quizzes could not be loaded">{student.error ?? page.error}</Notice> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {page.data && page.data.length === 0 ? <EmptyState title="No quizzes yet" description="They appear here as your instructor publishes them." /> : null}
      <div className="stack stack--lg">
        {(page.data ?? []).map((item) => <QuizCard key={item.assessment.id} item={item} reload={page.reload} />)}
      </div>
    </AppShell>
  );
}

interface QuizItem { assessment: Assessment; questions: QuestionRow[]; attempt: AssessmentAttempt | null }

async function loadAssessments(cohortId: string, premium: boolean): Promise<QuizItem[]> {
  const [assessments, attempts] = await Promise.all([
    supabase.from("assessments").select("id,cohort_id,title,instructions,pass_mark,duration_minutes,is_premium_only,is_published").eq("cohort_id", cohortId).eq("is_published", true).order("title"),
    supabase.from("assessment_attempts").select("id,assessment_id,answers,score,passed,started_at,submitted_at"),
  ]);
  const failure = assessments.error ?? attempts.error;
  if (failure) throw failure;
  const mine = attempts.data as AssessmentAttempt[];
  const quizzes = (assessments.data as Assessment[]).filter((assessment) => !assessment.is_premium_only || premium);
  if (quizzes.length === 0) return [];
  const questions = await supabase.from("assessment_questions").select("id,assessment_id,prompt,options,points,order_index").in("assessment_id", quizzes.map((quiz) => quiz.id)).order("order_index");
  if (questions.error) throw questions.error;
  return quizzes.map((assessment) => ({
    assessment,
    questions: (questions.data as QuestionRow[]).filter((question) => question.assessment_id === assessment.id),
    attempt: mine.find((row) => row.assessment_id === assessment.id) ?? null,
  }));
}

function QuizCard({ item, reload }: { item: QuizItem; reload: () => void }) {
  const toast = useToast();
  const { assessment, questions, attempt } = item;
  const done = attempt?.submitted_at !== null && attempt?.submitted_at !== undefined;
  const inProgress = attempt && !done;
  const [answerState, setAnswerState] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const startedRef = useRef(false);

  // Resuming an attempt that was started earlier restores the answers saved so far.
  useEffect(() => {
    if (inProgress && attempt && Object.keys(attempt.answers ?? {}).length > 0) setAnswerState(attempt.answers as Record<string, number>);
  }, [attempt?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const { error } = await supabase.rpc("start_assessment", { p_assessment_id: assessment.id });
      if (error) throw error;
      startedRef.current = true;
      reload();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const unanswered = questions.filter((question) => answerState[question.id] === undefined);
    if (unanswered.length > 0 && !window.confirm(`${unanswered.length} question${unanswered.length === 1 ? "" : "s"} still unanswered. Submit anyway?`)) return;
    setBusy(true);
    setFailure(null);
    try {
      const { data, error } = await supabase.rpc("complete_assessment_attempt", { p_attempt_id: attempt!.id, p_answers: answerState });
      if (error) throw error;
      toast(`Submitted. Your score: ${percent(Number((data as AssessmentAttempt).score ?? 0))}.`);
      reload();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  const answeredCount = questions.filter((question) => answerState[question.id] !== undefined).length;

  return (
    <Card
      title={assessment.title}
      description={assessment.instructions || undefined}
      actions={
        done ? (attempt!.passed ? <Badge tone="green">Passed</Badge> : <Badge tone="gold">Not passed</Badge>) :
        inProgress ? <Badge tone="blue">In progress</Badge> : <Badge tone="neutral">Not started</Badge>
      }
    >
      <div className="stack">
        {failure ? <Notice tone="danger">{failure}</Notice> : null}
        {done && attempt ? (
          <div className="cluster" style={{ justifyContent: "flex-start", gap: 12 }}>
            {attempt.passed ? <CheckCircle2 size={22} style={{ color: "var(--green)" }} aria-hidden /> : <XCircle size={22} style={{ color: "var(--color-warning)" }} aria-hidden />}
            <span>
              Scored <strong>{score(attempt.score)}%</strong> — pass mark {percent(assessment.pass_mark)} · submitted {dateTime(attempt.submitted_at)}
            </span>
          </div>
        ) : null}

        {!attempt ? (
          <div className="stack">
            <p className="muted small">{questions.length} question{questions.length === 1 ? "" : "s"}{assessment.duration_minutes ? ` · ${assessment.duration_minutes} minutes` : " · untimed"} · pass mark {percent(assessment.pass_mark)}. One attempt; it is marked the moment you submit.</p>
            <div><Button onClick={start} loading={busy}>Start the quiz</Button></div>
          </div>
        ) : null}

        {inProgress ? (
          <form className="stack" onSubmit={submit} noValidate>
            {assessment.duration_minutes ? (
              <p className="muted small"><Timer size={14} aria-hidden /> Started {dateTime(attempt!.started_at)}. You can leave and come back before submitting{assessment.duration_minutes ? `; the server holds your attempt for ${assessment.duration_minutes} minutes` : ""}.</p>
            ) : null}
            {questions.map((question, index) => (
              <fieldset key={question.id} style={{ border: "1px solid var(--border)", borderRadius: "var(--radius-md)", padding: "var(--space-4)", margin: 0 }}>
                <legend style={{ fontWeight: 600, fontSize: "var(--text-sm)", padding: "0 6px" }}>{index + 1}. {question.prompt}</legend>
                <div className="stack stack--sm" role="radiogroup" aria-label={`Question ${index + 1}`}>
                  {(question.options ?? []).map((option, optionIndex) => (
                    <label key={optionIndex} className="quiz-option">
                      <input type="radio" name={`q-${question.id}`} checked={answerState[question.id] === optionIndex} onChange={() => setAnswerState((current) => ({ ...current, [question.id]: optionIndex }))} />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <div className="cluster cluster--between">
              <span className="muted small">{answeredCount} of {questions.length} answered</span>
              <Button type="submit" loading={busy}>Submit answers</Button>
            </div>
          </form>
        ) : null}

        {done && !attempt!.passed ? <Notice tone="info">You can retake this quiz when your instructor reopens it. Ask about the topics you missed.</Notice> : null}
      </div>
    </Card>
  );
}
