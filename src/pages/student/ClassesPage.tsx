import { useEffect } from "react";
// Live sessions for the student's cohort: the classes included in every package, and the
// Premium live trading room. A room opens shortly before its start time.
import { CalendarDays, LineChart, Lock, Video } from "lucide-react";
import { Link, useRouter } from "../../lib/router";
import { useData } from "../../lib/data";
import { supabase } from "../../lib/supabase";
import { routes } from "../../lib/config";
import { dateTime, duration } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, EmptyState, Loading, Notice } from "../../components/ui";
import type { ClassSession } from "../../lib/types";
import { NotEnrolled, useStudent } from "./shared";

/** The room can be entered from 15 minutes before the start until it ends. */
const joinable = (session: ClassSession) =>
  session.status === "live" || (session.status === "scheduled" && Date.now() >= new Date(session.starts_at).getTime() - 15 * 60_000 && Date.now() <= new Date(session.starts_at).getTime() + session.duration_minutes * 60_000 + 60 * 60_000);

export default function ClassesPage() {
  const { query } = useRouter();
  const trading = query.get("kind") === "trading";
  const student = useStudent();
  const s = student.data;
  const page = useData(() => loadSessions(s!.cohort!.id, trading), [s?.cohort?.id, trading], { enabled: Boolean(s?.cohort && s.enrolment) });
  useEffect(()=>{
    if(!s?.cohort || !s.enrolment)return;
    const refresh=()=>{if(!document.hidden)page.reload()};
    const timer=window.setInterval(refresh,15000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
  },[page.reload,s?.cohort?.id,s?.enrolment?.id]);
  usePageTitle(trading ? "Live trading room" : "Live classes");

  const locked = Boolean(trading && s && !s.features.trading_sessions);
  return (
    <AppShell
      area="student"
      title={trading ? "Live trading room" : "Live classes"}
      description={trading ? "Premium sessions where the class analyses the market together, live." : "Two live online sessions each week with your cohort and instructor."}
    >
      {student.initialLoading || page.initialLoading ? <Loading label="Loading sessions…" /> : null}
      {student.error || page.error ? <Notice tone="danger" title="Sessions could not be loaded">{student.error ?? page.error}</Notice> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {locked ? <NotEnrolled student={s} feature="trading_sessions" /> : null}
      {page.data ? (
        page.data.upcoming.length === 0 && page.data.past.length === 0 ? (
          <EmptyState icon={<CalendarDays size={24} />} title="No sessions yet" description="Your instructor's schedule will appear here." />
        ) : (
          <div className="stack stack--lg">
            <div>
              <h2 style={{ fontSize: "var(--text-lg)", marginBottom: 12 }}>Upcoming and live</h2>
              {page.data.upcoming.length === 0 ? <p className="muted small">Nothing scheduled ahead. Check back after your instructor publishes the timetable.</p> : null}
              <div className="list-rows card" style={{ padding: "0 var(--space-6)" }}>
                {page.data.upcoming.map((item) => (
                  <div key={item.id} className="list-row">
                    {trading ? <LineChart size={18} className="muted" aria-hidden /> : <Video size={18} className="muted" aria-hidden />}
                    <div className="list-row__main">
                      <div className="list-row__title">{item.title}</div>
                      <div className="list-row__meta">{dateTime(item.starts_at)} · {duration(item.duration_minutes)}{item.room_kind === "trading" ? " · Live trading room" : ""}</div>
                    </div>
                    <Badge tone={item.status === "live" ? "red" : "blue"}>{item.status === "live" ? "Live now" : "Upcoming"}</Badge>
                    {joinable(item) ? <Link to={routes.classroom(item.id)} className="btn btn--primary btn--sm">{item.status === "live" ? "Join now" : "Join"}</Link> : (
                      <span className="muted small nowrap"><Lock size={12} aria-hidden /> opens 15 min before</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
            {page.data.past.length > 0 ? (
              <div>
                <h2 style={{ fontSize: "var(--text-lg)", marginBottom: 12 }}>Past sessions</h2>
                <div className="list-rows card" style={{ padding: "0 var(--space-6)" }}>
                  {page.data.past.map((item) => (
                    <div key={item.id} className="list-row">
                      <CalendarDays size={18} className="muted" aria-hidden />
                      <div className="list-row__main">
                        <div className="list-row__title">{item.title}</div>
                        <div className="list-row__meta">{dateTime(item.starts_at)} · {duration(item.duration_minutes)}</div>
                      </div>
                      <Badge tone="neutral">{item.status === "cancelled" ? "Cancelled" : "Ended"}</Badge>
                      {item.status !== "cancelled" ? <Link to={routes.classroom(item.id)} className="btn btn--secondary btn--sm">Chat recap</Link> : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )
      ) : null}
    </AppShell>
  );
}

async function loadSessions(cohortId: string, trading: boolean) {
  const { data, error } = await supabase.from("class_sessions").select("id,cohort_id,room_kind,title,starts_at,duration_minutes,status").eq("cohort_id", cohortId).eq("room_kind", trading ? "trading" : "class").order("starts_at", { ascending: false }).limit(60);
  if (error) throw error;
  const all = data as ClassSession[];
  const cutoff = Date.now() - 30 * 60_000;
  const upcoming = all.filter((item) => (item.status === "scheduled" || item.status === "live") && new Date(item.starts_at).getTime() + item.duration_minutes * 60_000 >= cutoff).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = all.filter((item) => !upcoming.includes(item));
  return { upcoming, past };
}
