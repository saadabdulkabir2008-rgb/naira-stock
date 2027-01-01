import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestApi, createPeople, enrol, publishCurriculum, refused, seedIds, untouched } from "../helpers/api";

let api: TestApi;
let people: Awaited<ReturnType<typeof createPeople>>;
let ids: Awaited<ReturnType<typeof seedIds>>;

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

const notified = async (client: any, title: string) =>
  (await client.get("notifications", { select: "title" })).data.map((row: any) => row.title).includes(title);

const day = (offset: number, utcHour: number) => {
  const value = new Date(Date.now() + offset * 86_400_000);
  value.setUTCHours(utcHour, 0, 0, 0);
  return value.toISOString();
};

describe("assignments and grading", () => {
  it("lets only the cohort's instructor set and grade work", async () => {
    const assignment = await people.instructor.insert("assignments", { cohort_id: ids.cohort, title: "Valuation worksheet", instructions: "Value Dangote Cement.", max_score: 50 });
    expect(assignment.error).toBeNull();
    const id = assignment.data[0].id;
    refused(await people.otherInstructor.insert("assignments", { cohort_id: ids.cohort, title: "Not my cohort" }), 403);
    refused(await people.student.insert("assignments", { cohort_id: ids.cohort, title: "Homework I invented" }), 403);

    // Members see their cohort's work; someone who is not enrolled sees nothing.
    expect((await people.student.get("assignments", { select: "id" })).data.map((row: any) => row.id)).toContain(id);
    expect((await people.outsider.get("assignments", { select: "id" })).data).toEqual([]);

    const submission = await people.student.insert("submissions", { assignment_id: id, student_id: people.student.id, body: "My workings" });
    expect(submission.error).toBeNull();
    expect(submission.data[0]).toMatchObject({ status: "submitted", score: null, graded_by: null });
    const submissionId = submission.data[0].id;
    refused(await people.student.insert("submissions", { assignment_id: id, student_id: people.otherStudent.id, body: "On their behalf" }), 403);
    refused(await people.outsider.insert("submissions", { assignment_id: id, student_id: people.outsider.id, body: "Not enrolled" }), 403);

    // Grading belongs to the assigned instructor alone.
    const grade = (actor: any, score: number | null, feedback = "Note", status = "graded") =>
      actor.rpc("grade_submission", { p_submission_id: submissionId, p_score: score, p_feedback: feedback, p_status: status });
    refused(await grade(people.student, 50, "I grade myself"), 403);
    refused(await grade(people.otherInstructor, 50), 403);
    refused(await grade(people.finance, 50), 403);
    // Nor can a student write a score, a grade or a grader by editing the row.
    refused(await people.student.update("submissions", { score: 50, graded_by: people.instructor.id }, { eq: { id: submissionId } }), 403);
    refused(await people.student.update("submissions", { status: "graded", score: 50 }, { eq: { id: submissionId } }), 403);

    refused(await grade(people.instructor, 60, "Over the maximum"), 400);
    refused(await grade(people.instructor, -1), 400);
    refused(await grade(people.instructor, null), 400);
    const graded = await grade(people.instructor, 40, "Solid work; revisit the terminal value.");
    expect(graded.data).toMatchObject({ status: "graded", score: 40, graded_by: people.instructor.id });
    expect((await people.student.get("submissions", { select: "status,score,feedback" })).data[0])
      .toMatchObject({ status: "graded", score: 40, feedback: "Solid work; revisit the terminal value." });
    expect(await notified(people.student, "Your work has been graded")).toBe(true);
    // Submissions are private to their author and the grader.
    expect((await people.otherStudent.get("submissions", { select: "id" })).data).toEqual([]);
    expect((await people.otherInstructor.get("submissions", { select: "id" })).data).toEqual([]);

    // One submission per student per assignment…
    refused(await people.student.insert("submissions", { assignment_id: id, student_id: people.student.id, body: "Second attempt" }), 409);
    // …but returned work can be revised and resubmitted.
    expect((await grade(people.instructor, null, "Expand section 2.", "returned")).data.status).toBe("returned");
    const revised = await people.student.update("submissions", { body: "Revised workings", status: "submitted", attempt: 2 }, { eq: { id: submissionId } });
    expect(revised.data[0]).toMatchObject({ body: "Revised workings", status: "submitted", attempt: 2 });
    expect((await grade(people.instructor, 45, "Much better")).data).toMatchObject({ status: "graded", score: 45 });
  });

  it("keeps Premium-only work away from Standard students", async () => {
    const premiumOnly = await people.instructor.insert("assignments", { cohort_id: ids.cohort, title: "Options strategy lab", is_premium_only: true });
    expect(premiumOnly.error).toBeNull();
    const id = premiumOnly.data[0].id;
    expect((await people.premium.get("assignments", { select: "id", eq: { id } })).data).toHaveLength(1);
    expect((await people.student.get("assignments", { select: "id", eq: { id } })).data).toEqual([]);
    refused(await people.student.insert("submissions", { assignment_id: id, student_id: people.student.id, body: "Trying anyway" }), 403);
    expect((await people.premium.insert("submissions", { assignment_id: id, student_id: people.premium.id, body: "A collar on DANGCEM" })).error).toBeNull();
  });
});

describe("assessments", () => {
  it("marks answers on the server against keys students never receive", async () => {
    const assessment = (await people.instructor.insert("assessments", { cohort_id: ids.cohort, title: "Block 1 quiz", pass_mark: 60 })).data[0];
    refused(await people.otherInstructor.insert("assessments", { cohort_id: ids.cohort, title: "A quiz nobody set" }), 403);

    const question = async (prompt: string, options: string[]) =>
      (await people.instructor.insert("assessment_questions", { assessment_id: assessment.id, prompt, options })).data[0].id;
    const first = await question("Owning a share means owning…", ["A part of the company", "A loan to the company"]);
    const second = await question("The NGX settles share trades in…", ["Naira", "US Dollars"]);
    refused(await people.otherInstructor.insert("assessment_answer_keys", { question_id: first, answer_index: 1 }), 403);
    expect((await people.instructor.insert("assessment_answer_keys", { question_id: first, answer_index: 0 })).error).toBeNull();
    expect((await people.instructor.insert("assessment_answer_keys", { question_id: second, answer_index: 0 })).error).toBeNull();

    // Students see the questions and nothing about the key.
    expect((await people.student.get("assessment_questions", { select: "id,prompt,options" })).data).toHaveLength(2);
    expect((await people.student.get("assessment_answer_keys", { select: "question_id" })).data).toEqual([]);
    refused(await people.student.insert("assessment_answer_keys", { question_id: first, answer_index: 1 }), 403);
    await untouched(await people.student.update("assessment_answer_keys", { answer_index: 1 }, { eq: { question_id: first } }), async () =>
      expect((await api.asService("GET", "assessment_answer_keys", { select: "answer_index", eq: { question_id: first } })).data[0].answer_index).toBe(0));
    refused(await api.asAnon("GET", "assessment_answer_keys", {}), 403);
    expect((await people.outsider.get("assessment_questions", { select: "id" })).data).toEqual([]);

    // Someone outside the cohort is told nothing about the assessment.
    refused(await people.outsider.rpc("start_assessment", { p_assessment_id: assessment.id }), 404);
    const attempt = await people.student.rpc("start_assessment", { p_assessment_id: assessment.id });
    expect(attempt.data).toMatchObject({ student_id: people.student.id, submitted_at: null, score: null });
    // Starting again resumes the same attempt instead of resetting it.
    expect((await people.student.rpc("start_assessment", { p_assessment_id: assessment.id })).data.id).toBe(attempt.data.id);

    const answers = { [first]: 0, [second]: 0 };
    const done = await people.student.rpc("complete_assessment_attempt", { p_attempt_id: attempt.data.id, p_answers: answers });
    expect(done.data).toMatchObject({ score: 100, passed: true });
    expect(done.data.submitted_at).not.toBeNull();
    refused(await people.student.rpc("complete_assessment_attempt", { p_attempt_id: attempt.data.id, p_answers: answers }), 400);
    // Nobody submits on a student's behalf, and scores are not editable.
    refused(await people.otherStudent.rpc("complete_assessment_attempt", { p_attempt_id: attempt.data.id, p_answers: answers }), 404);
    refused(await people.student.update("assessment_attempts", { score: 100 }, { eq: { id: attempt.data.id } }), 403);
    refused(await people.student.insert("assessment_attempts", { assessment_id: assessment.id, student_id: people.student.id, score: 100, passed: true }), 403);

    // A wrong answer marks wrong: nobody passes without knowing the key.
    const other = await people.otherStudent.rpc("start_assessment", { p_assessment_id: assessment.id });
    expect((await people.otherStudent.rpc("complete_assessment_attempt", { p_attempt_id: other.data.id, p_answers: { [first]: 0, [second]: 1 } })).data)
      .toMatchObject({ score: 50, passed: false });
    // The assigned instructor sees the class's attempts; another instructor sees none.
    expect((await people.instructor.get("assessment_attempts", { select: "id" })).data).toHaveLength(2);
    expect((await people.otherInstructor.get("assessment_attempts", { select: "id" })).data).toEqual([]);
  });
});

describe("community", () => {
  it("shows an author's name, and nothing else about them, to people who may already read the post", async () => {
    const channel = (await people.admin.insert("discussion_channels", { cohort_id: ids.cohort, name: "Names room", kind: "cohort" })).data[0].id;
    const thread = (await people.student.insert("discussion_threads", { channel_id: channel, title: "Whose post is this?", body: "Mine." })).data[0];
    const post = (await people.otherStudent.insert("discussion_posts", { thread_id: thread.id, body: "Not mine." })).data[0];
    expect((await people.otherStudent.get("discussion_threads_with_author", { select: "author_name", eq: { id: thread.id } })).data[0].author_name).toBe("Ada Standard");
    expect((await people.student.get("discussion_posts_with_author", { select: "author_name", eq: { id: post.id } })).data[0].author_name).toBe("Bayo Standard");
    // Only the name: the profile behind it stays closed, and outsiders see nothing.
    expect((await people.student.get("profiles", { select: "full_name", eq: { id: people.otherStudent.id } })).data).toEqual([]);
    expect((await people.outsider.get("discussion_threads_with_author", { select: "id" })).data).toEqual([]);
    expect((await people.outsider.get("discussion_posts_with_author", { select: "id" })).data).toEqual([]);
    // The views cannot be written through, and a removed post is hidden exactly as on the table.
    refused(await people.student.insert("discussion_threads_with_author", { channel_id: channel, title: "Through the back door" }), 400);
    await people.instructor.rpc("moderate_post", { p_post_id: post.id, p_action: "remove" });
    expect((await people.student.get("discussion_posts_with_author", { select: "id" })).data).toEqual([]);
    expect((await people.otherStudent.get("discussion_posts_with_author", { select: "id" })).data).toHaveLength(1); // its own author
    expect((await people.instructor.get("discussion_posts_with_author", { select: "id" })).data).toHaveLength(1);
  });

  it("keeps discussions private to members and moderation to their instructors", async () => {
    refused(await people.instructor.insert("discussion_channels", { cohort_id: ids.cohort, name: "Instructor-made room" }), 403);
    const channel = (await people.admin.insert("discussion_channels", { cohort_id: ids.cohort, name: "Cohort 2 common room", kind: "cohort" })).data[0].id;
    const thread = await people.student.insert("discussion_threads", { channel_id: channel, title: "How do I read a balance sheet?", body: "Starting Block 2 and feeling lost." });
    expect(thread.error).toBeNull();
    const threadId = thread.data[0].id;
    refused(await people.outsider.insert("discussion_threads", { channel_id: channel, title: "Let me in" }), 403);
    expect((await people.outsider.get("discussion_channels", { select: "id" })).data).toEqual([]);
    expect((await people.outsider.get("discussion_threads", { select: "id" })).data).toEqual([]);
    expect((await people.outsider.get("discussion_posts", { select: "id" })).data).toEqual([]);

    const post = await people.otherStudent.insert("discussion_posts", { thread_id: threadId, body: "Start on the assets side." });
    expect(post.error).toBeNull();
    const postId = post.data[0].id;
    // Members cannot pin, lock, flag answers or remove anything.
    refused(await people.student.insert("discussion_threads", { channel_id: channel, title: "Pinned by me", is_pinned: true }), 403);
    refused(await people.student.insert("discussion_posts", { thread_id: threadId, body: "The answer", is_answer: true }), 403);
    refused(await people.student.insert("discussion_posts", { thread_id: threadId, body: "Hidden", is_removed: true }), 403);
    refused(await people.student.update("discussion_threads", { is_pinned: true }, { eq: { id: threadId } }), 403);
    refused(await people.student.update("discussion_posts", { is_removed: false }, { eq: { id: postId } }), 403);

    // Any member can report; only this cohort's instructors can act on it.
    const reportArgs = { p_reason: "Misleading information", p_details: "This is not how a balance sheet works.", p_post_id: postId };
    const report = await people.student.rpc("report_content", reportArgs);
    expect(report.data).toMatchObject({ status: "open", reporter_id: people.student.id });
    refused(await people.outsider.rpc("report_content", reportArgs), 403);
    refused(await people.student.rpc("report_content", { p_reason: "x", p_post_id: postId }), 400);
    expect((await people.student.get("content_reports", { select: "id" })).data).toHaveLength(1);
    expect((await people.otherStudent.get("content_reports", { select: "id" })).data).toEqual([]); // not the reporter, not a moderator
    refused(await people.otherInstructor.rpc("moderate_post", { p_post_id: postId, p_action: "remove" }), 403);
    refused(await people.student.rpc("moderate_post", { p_post_id: postId, p_action: "remove" }), 403);
    expect((await people.instructor.rpc("moderate_post", { p_post_id: postId, p_action: "remove" })).data.is_removed).toBe(true);

    // A removed post disappears for the room, and its author cannot delete it to erase the report.
    expect((await people.student.get("discussion_posts", { select: "id", eq: { thread_id: threadId } })).data).toEqual([]);
    await untouched(await people.otherStudent.delete("discussion_posts", { eq: { id: postId } }), async () =>
      expect((await api.asService("GET", "content_reports", { select: "id" })).data).toHaveLength(1));
    refused(await people.otherStudent.rpc("resolve_report", { p_report_id: report.data.id, p_status: "dismissed" }), 403);
    refused(await people.instructor.rpc("resolve_report", { p_report_id: report.data.id, p_status: "removed" }), 400);
    expect((await people.instructor.rpc("resolve_report", { p_report_id: report.data.id, p_status: "resolved", p_note: "Removed the post" })).data.status).toBe("resolved");

    // Locking stops replies and edits; an author may edit only their own thread, briefly.
    expect((await people.instructor.rpc("moderate_thread", { p_thread_id: threadId, p_action: "lock" })).data.is_locked).toBe(true);
    refused(await people.student.insert("discussion_posts", { thread_id: threadId, body: "Still posting" }), 403);
    await untouched(await people.student.update("discussion_threads", { title: "Edited while locked" }, { eq: { id: threadId } }), async () =>
      expect((await api.asService("GET", "discussion_threads", { select: "title", eq: { id: threadId } })).data[0].title).toBe("How do I read a balance sheet?"));
    expect((await people.instructor.rpc("moderate_thread", { p_thread_id: threadId, p_action: "unlock" })).data.is_locked).toBe(false);
    expect((await people.student.update("discussion_threads", { title: "Reading a balance sheet" }, { eq: { id: threadId } })).data[0].title).toBe("Reading a balance sheet");
    await untouched(await people.otherStudent.update("discussion_threads", { title: "Someone else's thread" }, { eq: { id: threadId } }), async () =>
      expect((await api.asService("GET", "discussion_threads", { select: "title", eq: { id: threadId } })).data[0].title).toBe("Reading a balance sheet"));
  });
});

describe("mentorship", () => {
  it("offers one-on-one sessions to Premium students inside the mentor's availability", async () => {
    refused(await people.student.insert("mentor_profiles", { mentor_id: people.student.id, headline: "Self-appointed mentor" }), 403);
    const profile = await people.instructor.insert("mentor_profiles", { mentor_id: people.instructor.id, headline: "Chartered market analyst", specialties: ["Charting", "Risk"] });
    expect(profile.error).toBeNull();
    expect((await people.premium.get("mentor_profiles", { select: "mentor_id,headline" })).data[0]).toMatchObject({ mentor_id: people.instructor.id, headline: "Chartered market analyst" });
    // Open every day so the test does not depend on which weekday "three days from now" is.
    for (let weekday = 0; weekday < 7; weekday += 1) {
      expect((await people.instructor.insert("mentor_availability", { mentor_id: people.instructor.id, weekday, start_time: "08:00:00", end_time: "20:00:00" })).error).toBeNull();
    }

    // 11:00 UTC is noon in Lagos: inside the published window. 22:00 UTC is outside it.
    const slot = day(3, 11);
    const args = { p_mentor_id: people.instructor.id, p_starts_at: slot, p_topic: "Reviewing my first position-sizing plan" };
    refused(await people.student.rpc("request_mentorship", args), 403); // Standard package
    refused(await people.outsider.rpc("request_mentorship", args), 403);
    refused(await people.premium.rpc("request_mentorship", { ...args, p_topic: "a" }), 400);
    refused(await people.premium.rpc("request_mentorship", { ...args, p_starts_at: new Date(Date.now() + 3_600_000).toISOString() }), 400); // under two hours away
    refused(await people.premium.rpc("request_mentorship", { ...args, p_starts_at: day(3, 22) }), 400); // outside availability
    refused(await people.premium.rpc("request_mentorship", { ...args, p_mentor_id: people.otherInstructor.id }), 404); // not a mentor

    const booking = await people.premium.rpc("request_mentorship", { ...args, p_student_notes: "I want to go over my NGX watchlist." });
    expect(booking.error).toBeNull();
    expect(booking.data).toMatchObject({ mentor_id: people.instructor.id, student_id: people.premium.id, status: "confirmed", topic: args.p_topic });
    const room = (await people.instructor.get("class_sessions", { select: "room_kind,capacity,host_instructor_id,status", eq: { id: booking.data.room_session_id } })).data[0];
    expect(room).toEqual({ room_kind: "mentorship", capacity: 2, host_instructor_id: people.instructor.id, status: "scheduled" });
    expect(await notified(people.instructor, "New mentorship booking")).toBe(true);

    // The room and the record are private to the two people in it.
    expect((await people.student.get("mentorship_sessions", { select: "id" })).data).toEqual([]);
    expect((await people.student.get("class_sessions", { select: "id", eq: { id: booking.data.room_session_id } })).data).toEqual([]);
    refused(await people.student.insert("mentorship_sessions", { mentor_id: people.instructor.id, student_id: people.student.id, starts_at: slot, topic: "A session I booked myself" }), 403);

    // Nobody else can take the mentor at that minute; mentees cannot mark a session complete.
    const secondPremium = await api.signup("premium2@local.test", "Tunde Premium");
    await enrol(api, secondPremium.id, ids.cohort, ids.premium);
    refused(await secondPremium.rpc("request_mentorship", args), 400);
    refused(await people.premium.rpc("set_mentorship_status", { p_session_id: booking.data.id, p_status: "completed" }), 403);
    refused(await people.student.rpc("set_mentorship_status", { p_session_id: booking.data.id, p_status: "cancelled" }), 403);
    // A mentor limits how many sessions each student may book with them.
    expect((await people.instructor.update("mentor_profiles", { max_sessions_per_student: 1 }, { eq: { mentor_id: people.instructor.id } })).error).toBeNull();
    refused(await people.premium.rpc("request_mentorship", { ...args, p_starts_at: day(4, 11) }), 400);

    // Notes are the mentor's to write; the student reads them.
    refused(await people.premium.rpc("save_mentorship_notes", { p_session_id: booking.data.id, p_notes: "Notes the student wrote" }), 403);
    const notes = await people.instructor.rpc("save_mentorship_notes", { p_session_id: booking.data.id, p_notes: "Covered support and resistance on a live chart." });
    expect(notes.error).toBeNull();
    expect((await people.premium.get("mentorship_sessions", { select: "mentor_notes,status", eq: { id: booking.data.id } })).data[0].mentor_notes).toContain("support and resistance");

    // A student may cancel well ahead of time; that also closes the room.
    const secondBooking = await secondPremium.rpc("request_mentorship", { ...args, p_starts_at: day(5, 13) });
    expect(secondBooking.error).toBeNull();
    expect((await secondPremium.rpc("set_mentorship_status", { p_session_id: secondBooking.data.id, p_status: "cancelled", p_note: "Something came up" })).data.status).toBe("cancelled");
    expect((await api.asService("GET", "class_sessions", { select: "status", eq: { id: secondBooking.data.room_session_id } })).data[0].status).toBe("cancelled");
    expect(await notified(people.instructor, "Mentorship session cancelled")).toBe(true);
    expect((await people.instructor.rpc("set_mentorship_status", { p_session_id: booking.data.id, p_status: "completed" })).data.status).toBe("completed");
    refused(await people.instructor.rpc("set_mentorship_status", { p_session_id: booking.data.id, p_status: "no_show" }), 400); // already closed
  });
});

describe("personalised support", () => {
  it("routes support requests and guidance to exactly the right people", async () => {
    // Personalised support is a Premium benefit.
    refused(await people.student.insert("support_requests", { student_id: people.student.id, subject: "Help", body: "I am stuck on module 3." }), 403);
    const request = await people.premium.insert("support_requests", { student_id: people.premium.id, subject: "Stuck on position sizing", body: "I do not understand how to size a position.", category: "academic" });
    expect(request.error).toBeNull();
    const requestId = request.data[0].id;
    refused(await people.student.insert("support_requests", { student_id: people.premium.id, subject: "Not mine", body: "Filed by someone else" }), 403);
    refused(await people.premium.insert("support_requests", { student_id: people.premium.id, subject: "Already solved?", body: "Trying to skip the queue.", status: "resolved", resolution_note: "Nothing to see" }), 403);

    // The student, support staff and this cohort's instructor see it; nobody else does.
    expect((await people.premium.get("support_requests", { select: "id" })).data).toHaveLength(1);
    for (const actor of [people.student, people.finance, people.otherInstructor, people.outsider]) {
      expect((await actor.get("support_requests", { select: "id" })).data).toEqual([]);
    }
    expect((await people.support.get("support_requests", { select: "id" })).data).toHaveLength(1);

    // Students may only close their own request; handlers are support staff and the cohort's instructors.
    refused(await people.premium.rpc("set_support_request_status", { p_request_id: requestId, p_status: "in_progress" }), 403);
    refused(await people.otherInstructor.rpc("set_support_request_status", { p_request_id: requestId, p_status: "resolved" }), 403);
    refused(await people.finance.rpc("set_support_request_status", { p_request_id: requestId, p_status: "resolved" }), 403);
    refused(await people.finance.rpc("assign_support_request", { p_request_id: requestId, p_assignee_id: people.support.id }), 403);
    refused(await people.support.rpc("assign_support_request", { p_request_id: requestId, p_assignee_id: people.finance.id }), 400);
    expect((await people.support.rpc("assign_support_request", { p_request_id: requestId, p_assignee_id: people.support.id })).data)
      .toMatchObject({ assigned_to: people.support.id, status: "in_progress" });

    // Internal notes stay internal: the student and the instructor never see them.
    expect((await people.support.insert("support_replies", { request_id: requestId, body: "Second similar report this week.", is_internal_note: true })).error).toBeNull();
    expect((await people.support.get("support_replies", { select: "id" })).data).toHaveLength(1);
    expect((await people.premium.get("support_replies", { select: "id" })).data).toEqual([]);
    expect((await people.instructor.get("support_replies", { select: "id" })).data).toEqual([]);
    expect((await people.support.insert("support_replies", { request_id: requestId, body: "Booked a call for Thursday." })).error).toBeNull();
    expect((await people.premium.get("support_replies", { select: "body,is_internal_note" })).data).toEqual([{ body: "Booked a call for Thursday.", is_internal_note: false }]);
    expect((await people.instructor.rpc("set_support_request_status", { p_request_id: requestId, p_status: "resolved", p_resolution_note: "Resolved on the call." })).data.status).toBe("resolved");
    expect(await notified(people.premium, "Your support request was resolved")).toBe(true);

    // Instructors guide the students in their own cohorts; students acknowledge and cannot rewrite advice.
    const guidance = { student_id: people.premium.id, instructor_id: people.instructor.id, kind: "review_session", title: "Re-watch the candlestick lesson", body: "Then redo the chart exercise.", due_at: day(7, 9) };
    refused(await people.otherInstructor.insert("guidance_items", { ...guidance, instructor_id: people.otherInstructor.id }), 403);
    const item = await people.instructor.insert("guidance_items", guidance);
    expect(item.error).toBeNull();
    expect((await people.student.get("guidance_items", { select: "id" })).data).toEqual([]);
    expect((await people.premium.get("guidance_items", { select: "title,instructor_id" })).data[0]).toEqual({ title: "Re-watch the candlestick lesson", instructor_id: people.instructor.id });
    expect((await people.premium.update("guidance_items", { status: "acknowledged" }, { eq: { id: item.data[0].id } })).data[0].status).toBe("acknowledged");
    refused(await people.premium.update("guidance_items", { title: "Advice the student rewrote" }, { eq: { id: item.data[0].id } }), 403);
  });
});
