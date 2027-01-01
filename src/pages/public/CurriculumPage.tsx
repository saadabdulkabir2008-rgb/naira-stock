// The lesson-by-lesson curriculum, read from what has been published.
import { GraduationCap, Star } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { loadOutline, loadPublicSite } from "../../lib/public";
import { routes } from "../../lib/config";
import { duration } from "../../lib/format";
import type { OutlineRow } from "../../lib/types";
import { Badge, EmptyState } from "../../components/ui";
import { PublicLayout, PublicState } from "./PublicLayout";

interface ModuleGroup { id: string; title: string; summary: string | null; order: number; lessons: OutlineRow[] }
interface CourseGroup { id: string; title: string; summary: string | null; order: number; modules: ModuleGroup[]; lessons: OutlineRow[] }
interface ProgrammeGroup { id: string; title: string; courses: CourseGroup[] }

const KIND: Record<OutlineRow["lesson_kind"], string> = { video: "Video", reading: "Reading", exercise: "Exercise", live: "Live" };

/** Rows arrive in teaching order; this only arranges them into programme → course → module. */
function group(rows: OutlineRow[]): ProgrammeGroup[] {
  const programmes = new Map<string, ProgrammeGroup>();
  for (const row of rows) {
    let programme = programmes.get(row.programme_id);
    if (!programme) {
      programme = { id: row.programme_id, title: row.programme_title, courses: [] };
      programmes.set(row.programme_id, programme);
    }
    let course = programme.courses.find((item) => item.id === row.course_id);
    if (!course) {
      course = { id: row.course_id, title: row.course_title, summary: row.course_summary, order: row.course_order, modules: [], lessons: [] };
      programme.courses.push(course);
    }
    let module = course.modules.find((item) => item.id === row.module_id);
    if (!module) {
      module = { id: row.module_id, title: row.module_title, summary: row.module_summary, order: row.module_order, lessons: [] };
      course.modules.push(module);
    }
    module.lessons.push(row);
    course.lessons.push(row);
  }
  for (const programme of programmes.values()) programme.courses.sort((a, b) => a.order - b.order);
  return [...programmes.values()];
}

const minutes = (lessons: OutlineRow[]) => lessons.reduce((total, lesson) => total + (lesson.duration_minutes ?? 0), 0);
const count = (n: number, noun: string) => `${n} ${n === 1 ? noun : `${noun}s`}`;

function ModuleList({ module }: { module: ModuleGroup }) {
  return (
    <div className="syllabus-module">
      <h4>{module.title}</h4>
      {module.summary ? <p>{module.summary}</p> : null}
      {module.lessons.map((lesson) => (
        <div key={lesson.lesson_id} className="lesson-row">
          <span className="lesson-row__kind">{KIND[lesson.lesson_kind] ?? lesson.lesson_kind}</span>
          <span className="lesson-row__title">{lesson.lesson_title}</span>
          {lesson.is_premium_only ? <Badge tone="gold"><Star size={11} aria-hidden /> Premium</Badge> : null}
          {lesson.duration_minutes ? <span className="muted small nowrap">{duration(lesson.duration_minutes)}</span> : null}
        </div>
      ))}
    </div>
  );
}

function CourseBlock({ course, index }: { course: CourseGroup; index: number }) {
  const meta = [count(course.modules.length, "module"), count(course.lessons.length, "lesson")];
  if (minutes(course.lessons)) meta.push(duration(minutes(course.lessons)));
  return (
    <details className="block" open={index === 0}>
      <summary>
        <span className="block__number">{String(index + 1).padStart(2, "0")}</span>
        <span className="block__title">{course.title}</span>
        <span className="block__meta">{meta.join(" · ")}</span>
      </summary>
      <div className="block__body">
        {course.summary ? <p className="block__intro">{course.summary}</p> : null}
        {course.modules.map((module) => <ModuleList key={module.id} module={module} />)}
      </div>
    </details>
  );
}

export default function CurriculumPage() {
  const outline = useData(() => loadOutline(), []);
  const site = useData(() => loadPublicSite(), []);
  const programmes = outline.data ? group(outline.data) : [];
  const themes = site.data?.themes ?? [];
  const error = outline.error ?? site.error;
  const totalLessons = outline.data?.length ?? 0;
  const totalCourses = programmes.reduce((sum, programme) => sum + programme.courses.length, 0);

  return (
    <PublicLayout>
      <PublicState loading={outline.initialLoading || site.initialLoading} error={error} onRetry={() => { outline.reload(); site.reload(); }} />
      <section className="hero hero--slim">
        <div className="container">
          <span className="eyebrow">Curriculum</span>
          <h1>What you will learn, week by week</h1>
          <p className="hero__lead">
            {totalLessons > 0
              ? `${totalLessons} lessons in ${totalCourses} learning blocks, from how a market works to a portfolio of your own.`
              : "From how a market works to a portfolio of your own, across the Nigerian and US stock markets."}
          </p>
          <Link to={routes.register} className="btn btn--gold btn--lg">Apply now</Link>
        </div>
      </section>

      {error ? null : (
        <>
          <section className="section section--tight">
            <div className="container">
              <header className="section__head">
                <span className="eyebrow">Overview</span>
                <h2 className="section__title">The learning blocks</h2>
              </header>
              {themes.length > 0 ? (
                <div className="feature-grid feature-grid--three">
                  {themes.map((theme, index) => (
                    <article key={theme.id} className="feature feature--gold">
                      <span className="feature__icon"><GraduationCap size={22} aria-hidden /></span>
                      <h3><span className="muted" style={{ fontFamily: "var(--font-display)" }}>0{index + 1}</span> {theme.title}</h3>
                      <p>{theme.summary || theme.body}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="muted">An overview of the learning blocks will be published here.</p>
              )}
            </div>
          </section>

          <section className="section">
            <div className="container">
              <header className="section__head section__head--row">
                <div>
                  <span className="eyebrow">Lesson by lesson</span>
                  <h2 className="section__title">The full syllabus</h2>
                </div>
                <p className="small muted nowrap" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Badge tone="gold"><Star size={11} aria-hidden /> Premium</Badge> available on the Premium package only
                </p>
              </header>

              {programmes.length === 0 ? (
                <div className="card"><div className="card__body">
                  <EmptyState
                    icon={<GraduationCap size={24} />}
                    title="The detailed syllabus is being finalised"
                    description="The lesson-by-lesson timetable for the next cohort is not published yet. Write to us and we will send it to you when it is ready."
                    action={<Link to={routes.contact} className="btn btn--secondary">Request the syllabus</Link>}
                  />
                </div></div>
              ) : (
                <div className="stack stack--lg">
                  {programmes.map((programme) => (
                    <div key={programme.id} className="stack">
                      {programmes.length > 1 ? <h2 style={{ fontSize: "var(--text-2xl)" }}>{programme.title}</h2> : null}
                      {programme.courses.map((course, index) => <CourseBlock key={course.id} course={course} index={index} />)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </PublicLayout>
  );
}
