import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestApi, createPeople, enrol, publishCurriculum, refused, seedIds, untouched } from "../helpers/api";

let api: TestApi;
let people: Awaited<ReturnType<typeof createPeople>>;
let ids: Awaited<ReturnType<typeof seedIds>>;
let sessions: any[];

beforeAll(async () => {
  api = await TestApi.create();
  people = await createPeople(api);
  ids = await seedIds(api);
  await publishCurriculum(api, ids.cohort, people.instructor.id);
  await enrol(api, people.student.id, ids.cohort, ids.standard);
  await enrol(api, people.otherStudent.id, ids.cohort, ids.standard);
  await enrol(api, people.premium.id, ids.cohort, ids.premium);
});

afterAll(async () => {
  await api.close();
});

const inDays = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const status = (actor: any, id: string, value: string) => actor.rpc("set_session_status", { p_session_id: id, p_status: value });
const titles = async (client: any) => (await client.get("notifications", { select: "title" })).data.map((row: any) => row.title);

// "Mon 19:00" in West Africa Time, the cohort's time zone.
const lagos = (value: string) => {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get("weekday")} ${get("hour")}:${get("minute")}`;
};

describe("live classroom", () => {
  it("generates a twice-weekly schedule at the cohort's local time", async () => {
    expect((await people.admin.update("cohorts", { start_date: inDays(2), end_date: inDays(30) }, { eq: { id: ids.cohort } })).error).toBeNull();
    const args = { p_cohort_id: ids.cohort, p_weekdays: [1, 4], p_start_time: "19:00:00", p_duration_minutes: 90 };
    refused(await people.student.rpc("generate_cohort_sessions", args), 403);
    refused(await people.otherInstructor.rpc("generate_cohort_sessions", args), 403); // not assigned to this cohort
    refused(await people.instructor.rpc("generate_cohort_sessions", { ...args, p_weekdays: [9] }), 400);
    refused(await people.instructor.rpc("generate_cohort_sessions", { ...args, p_duration_minutes: 5 }), 400);

    const created = await people.instructor.rpc("generate_cohort_sessions", args);
    expect(created.error).toBeNull();
    sessions = (await api.asService("GET", "class_sessions", { select: "id,title,starts_at,host_instructor_id,room_kind,status", order: [["starts_at", "asc"]] })).data;
    expect(sessions).toHaveLength(created.data);
    expect(created.data).toBeGreaterThanOrEqual(8); // four weeks, twice a week
    expect(new Set(sessions.map((session) => lagos(session.starts_at)))).toEqual(new Set(["Mon 19:00", "Thu 19:00"]));
    expect(sessions.every((session) => session.host_instructor_id === people.instructor.id && session.room_kind === "class" && session.status === "scheduled")).toBe(true);

    // The cohort's students see the timetable and hear about it; nobody else does.
    expect((await people.student.get("class_sessions", { select: "id" })).data).toHaveLength(created.data);
    expect((await people.outsider.get("class_sessions", { select: "id" })).data).toEqual([]);
    expect((await people.otherInstructor.get("class_sessions", { select: "id" })).data).toEqual([]);
    expect(await titles(people.student)).toContain("Live class schedule updated");
  });

  it("lets only the host or management start, end and cancel a class", async () => {
    const first = sessions[0].id;
    refused(await status(people.student, first, "live"), 403);
    refused(await status(people.otherInstructor, first, "live"), 403);
    refused(await status(people.instructor, first, "ended"), 400); // not live yet
    refused(await status(people.instructor, first, "live"), 400); // further ahead than 30 minutes
    refused(await status(people.instructor, first, "paused"), 400);
    expect((await status(people.admin, first, "live")).data.status).toBe("live");
    expect((await status(people.instructor, first, "ended")).data.status).toBe("ended");
    refused(await status(people.admin, first, "cancelled"), 400); // only a scheduled class can be cancelled
    // An ended class can be reopened; a scheduled one can be cancelled, and the cohort is told.
    expect((await status(people.admin, first, "live")).error).toBeNull();
    expect((await status(people.admin, first, "ended")).error).toBeNull();
    expect((await status(people.admin, sessions[1].id, "cancelled")).error).toBeNull();
    expect(await titles(people.premium)).toContain("Class cancelled");

    // The table refuses shortcuts: status changes go through the controls and nothing is ever deleted.
    const upcoming = sessions[2].id;
    await untouched(await people.student.update("class_sessions", { status: "live" }, { eq: { id: upcoming } }), async () =>
      expect((await api.asService("GET", "class_sessions", { select: "status", eq: { id: upcoming } })).data[0].status).toBe("scheduled"));
    refused(await people.instructor.update("class_sessions", { status: "live" }, { eq: { id: upcoming } }), 403);
    refused(await people.instructor.update("class_sessions", { room_kind: "trading" }, { eq: { id: upcoming } }), 403);
    // Sessions are never deleted, by anyone: the delete rule matches no rows for any role.
    const stillThere = async () => expect((await api.asService("GET", "class_sessions", { select: "id", eq: { id: upcoming } })).data).toHaveLength(1);
    await untouched(await people.student.delete("class_sessions", { eq: { id: upcoming } }), stillThere);
    await untouched(await people.admin.delete("class_sessions", { eq: { id: upcoming } }), stillThere);
    refused(await people.student.insert("class_sessions", { cohort_id: ids.cohort, title: "A class nobody scheduled", starts_at: inHours(48) }), 403);
    refused(await people.otherInstructor.insert("class_sessions", { cohort_id: ids.cohort, host_instructor_id: people.otherInstructor.id, title: "Not my cohort", starts_at: inHours(48) }), 403);
    // Instructors host their own sessions and leave capacity to management.
    refused(await people.instructor.insert("class_sessions", { cohort_id: ids.cohort, host_instructor_id: people.instructor.id, title: "Capped by instructor", starts_at: inHours(48), capacity: 10 }), 403);
    const own = await people.instructor.insert("class_sessions", { cohort_id: ids.cohort, host_instructor_id: people.instructor.id, title: "Extra revision class", starts_at: inHours(72) });
    expect(own.data[0]).toMatchObject({ host_instructor_id: people.instructor.id, status: "scheduled" });
  });

  it("counts attendance from real presence, never from a value the client sends", async () => {
    const second = sessions[2].id;
    expect((await status(people.admin, second, "live")).error).toBeNull();
    const attend = (actor: any, action: string) => actor.rpc("record_attendance", { p_session_id: second, p_action: action });
    refused(await attend(people.outsider, "join"), 403);
    refused(await attend(people.otherInstructor, "join"), 403);
    refused(await attend(people.student, "present"), 400);

    const joined = await attend(people.student, "join");
    expect(joined.data).toMatchObject({ student_id: people.student.id, attended_seconds: 0, status: "present" });
    expect(joined.data.joined_at).not.toBeNull();
    expect((await attend(people.student, "heartbeat")).error).toBeNull();
    expect((await people.student.rpc("set_hand_raised", { p_session_id: second, p_raised: true })).error).toBeNull();
    expect((await people.student.rpc("set_hand_raised", { p_session_id: sessions[3].id, p_raised: true })).error!.status).toBe(403); // that room is not open yet
    // Attendance rows cannot be written or rewritten by hand, and are private to the student and the host.
    refused(await people.student.update("class_attendance", { attended_seconds: 99999, status: "present" }, { eq: { session_id: second } }), 403);
    refused(await people.student.insert("class_attendance", { session_id: second, status: "present" }), 403);
    expect((await people.premium.get("class_attendance", { select: "session_id", eq: { session_id: second } })).data).toEqual([]); // never joined this room
    expect((await people.student.get("class_attendance", { select: "student_id,hand_raised", eq: { session_id: second } })).data)
      .toEqual([{ student_id: people.student.id, hand_raised: true }]);
    expect((await people.instructor.get("class_attendance", { select: "student_id,hand_raised", eq: { session_id: second } })).data)
      .toEqual([{ student_id: people.student.id, hand_raised: true }]);

    expect((await status(people.admin, second, "ended")).error).toBeNull();
    // Everyone enrolled is accounted for. Seconds of presence do not count as attending.
    const sheet = (await api.asService("GET", "class_attendance", { select: "student_id,status,attended_seconds,hand_raised", eq: { session_id: second } })).data;
    expect(sheet).toHaveLength(3);
    expect(sheet.every((row: any) => row.status === "absent" && row.hand_raised === false)).toBe(true);

    // A student who stays for most of a short class is marked present, or late if they arrived
    // after the first ten minutes. Nine minutes cannot be waited for in a test, so the
    // server's own counters are set to what nine minutes of heartbeats would have accumulated.
    const third = sessions[3].id;
    expect((await people.admin.update("class_sessions", { duration_minutes: 15 }, { eq: { id: third } })).error).toBeNull();
    expect((await status(people.admin, third, "live")).error).toBeNull();
    expect((await people.student.rpc("record_attendance", { p_session_id: third, p_action: "join" })).error).toBeNull();
    expect((await people.premium.rpc("record_attendance", { p_session_id: third, p_action: "join" })).error).toBeNull();
    const backdate = (studentId: string, late: string) =>
      api.sql(`update public.class_attendance set attended_seconds = 600, last_heartbeat_at = now(), joined_at = $2::timestamptz ${late}
               where session_id = $1 and student_id = $3`, [third, sessions[3].starts_at, studentId]);
    await backdate(people.student.id, "+ interval '12 minutes'");
    await backdate(people.premium.id, "");
    expect((await status(people.admin, third, "ended")).error).toBeNull();
    const marked = async (studentId: string) =>
      (await api.asService("GET", "class_attendance", { select: "status", eq: { session_id: third, student_id: studentId } })).data[0].status;
    expect(await marked(people.student.id)).toBe("late");
    expect(await marked(people.premium.id)).toBe("present");
    expect(await marked(people.otherStudent.id)).toBe("absent");

    // Three classes have ended: absent from two, present or late for one.
    const percent = (actor: any, studentId: string) => actor.rpc("attendance_percent", { p_student_id: studentId, p_cohort_id: ids.cohort });
    expect((await percent(people.premium, people.premium.id)).data).toBe(33.33);
    expect((await percent(people.student, people.student.id)).data).toBe(33.33);
    expect((await percent(people.instructor, people.student.id)).data).toBe(33.33);
    refused(await percent(people.premium, people.student.id), 403); // someone else's record
    refused(await percent(people.otherInstructor, people.student.id), 403);
  });

  it("keeps the room's chat, question queue and shared chart under the host's control", async () => {
    const fourth = sessions[4].id;
    expect((await status(people.admin, fourth, "live")).error).toBeNull();
    const chat = { session_id: fourth, kind: "chat", body: "Good evening everyone" };
    const message = await people.student.insert("session_messages", chat);
    expect(message.error).toBeNull();
    refused(await people.student.insert("session_messages", { ...chat, kind: "system", body: "Class is cancelled" }), 403);
    refused(await people.student.insert("session_messages", { ...chat, sender_id: people.instructor.id, body: "Sent as the instructor" }), 403);
    refused(await people.outsider.insert("session_messages", { ...chat, body: "Let me in" }), 403);
    refused(await people.student.insert("session_messages", { ...chat, body: "" }), 400);
    expect((await people.premium.get("session_messages", { select: "sender_id,body", eq: { session_id: fourth } })).data)
      .toEqual([{ sender_id: people.student.id, body: "Good evening everyone" }]);
    expect((await people.otherInstructor.get("session_messages", { select: "id", eq: { session_id: fourth } })).data).toEqual([]);

    // Chat cannot be edited or unsent. The host removes a message; the room no longer sees it.
    refused(await people.student.update("session_messages", { body: "Rewritten" }, { eq: { session_id: fourth } }), 403);
    refused(await people.student.delete("session_messages", { eq: { session_id: fourth } }), 403);
    const messageId = message.data[0].id;
    refused(await people.student.rpc("remove_session_message", { p_message_id: messageId }), 403);
    refused(await people.otherInstructor.rpc("remove_session_message", { p_message_id: messageId }), 403);
    expect((await people.instructor.rpc("remove_session_message", { p_message_id: messageId })).error).toBeNull();
    expect((await people.premium.get("session_messages", { select: "id", eq: { session_id: fourth } })).data).toEqual([]);
    expect((await people.instructor.get("session_messages", { select: "body", eq: { session_id: fourth } })).data[0].body).toBe("[removed by the host]");

    // The question queue is managed by the host.
    const question = await people.student.insert("session_questions", { session_id: fourth, body: "Why does volume matter here?" });
    expect(question.error).toBeNull();
    expect((await people.premium.get("session_questions", { select: "student_id,body,status", eq: { session_id: fourth } })).data)
      .toEqual([{ student_id: people.student.id, body: "Why does volume matter here?", status: "open" }]);
    refused(await people.student.rpc("set_question_status", { p_question_id: question.data[0].id, p_status: "answered" }), 403);
    refused(await people.otherInstructor.rpc("set_question_status", { p_question_id: question.data[0].id, p_status: "answered" }), 403);
    expect((await people.instructor.rpc("set_question_status", { p_question_id: question.data[0].id, p_status: "answered" })).data)
      .toMatchObject({ status: "answered", answered_by: people.instructor.id });

    // Only the host drives the shared chart, and its state has a size limit.
    const chart = { symbol: "DANGCEM", timeframe: "1D", drawings: [{ kind: "trendline", from: [1, 2], to: [9, 11] }] };
    refused(await people.student.rpc("save_chart_state", { p_session_id: fourth, p_chart_state: chart }), 403);
    refused(await people.instructor.rpc("save_chart_state", { p_session_id: fourth, p_chart_state: { blob: "x".repeat(70_000) } }), 400);
    expect((await people.instructor.rpc("save_chart_state", { p_session_id: fourth, p_chart_state: chart })).error).toBeNull();
    expect((await people.premium.get("class_sessions", { select: "chart_symbol,chart_state", eq: { id: fourth } })).data[0])
      .toEqual({ chart_symbol: "DANGCEM", chart_state: chart });

    // Video-call signalling is relayed through rows that members can read for the life of the room.
    const signal = await people.premium.insert("classroom_signals", { session_id: fourth, event: "offer", payload: { to: people.student.id, sdp: "v=0" } });
    expect(signal.error).toBeNull();
    expect((await people.student.get("classroom_signals", { select: "sender_id,event,payload", eq: { session_id: fourth } })).data)
      .toEqual([{ sender_id: people.premium.id, event: "offer", payload: { to: people.student.id, sdp: "v=0" } }]);
    refused(await people.student.update("classroom_signals", { payload: {} }, { eq: { session_id: fourth } }), 403);
    // Ending the class clears the transient signalling rows.
    expect((await status(people.instructor, fourth, "ended")).error).toBeNull();
    expect((await people.student.get("classroom_signals", { select: "id", eq: { session_id: fourth } })).data).toEqual([]);
  });

  it("keeps the trading room Premium-only, mentorship rooms two-person, and enforces capacity", async () => {
    // Live trading sessions are a Premium benefit.
    const trading = (await people.admin.insert("class_sessions", { cohort_id: ids.cohort, host_instructor_id: people.instructor.id, title: "Live trading room", room_kind: "trading", starts_at: inHours(2), duration_minutes: 60, capacity: 12 })).data[0];
    expect((await status(people.admin, trading.id, "live")).error).toBeNull();
    refused(await people.student.rpc("record_attendance", { p_session_id: trading.id, p_action: "join" }), 403);
    expect((await people.premium.rpc("record_attendance", { p_session_id: trading.id, p_action: "join" })).error).toBeNull();
    expect((await people.student.get("class_sessions", { select: "id", eq: { id: trading.id } })).data).toEqual([]);
    expect((await people.premium.get("class_sessions", { select: "id", eq: { id: trading.id } })).data).toHaveLength(1);
    refused(await people.student.insert("classroom_signals", { session_id: trading.id, event: "offer", payload: {} }), 403);

    // Capacity counts the host: with two seats, only one student fits.
    const small = (await people.admin.insert("class_sessions", { cohort_id: ids.cohort, host_instructor_id: people.instructor.id, title: "Small-group room", starts_at: inHours(3), capacity: 2 })).data[0];
    expect((await status(people.admin, small.id, "live")).error).toBeNull();
    expect((await people.student.rpc("record_attendance", { p_session_id: small.id, p_action: "join" })).error).toBeNull();
    refused(await people.premium.rpc("record_attendance", { p_session_id: small.id, p_action: "join" }), 400); // full
    expect((await people.student.rpc("record_attendance", { p_session_id: small.id, p_action: "join" })).error).toBeNull(); // rejoining is fine
    expect((await people.admin.insert("class_sessions", { cohort_id: ids.cohort, title: "Too small for a group", starts_at: inHours(4), capacity: 1 })).error!.status).toBe(400);

    // A mentorship room admits exactly the mentor and the student who booked it.
    expect((await people.instructor.insert("mentor_profiles", { mentor_id: people.instructor.id, headline: "Chartered market analyst" })).error).toBeNull();
    for (let weekday = 0; weekday < 7; weekday += 1) {
      await people.instructor.insert("mentor_availability", { mentor_id: people.instructor.id, weekday, start_time: "08:00:00", end_time: "20:00:00" });
    }
    // Keep this booking clear of the deliberately scheduled revision class.
    const slot = new Date(Date.now() + 4 * 86_400_000); slot.setUTCHours(11, 0, 0, 0);
    const booking = await people.premium.rpc("request_mentorship", { p_mentor_id: people.instructor.id, p_starts_at: slot.toISOString(), p_topic: "Going over my first trade journal" });
    expect(booking.error).toBeNull();
    const room = booking.data.room_session_id;
    refused(await people.premium.rpc("record_attendance", { p_session_id: room, p_action: "join" }), 403); // not open yet
    expect((await status(people.admin, room, "live")).error).toBeNull();
    expect((await people.premium.rpc("record_attendance", { p_session_id: room, p_action: "join" })).error).toBeNull();
    refused(await people.student.rpc("record_attendance", { p_session_id: room, p_action: "join" }), 403);
    refused(await people.otherStudent.rpc("record_attendance", { p_session_id: room, p_action: "join" }), 403);
    expect((await people.student.get("class_sessions", { select: "id", eq: { id: room } })).data).toEqual([]);
    expect((await people.premium.insert("session_messages", { session_id: room, kind: "chat", body: "Thank you for taking this session." })).error).toBeNull();
    expect((await people.instructor.get("session_messages", { select: "body", eq: { session_id: room } })).data).toEqual([{ body: "Thank you for taking this session." }]);
    expect((await people.student.get("session_messages", { select: "id", eq: { session_id: room } })).data).toEqual([]);
    // Ending the room closes the booking as completed.
    expect((await status(people.instructor, room, "ended")).error).toBeNull();
    expect((await people.premium.get("mentorship_sessions", { select: "status", eq: { id: booking.data.id } })).data[0].status).toBe("completed");
  });
});
