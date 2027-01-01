// The student's home: where they are on the programme, what happens next, and what
// the academy has told them. Every number is computed from this student's own records.
import { ArrowRight, CalendarDays, Megaphone, Play, BellRing } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { supabase } from "../../lib/supabase";
import { routes } from "../../lib/config";
import { dateShort, dateTime, duration, percent, relative, shortName, time } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { useSession } from "../../lib/session";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Card, Grid, Loading, Notice, Stat } from "../../components/ui";
import type { ClassSession, Cohort, Enrolment, GuidanceItem, LessonProgress, OutlineRow } from "../../lib/types";
import { NotEnrolled, useStudent, type StudentState } from "./shared";

interface Announcement { id: string; title: string; body: string; published_at: string; audience: string; cohort_id: string | null }

export default function DashboardPage() {
  const session = useSession();
  const student = useStudent();
  const s = student.data;
  const dashboard = useData(
    () => (s?.enrolment && s.cohort ? loadDashboard(s.enrolment, s.cohort, s.features) : Promise.resolve(null)),
    [s?.enrolment?.id],
    { enabled: Boolean(s?.enrolment && s?.cohort) },
  );
  const progress=useData(async()=>{
 const [apps,pay]=await Promise.all([supabase.from("applications").select("id,status").order("created_at",{ascending:false}).limit(1),supabase.from("payments").select("application_id,status").order("submitted_at",{ascending:false}).limit(1)]);
 if(apps.error||pay.error)throw apps.error||pay.error;
 const a=apps.data?.[0],p=pay.data?.[0];
 if(!a||["withdrawn","rejected"].includes(a.status))return ["Choose your package","Apply for the next cohort to start your training.",routes.register,"Apply now"];
 if(p?.application_id===a.id&&p.status==="pending_verification")return ["Payment under review","An admin will check your transfer. You can track the decision here.",routes.payments,"Check status"];
 if(p?.application_id===a.id&&p.status==="verified")return ["Payment received","Check your current enrolment status.",routes.payments,"View enrolment"];
 return ["Complete your enrolment","Check the fee, make the transfer and submit your reference.",routes.payments,"Open payments"];
 },[]);
 const nextStep=s?.enrolment?["Your classroom","Check the schedule for your next live session.",routes.classes,"Live classes"]:progress.data;
 usePageTitle("Dashboard");

  return (
    <AppShell area="student" title={`Welcome, ${shortName(session.profile?.full_name)}`} description={s?.cohort ? `${s.cohort.name} · ${s.cohort.status === "in_progress" ? "under way" : s.cohort.status}` : undefined}>
      {student.initialLoading || (s && dashboard.initialLoading) ? <Loading label="Loading your dashboard…" /> : null}
      {student.error ? <Notice tone="danger" title="Your enrolment could not be loaded">{student.error}</Notice> : null}
      {s?.enrolment ? <div className="stack" style={{marginBottom:22}}><div className="portal-banner"><div><small>VERIFIED STUDENT ID</small><h2>{session.profile?.student_identifier ?? "Pending verification"}</h2><p>{session.profile?.student_identifier ? "Your official NairaStock Academy identity number." : "Your NSA ID appears here as soon as an administrator verifies your enrolment."}</p></div><Link className="btn btn--gold btn--md" to="/app/studio">Create Cohort 2 selection card →</Link></div><div className="portal-links"><Link to="/app/studio">Selection banner / DP →</Link><Link to={routes.certificates}>Automatic certificates →</Link></div></div> : null}
      {s&&nextStep&&<div className="stack" style={{marginBottom:22}}><div className="portal-banner"><div><small>STUDENT PORTAL</small><h2>{nextStep[0]}</h2><p>{nextStep[1]}</p></div><Link className="btn btn--gold btn--md" to={nextStep[2]}>{nextStep[3]} →</Link></div><div className="portal-links"><Link to={routes.certificates}>My certificates →</Link><Link to="/app/studio">Branding Studio →</Link>{s.enrolment&&<Link to={routes.curriculumApp}>Course materials →</Link>}<Link to={routes.payments}>Payments & enrolment →</Link><Link to={routes.support}>Ask for help →</Link><Link to={routes.profile}>My profile →</Link></div></div>}
 {progress.error&&!s?.enrolment&&s?<NotEnrolled student={s}/>:null}
      {dashboard.error ? <Notice tone="danger" title="Some of your dashboard did not load">{dashboard.error}</Notice> : null}
      {dashboard.data ? <DashboardBody data={dashboard.data} /> : null}
    </AppShell>
  );
}

async function loadDashboard(enrolment: Enrolment, cohort: Cohort, features: StudentState["features"]) {
  const [outline, progress, sessions, announcements, guidance, attendance, ended] = await Promise.all([
    supabase.from("curriculum_outline").select("*").eq("programme_id", cohort.programme_id),
    supabase.from("lesson_progress").select("lesson_id,is_completed").eq("is_completed", true),
    supabase.from("class_sessions").select("id,title,room_kind,starts_at,duration_minutes,status").eq("cohort_id", cohort.id).in("status", ["scheduled", "live"]).gte("starts_at", new Date(Date.now() - 3_600_000).toISOString()).order("starts_at").limit(5),
    supabase.from("announcements").select("id,title,body,published_at,audience,cohort_id").order("published_at", { ascending: false }).limit(8),
    supabase.from("guidance_items").select("id,kind,title,body,status,due_at,created_at").eq("status", "open").order("created_at", { ascending: false }).limit(5),
    supabase.rpc("attendance_percent", { p_student_id: enrolment.student_id, p_cohort_id: cohort.id }),
    supabase.from("class_sessions").select("id").eq("cohort_id", cohort.id).eq("status", "ended").limit(1),
  ]);
  const failure = outline.error ?? progress.error ?? sessions.error ?? attendance.error;
  if (failure) throw failure;
  const rows = (outline.data as OutlineRow[]).filter((row) => !row.is_premium_only || features.premium_content);
  const done = new Set((progress.data as LessonProgress[]).map((row) => row.lesson_id));
  const next = rows.find((row) => !done.has(row.lesson_id)) ?? null;
  return {
    lessonsDone: rows.filter((row) => done.has(row.lesson_id)).length,
    lessonsTotal: rows.length,
    next,
    sessions: (sessions.data as ClassSession[]).filter((row) => row.room_kind === "class" || features.trading_sessions),
    announcements: (announcements.data as Announcement[]).filter((row) => row.audience === "all" || row.cohort_id === cohort.id).slice(0, 3),
    guidance: (guidance.data ?? []) as GuidanceItem[],
    // Until a session has ended there is nothing to attend, so no percentage is shown.
    attendance: (ended.data ?? []).length > 0 && typeof attendance.data === "number" ? Number(attendance.data) : null,
  };
}

type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;

function DashboardBody({ data }: { data: Dashboard }) {
  const first = data.sessions[0];
  return (
    <div className="stack stack--lg">
      <Grid columns={4}>
        <Stat label="Lessons completed" value={`${data.lessonsDone}/${data.lessonsTotal}`} hint={data.lessonsTotal ? percent((data.lessonsDone / data.lessonsTotal) * 100) : "Curriculum being prepared"} />
        <Stat label="Live attendance" value={data.attendance === null ? "—" : percent(data.attendance)} hint="Share of session time attended" />
        <Stat label="Next live session" value={first ? time(first.starts_at) : "—"} hint={first ? dateShort(first.starts_at) : "None scheduled yet"} />
        <Stat label="Open guidance" value={data.guidance.length} hint="From your instructor" />
      </Grid>

      <Grid columns={2}>
        <Card title="Continue learning" flush>
          <div className="card__body">
            {data.next ? (
              <div className="stack">
                <p className="muted small">Next up in {data.next.course_title}</p>
                <h3>{data.next.lesson_title}</h3>
                <Link to={routes.lesson(data.next.lesson_id)} className="btn btn--primary"><Play size={16} aria-hidden /> Open lesson</Link>
              </div>
            ) : data.lessonsTotal === 0 ? (
              <p className="muted small">Your lessons will appear here as the instructor publishes them.</p>
            ) : (
              <p className="muted small">You have completed every lesson available to you. Well done.</p>
            )}
            <p className="small" style={{ marginTop: 12 }}><Link to={routes.curriculumApp}>See the whole curriculum<ArrowRight size={14} aria-hidden /></Link></p>
          </div>
        </Card>

        <Card title="Coming up" description="Live sessions for your cohort" actions={<Link to={routes.classes} className="btn btn--secondary btn--sm">All sessions</Link>} flush>
          <div className="list-rows" style={{ padding: "0 var(--space-6)" }}>
            {data.sessions.length === 0 ? <p className="muted small" style={{ padding: "16px 0" }}>No live session is scheduled yet.</p> : null}
            {data.sessions.map((item) => (
              <div key={item.id} className="list-row">
                <CalendarDays size={18} className="muted" aria-hidden />
                <div className="list-row__main">
                  <div className="list-row__title">{item.title}</div>
                  <div className="list-row__meta">{dateTime(item.starts_at)} · {duration(item.duration_minutes)}{item.room_kind === "trading" ? " · Trading room" : ""}</div>
                </div>
                {item.status === "live" ? <Badge tone="red">Live now</Badge> : null}
                <Link to={routes.classroom(item.id)} className="btn btn--secondary btn--sm">Join</Link>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Announcements" flush>
          <div className="card__body stack">
            {data.announcements.length === 0 ? <p className="muted small">No announcements yet.</p> : null}
            {data.announcements.map((item) => (
              <div key={item.id}>
                <div className="cluster" style={{ justifyContent: "flex-start", gap: 8 }}><Megaphone size={16} className="muted" aria-hidden /><strong>{item.title}</strong></div>
                <p className="small muted" style={{ marginTop: 4 }}>{item.body}</p>
                <p className="muted small">{relative(item.published_at)}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Guidance from your instructor" flush>
          <div className="card__body stack">
            {data.guidance.length === 0 ? <p className="muted small">Nothing open right now. Guidance appears here when your instructor sets you something to work on.</p> : null}
            {data.guidance.map((item) => (
              <div key={item.id}>
                <div className="cluster" style={{ justifyContent: "flex-start", gap: 8 }}><BellRing size={16} className="muted" aria-hidden /><strong>{item.title}</strong>{item.due_at ? <Badge tone="gold">Due {dateShort(item.due_at)}</Badge> : null}</div>
                <p className="small muted" style={{ marginTop: 4 }}>{item.body}</p>
              </div>
            ))}
          </div>
        </Card>
      </Grid>
    </div>
  );
}
