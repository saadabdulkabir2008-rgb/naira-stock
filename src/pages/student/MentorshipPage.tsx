// One-to-one mentorship: Premium students book sessions with a mentor, inside the
// hours the mentor has published. Every rule (availability, notice, limits, clashes)
// is enforced by the database; the page only offers sensible slots.
import { useState, type FormEvent } from "react";
import { CalendarClock, Send, Video } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { routes } from "../../lib/config";
import { dateTime, duration, WEEKDAYS } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, Dialog, EmptyState, ErrorText, Field, Input, Loading, Notice, Textarea, confirmed, useToast } from "../../components/ui";
import type { MentorAvailability, MentorProfile, MentorshipSession } from "../../lib/types";
import { NotEnrolled, useStudent } from "./shared";

const STATUS: Record<string, { label: string; tone: "blue" | "green" | "gold" | "neutral" }> = {
  confirmed: { label: "Confirmed", tone: "blue" },
  completed: { label: "Completed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  no_show: { label: "Missed", tone: "gold" },
};
const count = (n: number, noun: string) => `${n} ${n === 1 ? noun : `${noun}s`}`;

export default function MentorshipPage() {
  usePageTitle("Mentorship");
  const student = useStudent();
  const s = student.data;
  const page = useData(() => loadMentorship(), [s?.enrolment?.id], { enabled: Boolean(s?.enrolment) });
  const [booking, setBooking] = useState<MentorRow | null>(null);
  const mentors = page.data?.mentors ?? [];
  const sessions = page.data?.sessions ?? [];

  return (
    <AppShell area="student" title="Mentorship" description="One-to-one sessions with a mentor, included in the Premium package.">
      {student.initialLoading || page.initialLoading ? <Loading label="Loading mentorship…" /> : null}
      {student.error || page.error ? <Notice tone="danger" title="Mentorship could not be loaded">{student.error ?? page.error}</Notice> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {s && s.enrolment && !s.features.mentorship ? <NotEnrolled student={s} feature="mentorship" /> : null}
      {page.data ? (
        <div className="stack stack--lg">
          {sessions.length > 0 ? (
            <Card title="Your sessions" flush>
              <div className="list-rows" style={{ padding: "0 var(--space-6)" }}>
                {sessions.map((session) => {
                  const state = STATUS[session.status] ?? { label: session.status, tone: "neutral" as const };
                  const upcoming = session.status === "confirmed" && new Date(session.starts_at).getTime() > Date.now() - session.duration_minutes * 60_000;
                  return (
                    <div key={session.id} className="list-row">
                      <CalendarClock size={18} className="muted" aria-hidden />
                      <div className="list-row__main">
                        <div className="list-row__title">{session.topic}</div>
                        <div className="list-row__meta">
                          {mentors.find((mentor) => mentor.mentor_id === session.mentor_id)?.name ?? "Your mentor"} · {dateTime(session.starts_at)} · {duration(session.duration_minutes)}
                          {session.student_notes ? ` · your notes: ${session.student_notes}` : ""}
                        </div>
                      </div>
                      <Badge tone={state.tone}>{state.label}</Badge>
                      {upcoming && session.room_session_id ? <Link to={routes.classroom(session.room_session_id)} className="btn btn--primary btn--sm"><Video size={14} aria-hidden /> Room</Link> : null}
                      {upcoming ? <CancelButton sessionId={session.id} startsAt={session.starts_at} onDone={page.reload} /> : null}
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}

          <Card title="Book a session" description={`Up to ${count(mentors.length, "mentor")} available. Sessions are booked inside each mentor's published hours, at least two hours ahead.`} flush>
            {mentors.length === 0 ? (
              <div className="card__body"><EmptyState title="No mentors are taking bookings right now" description="Check back shortly; the list follows the mentors' own availability." /></div>
            ) : (
              <div className="grid grid--2" style={{ padding: "var(--space-6)" }}>
                {mentors.map((mentor) => (
                  <article key={mentor.mentor_id} className="card card--pad-sm">
                    <div className="cluster cluster--between">
                      <h3 style={{ fontSize: "var(--text-lg)" }}>{mentor.name}</h3>
                      {mentor.is_accepting ? <Badge tone="green">Taking bookings</Badge> : <Badge tone="neutral">Fully booked</Badge>}
                    </div>
                    {mentor.headline ? <p className="muted small" style={{ marginTop: 4 }}>{mentor.headline}</p> : null}
                    {mentor.bio ? <p className="small" style={{ color: "#33415e", marginTop: 8, whiteSpace: "pre-line" }}>{mentor.bio}</p> : null}
                    {mentor.specialties?.length ? <p className="small" style={{ marginTop: 8 }}><strong>Specialties:</strong> {mentor.specialties.join(", ")}</p> : null}
                    <p className="muted small" style={{ marginTop: 8 }}>
                      {mentor.session_minutes}-minute sessions · up to {count(mentor.max_sessions_per_student, "session")} per student · books {mentor.booking_window_days} days ahead · {mentor.timezone}
                    </p>
                    <Availability hours={mentor.hours} />
                    {mentor.is_accepting ? (
                      <div style={{ marginTop: 12 }}><Button variant="primary" size="sm" onClick={() => setBooking(mentor)}>Book with {mentor.name.split(/\s+/)[0]}</Button></div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      <Dialog open={booking !== null} onClose={() => setBooking(null)} title={booking ? `Book with ${booking.name}` : ""} description="Pick a time inside the mentor's hours. The room link appears with the booking.">
        {booking ? <BookingForm mentor={booking} onDone={() => { setBooking(null); page.reload(); }} /> : null}
      </Dialog>
    </AppShell>
  );
}

interface MentorRow extends MentorProfile { name: string; hours: MentorAvailability[] }

async function loadMentorship() {
  const [profiles, availability, sessions] = await Promise.all([
    supabase.from("mentor_profiles").select("mentor_id,headline,bio,specialties,is_accepting,session_minutes,max_sessions_per_student,booking_window_days,timezone"),
    supabase.from("mentor_availability").select("mentor_id,weekday,start_time,end_time").eq("is_active", true),
    supabase.from("mentorship_sessions").select("id,mentor_id,student_id,room_session_id,starts_at,duration_minutes,topic,student_notes,mentor_notes,status").order("starts_at", { ascending: false }),
  ]);
  const failure = profiles.error ?? availability.error ?? sessions.error;
  if (failure) throw failure;
  const rows = (profiles.data ?? []) as MentorProfile[];
  const names = rows.length > 0 ? await supabase.from("profiles").select("id,full_name").in("id", rows.map((row) => row.mentor_id)) : { data: [] as Array<{ id: string; full_name: string }> | null, error: null };
  if (names.error) throw names.error;
  const nameOf = new Map(((names.data ?? []) as Array<{ id: string; full_name: string }>).map((person) => [person.id, person.full_name]));
  const hours = (availability.data ?? []) as MentorAvailability[];
  const mentors: MentorRow[] = rows.map((profile) => ({ ...profile, name: nameOf.get(profile.mentor_id) ?? "Mentor", hours: hours.filter((hour) => hour.mentor_id === profile.mentor_id) }));
  return { mentors, sessions: (sessions.data ?? []) as MentorshipSession[] };
}

function Availability({ hours }: { hours: MentorAvailability[] }) {
  if (hours.length === 0) return <p className="muted small" style={{ marginTop: 8 }}>Availability: to be published.</p>;
  return (
    <ul className="muted small" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
      {hours.map((hour, index) => (
        <li key={index}>{WEEKDAYS[hour.weekday]} {hour.start_time.slice(0, 5)}–{hour.end_time.slice(0, 5)}</li>
      ))}
    </ul>
  );
}

function CancelButton({ sessionId, startsAt, onDone }: { sessionId: string; startsAt: string; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const cancel = async () => {
    if (!confirmed(`Cancel this session on ${dateTime(startsAt)}? It frees the mentor's slot for others.`)) return;
    setBusy(true);
    setFailure(null);
    try {
      const { error } = await supabase.rpc("set_mentorship_status", { p_session_id: sessionId, p_status: "cancelled", p_note: "Cancelled by the student." });
      if (error) throw error;
      toast("The booking has been cancelled.");
      onDone();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {failure ? <ErrorText>{failure}</ErrorText> : null}
      <Button variant="ghost" size="sm" loading={busy} onClick={cancel}>Cancel</Button>
    </>
  );
}

function BookingForm({ mentor, onDone }: { mentor: MentorRow; onDone: () => void }) {
  const toast = useToast();
  const [values, setValues] = useState({ date: "", time: "", topic: "", notes: "" });
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (field: keyof typeof values) => (event: { target: { value: string } }) => setValues((current) => ({ ...current, [field]: event.target.value }));

  const hours = mentor.hours.filter((hour) => hour.weekday === 0 || hour.weekday === 1 || hour.weekday === 2 || hour.weekday === 3 || hour.weekday === 4 || hour.weekday === 5 || hour.weekday === 6);
  const availableWeekdays = [...new Set(hours.map((hour) => hour.weekday))].sort();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    if (!values.date || !values.time) return setFailure("Choose a date and a start time.");
    if (values.topic.trim().length < 5) return setFailure("Describe the topic in a few words (at least 5 characters).");
    const startsAt = new Date(`${values.date}T${values.time}:00`);
    if (Number.isNaN(startsAt.getTime())) return setFailure("That date or time could not be read.");
    setBusy(true);
    try {
      const { error } = await supabase.rpc("request_mentorship", { p_mentor_id: mentor.mentor_id, p_starts_at: startsAt.toISOString(), p_topic: values.topic.trim(), p_student_notes: values.notes.trim() });
      if (error) throw error;
      toast("Booked. The mentor has been told, and the room opens at the session time.");
      onDone();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      <Notice tone="info">{mentor.name} takes {mentor.session_minutes}-minute sessions{hours.length > 0 ? `, ${hours.map((hour) => `${WEEKDAYS[hour.weekday]} ${hour.start_time.slice(0, 5)}–${hour.end_time.slice(0, 5)}`).join("; ")}` : " once availability is published"}, {mentor.timezone} time. Choose a slot at least two hours ahead, within {mentor.booking_window_days} days.</Notice>
      <div className="grid grid--2">
        <Field label="Date" required>
          <Input type="date" value={values.date} onChange={set("date")} min={new Date(Date.now() + 2 * 3_600_000).toISOString().slice(0, 10)} />
        </Field>
        <Field label="Start time" hint={`${mentor.timezone}`} required>
          <Input type="time" value={values.time} onChange={set("time")} step={300} />
        </Field>
      </div>
      {availableWeekdays.length > 0 ? <p className="muted small">Available on: {availableWeekdays.map((weekday) => WEEKDAYS[weekday]).join(", ")}.</p> : null}
      <Field label="What do you want to cover?" required hint="Between 5 and 200 characters.">
        <Input value={values.topic} onChange={set("topic")} maxLength={200} />
      </Field>
      <Field label="Anything the mentor should read first?" hint="Optional.">
        <Textarea value={values.notes} onChange={set("notes")} rows={3} maxLength={2000} />
      </Field>
      <div className="cluster cluster--between">
        <span className="muted small">Cancelling is possible up to two hours before the start.</span>
        <Button type="submit" loading={busy} icon={<Send size={16} aria-hidden />}>Request booking</Button>
      </div>
    </form>
  );
}
