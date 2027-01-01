// The programme as one continuous path: courses, modules and lessons in teaching order,
// with the student's own completion marks.
import { Check, Star } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { supabase } from "../../lib/supabase";
import { routes } from "../../lib/config";
import { duration } from "../../lib/format";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, EmptyState, Loading, Notice, Progress } from "../../components/ui";
import type { LessonProgress, OutlineRow } from "../../lib/types";
import { NotEnrolled, useStudent } from "./shared";

const KIND: Record<string, string> = { video: "Video", reading: "Reading", exercise: "Exercise", live: "Live" };
const count = (n: number, noun: string) => `${n} ${n === 1 ? noun : `${noun}s`}`;

export default function CurriculumPage() {
  const student = useStudent();
  const s = student.data;
  const page = useData(() => Promise.all([supabase.from("curriculum_outline").select("*").eq("programme_id", s!.cohort!.programme_id), supabase.from("lesson_progress").select("lesson_id,is_completed")]), [s?.cohort?.id], { enabled: Boolean(s?.cohort) });

  if (student.initialLoading || page.initialLoading) {
    return <AppShell area="student" title="Curriculum"><Loading label="Loading your curriculum…" /></AppShell>;
  }
  const rows = (page.data?.[0].data ?? []) as OutlineRow[];
  const done = new Set(((page.data?.[1].data ?? []) as LessonProgress[]).filter((row) => row.is_completed).map((row) => row.lesson_id));
  const visible = rows.filter((row) => !row.is_premium_only || s?.features.premium_content);
  const courses = group(visible);

  return (
    <AppShell area="student" title="Curriculum" description="Work through the programme in order. Your progress is saved as you go.">
      {student.error || page.error ? <Notice tone="danger" title="Your curriculum could not be loaded">{student.error ?? page.error}</Notice> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {page.data && courses.length === 0 ? <EmptyState title="No lessons are published yet" description="Your instructor is preparing the programme. Lessons appear here as they are published." /> : null}
      {courses.length > 0 ? (
        <div className="stack stack--lg">
          <div className="card card--pad-sm" style={{ display: "flex", alignItems: "center", gap: "var(--space-6)", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 320px", minWidth: 0 }}>
              <div className="cluster cluster--between" style={{ marginBottom: 8 }}>
                <strong>Overall progress</strong>
                <span className="small muted">{count(visible.filter((row) => done.has(row.lesson_id)).length, "lesson")} of {visible.length}</span>
              </div>
              <Progress value={visible.filter((row) => done.has(row.lesson_id)).length} max={visible.length} label="Lessons completed" />
            </div>
            <Link to={routes.lesson(visible.find((row) => !done.has(row.lesson_id))?.lesson_id ?? visible[0].lesson_id)} className="btn btn--primary" style={{ flex: "0 0 auto" }}>Continue where you left off</Link>
          </div>
          {courses.map((course, index) => {
            const finished = course.lessons.filter((row) => done.has(row.lesson_id)).length;
            return (
              <details key={course.id} className="block" open={index === 0 || (finished > 0 && finished < course.lessons.length)}>
                <summary>
                  <span className="block__number">{String(index + 1).padStart(2, "0")}</span>
                  <span className="block__title">{course.title}</span>
                  <span className="block__meta">{finished}/{course.lessons.length} done{minutes(course.lessons) ? ` · ${duration(minutes(course.lessons))}` : ""}</span>
                </summary>
                <div className="block__body">
                  {course.summary ? <p className="block__intro">{course.summary}</p> : null}
                  {course.modules.map((module) => (
                    <div key={module.id} className="syllabus-module">
                      <h4>{module.title}</h4>
                      {module.lessons.map((lesson) => {
                        const complete = done.has(lesson.lesson_id);
                        return (
                          <div key={lesson.lesson_id} className="lesson-row">
                            <span className="toc-check" style={{ color: complete ? "var(--green)" : "var(--color-border-strong)" }}>{complete ? <Check size={16} aria-label="Completed" /> : <span aria-hidden style={{ display: "inline-block", width: 16, textAlign: "center" }}>·</span>}</span>
                            <span className="lesson-row__kind">{KIND[lesson.lesson_kind] ?? lesson.lesson_kind}</span>
                            <Link to={routes.lesson(lesson.lesson_id)} className="lesson-row__title" style={{ textDecoration: "none" }}>{lesson.lesson_title}</Link>
                            {lesson.is_premium_only ? <Badge tone="gold"><Star size={11} aria-hidden /> Premium</Badge> : null}
                            {lesson.duration_minutes ? <span className="muted small nowrap">{duration(lesson.duration_minutes)}</span> : null}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
      ) : null}
    </AppShell>
  );
}

interface ModuleGroup { id: string; title: string; lessons: OutlineRow[] }
interface CourseGroup { id: string; title: string; summary: string | null; modules: ModuleGroup[]; lessons: OutlineRow[] }

/** Rows arrive in teaching order; this only arranges them into course → module. */
export function group(rows: OutlineRow[]): CourseGroup[] {
  const courses: CourseGroup[] = [];
  for (const row of rows) {
    let course = courses.find((item) => item.id === row.course_id);
    if (!course) {
      course = { id: row.course_id, title: row.course_title, summary: row.course_summary, modules: [], lessons: [] };
      courses.push(course);
    }
    let module = course.modules.find((item) => item.id === row.module_id);
    if (!module) {
      module = { id: row.module_id, title: row.module_title, lessons: [] };
      course.modules.push(module);
    }
    module.lessons.push(row);
    course.lessons.push(row);
  }
  return courses;
}

const minutes = (lessons: OutlineRow[]) => lessons.reduce((total, lesson) => total + (lesson.duration_minutes ?? 0), 0);
