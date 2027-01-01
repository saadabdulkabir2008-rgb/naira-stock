import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestApi, ANON, createPeople, enrol, publishCurriculum, refused, seedIds, untouched } from "../helpers/api";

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
});

afterAll(async () => {
  await api.close();
});

const fill = (text: string) => `${text} `.repeat(6).trim(); // comfortably over the 40-character minimum
const SECTIONS = {
  investment_research: fill("I researched Dangote Cement and Procter & Gamble, reading three years of annual reports."),
  fundamental_analysis: fill("I compared revenue growth, margins, debt levels and returns on equity for both companies."),
  technical_analysis: fill("I marked support and resistance on the daily chart and identified the prevailing trend."),
  portfolio_construction: fill("I split the portfolio across sectors and explained the weight given to each holding."),
  risk_management: fill("I set a position size limit, a stop for every trade and a rule for the maximum portfolio drawdown."),
  investment_rationale: fill("I explained why each holding earns its place and what would make me sell it."),
};
const inDays = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const titles = async (client: any) => (await client.get("notifications", { select: "title" })).data.map((row: any) => row.title);

/** One ended 15-minute class in which `attendees` stayed long enough to be marked present. */
async function holdClass(attendees: any[]) {
  const session = (await people.admin.insert("class_sessions", {
    cohort_id: ids.cohort, host_instructor_id: people.instructor.id, title: "Class for the record",
    starts_at: new Date(Date.now() + 3_600_000).toISOString(), duration_minutes: 15,
  })).data[0];
  expect((await people.admin.rpc("set_session_status", { p_session_id: session.id, p_status: "live" })).error).toBeNull();
  for (const attendee of attendees) {
    expect((await attendee.rpc("record_attendance", { p_session_id: session.id, p_action: "join" })).error).toBeNull();
  }
  // Nine minutes cannot be waited for in a test: set the server's counters to what nine minutes of heartbeats produce.
  await api.sql("update public.class_attendance set attended_seconds = 600, last_heartbeat_at = now() where session_id = $1", [session.id]);
  expect((await people.admin.rpc("set_session_status", { p_session_id: session.id, p_status: "ended" })).error).toBeNull();
}

describe("capstone and certificates", () => {
  it("starts with an empty registry: no student, certificate or internship is invented", async () => {
    expect((await api.asService("GET", "certificates", { select: "id" })).data).toEqual([]);
    expect((await api.asService("GET", "internship_opportunities", { select: "id" })).data).toEqual([]);
    expect((await api.asService("GET", "internships", { select: "id" })).data).toEqual([]);
    refused(await api.asAnon("GET", "certificates", {}), 403);
  });

  it("issues a certificate only after real attendance, grades and an approved capstone", async () => {
    const student = people.student;
    const eligibility = (actor: any, studentId = student.id) => actor.rpc("certificate_eligibility", { p_student_id: studentId, p_cohort_id: ids.cohort });
    refused(await people.instructor.rpc("issue_certificate", { p_student_id: student.id, p_cohort_id: ids.cohort }), 403);
    refused(await people.finance.rpc("issue_certificate", { p_student_id: student.id, p_cohort_id: ids.cohort }), 403);
    refused(await people.admin.rpc("issue_certificate", { p_student_id: student.id, p_cohort_id: ids.cohort }), 400);

    // Every requirement is read from records the student cannot write.
    const start = await eligibility(student);
    expect(start.data).toMatchObject({ eligible: false, attendance_percent: 100, graduation_score: null, capstone_status: "draft" });
    expect(start.data.reasons).toEqual(["No graded work yet", "Capstone portfolio project is not approved"]);
    refused(await eligibility(people.otherStudent), 403); // someone else's record
    refused(await people.otherInstructor.rpc("attendance_percent", { p_student_id: student.id, p_cohort_id: ids.cohort }), 403);
    refused(await people.otherInstructor.rpc("graduation_score", { p_student_id: student.id, p_cohort_id: ids.cohort }), 403);
    refused(await people.otherStudent.rpc("graduation_score", { p_student_id: student.id, p_cohort_id: ids.cohort }), 403);
    expect((await people.instructor.rpc("graduation_score", { p_student_id: student.id, p_cohort_id: ids.cohort })).data).toBeNull();

    // Graded work: one assignment marked by the instructor and one quiz marked on the server.
    const assignment = (await people.instructor.insert("assignments", { cohort_id: ids.cohort, title: "Company analysis", max_score: 100 })).data[0];
    const submission = (await student.insert("submissions", { assignment_id: assignment.id, body: "My analysis" })).data[0];
    expect((await people.instructor.rpc("grade_submission", { p_submission_id: submission.id, p_score: 85, p_feedback: "Thorough." })).error).toBeNull();
    const assessment = (await people.instructor.insert("assessments", { cohort_id: ids.cohort, title: "Final quiz", pass_mark: 60 })).data[0];
    const question = (await people.instructor.insert("assessment_questions", {
      assessment_id: assessment.id, prompt: "A stop order is used to…", options: ["Limit a loss", "Guarantee a profit"],
    })).data[0];
    expect((await people.instructor.insert("assessment_answer_keys", { question_id: question.id, answer_index: 0 })).error).toBeNull();
    const attempt = await student.rpc("start_assessment", { p_assessment_id: assessment.id });
    expect((await student.rpc("complete_assessment_attempt", { p_attempt_id: attempt.data.id, p_answers: { [question.id]: 0 } })).data).toMatchObject({ score: 100, passed: true });
    expect((await people.instructor.rpc("graduation_score", { p_student_id: student.id, p_cohort_id: ids.cohort })).data).toBe(92.5);
    expect((await eligibility(student)).data.reasons).toEqual(["Capstone portfolio project is not approved"]);

    // Attendance is counted from held classes: two of three is below the 70% requirement, three of four is not.
    await holdClass([student]);
    await holdClass([student]);
    await holdClass([]);
    expect(await eligibility(student)).toMatchObject({ error: null, data: { eligible: false, attendance_percent: 66.67 } });
    await holdClass([student]);
    expect(await eligibility(student)).toMatchObject({ error: null, data: { eligible: false, attendance_percent: 75 } });

    // The capstone: six sections written by the student and approved by the assigned reviewer.
    const capstone = (await student.insert("capstone_projects", { cohort_id: ids.cohort, title: "My first live portfolio" })).data[0];
    const submit = () => student.rpc("submit_capstone", { p_capstone_id: capstone.id });
    refused(await submit(), 400);
    expect((await submit()).error!.message).toContain("investment_research");
    refused(await student.insert("capstone_projects", { cohort_id: ids.cohort, student_id: people.otherStudent.id }), 403);
    refused(await student.insert("capstone_projects", { cohort_id: ids.cohort, status: "approved", score: 100 }), 403);
    expect((await student.update("capstone_projects", { sections: SECTIONS }, { eq: { id: capstone.id } })).error).toBeNull();
    refused(await student.update("capstone_projects", { status: "approved", score: 100 }, { eq: { id: capstone.id } }), 403);
    expect((await people.otherStudent.get("capstone_projects", { select: "id" })).data).toEqual([]);
    expect((await people.otherInstructor.get("capstone_projects", { select: "id" })).data).toEqual([]);

    expect((await submit()).data.status).toBe("submitted");
    refused(await submit(), 400); // already submitted
    const titleStays = async () => expect((await api.asService("GET", "capstone_projects", { select: "title", eq: { id: capstone.id } })).data[0].title).toBe("My first live portfolio");
    await untouched(await student.update("capstone_projects", { title: "Changed after submitting" }, { eq: { id: capstone.id } }), titleStays);
    const review = (actor: any, decision: string, feedback: string, score: number | null = null) =>
      actor.rpc("review_capstone", { p_capstone_id: capstone.id, p_decision: decision, p_feedback: feedback, p_score: score });
    refused(await review(student, "approve", "Approved by myself", 100), 403);
    refused(await review(people.otherInstructor, "approve", "Not my student", 90), 403);
    refused(await review(people.instructor, "approve", "Good work"), 400); // an approval needs a score
    refused(await review(people.instructor, "approve", "Good work", 150), 400);
    refused(await review(people.instructor, "approve", "", 90), 400); // and written feedback
    expect((await review(people.instructor, "request_revision", "Tighten the risk section.")).data.status).toBe("revision_required");
    expect(await titles(student)).toContain("Your capstone needs revision");
    // After revision the student may edit and resubmit; the reviewer then approves.
    expect((await student.update("capstone_projects", { sections: { ...SECTIONS, risk_management: fill("Revised: each position is capped at ten percent of the portfolio.") } }, { eq: { id: capstone.id } })).error).toBeNull();
    expect((await submit()).data.status).toBe("submitted");
    const approved = await review(people.instructor, "approve", "A well-reasoned portfolio. Well done.", 90);
    expect(approved.data).toMatchObject({ status: "approved", score: 90, reviewed_by: people.instructor.id });
    refused(await review(people.instructor, "approve", "Once is enough", 95), 400);
    expect(await eligibility(student)).toMatchObject({ error: null, data: { eligible: true, reasons: [], attendance_percent: 75, graduation_score: 92.5, capstone_status: "approved" } });

    // Issuing is a management action with a unique, verifiable number.
    const issued = await people.admin.rpc("issue_certificate", { p_student_id: student.id, p_cohort_id: ids.cohort });
    expect(issued.error).toBeNull();
    expect(issued.data).toMatchObject({ recipient_name: "Ada Standard", status: "issued", final_score: 92.5, issued_by: people.admin.id });
    expect(issued.data.certificate_number).toMatch(/^NSA-\d{4}-\d{6}$/);
    const number: string = issued.data.certificate_number;
    refused(await people.admin.rpc("issue_certificate", { p_student_id: student.id, p_cohort_id: ids.cohort }), 400); // one live certificate each
    expect((await people.student.get("certificates", { select: "certificate_number" })).data).toEqual([{ certificate_number: number }]);
    expect((await people.otherStudent.get("certificates", { select: "id" })).data).toEqual([]);
    refused(await student.update("certificates", { final_score: 100 }, { eq: { id: issued.data.id } }), 403);
    refused(await student.insert("certificates", { student_id: student.id, programme_id: ids.programme, cohort_id: ids.cohort, certificate_number: "NSA-FAKE-000001", recipient_name: "Ada Standard" }), 403);
    expect(await titles(student)).toContain("Your certificate has been issued");

    // Public verification works for anyone, reveals only what a verifier needs, and tolerates sloppy input.
    const verified = await api.rpc(ANON, "verify_certificate", { p_certificate_number: `  ${number.toLowerCase()} ` });
    expect(verified.data).toMatchObject({ found: true, valid: true, certificate_number: number, recipient_name: "Ada Standard", status: "issued" });
    expect(Object.keys(verified.data).sort()).toEqual(["certificate_number", "cohort_name", "found", "issue_date", "programme_title", "recipient_name", "status", "valid"]);
    expect(await api.rpc(ANON, "verify_certificate", { p_certificate_number: "NSA-2026-000000" })).toMatchObject({ error: null, data: { found: false } });

    // Revocation needs a reason, flips the public answer, and is audited.
    refused(await people.instructor.rpc("revoke_certificate", { p_certificate_id: issued.data.id, p_reason: "Academic misconduct" }), 403);
    refused(await people.admin.rpc("revoke_certificate", { p_certificate_id: issued.data.id, p_reason: "" }), 400);
    expect((await people.admin.rpc("revoke_certificate", { p_certificate_id: issued.data.id, p_reason: "Portfolio found to be plagiarised after review." })).data.status).toBe("revoked");
    expect(await api.rpc(ANON, "verify_certificate", { p_certificate_number: number })).toMatchObject({ error: null, data: { found: true, valid: false, status: "revoked" } });
    expect(await titles(student)).toContain("Your certificate was revoked");
    const audit = await people.ceo.get("audit_logs", { select: "action,actor_id,resource_id", eq: { resource_id: issued.data.id } });
    expect(audit.data.map((row: any) => row.action)).toEqual(["certificate.issued", "certificate.revoked"]);
    expect(audit.data.every((row: any) => row.actor_id === people.admin.id)).toBe(true);

    // A revoked certificate can be replaced by a new one with a new number.
    const reissued = await people.admin.rpc("issue_certificate", { p_student_id: student.id, p_cohort_id: ids.cohort });
    expect(reissued.error).toBeNull();
    expect(reissued.data.certificate_number).not.toBe(number);
  });
});

describe("internships", () => {
  it("runs the internship as a managed process, never an automatic promise", async () => {
    // Only management publishes opportunities, and only open ones are visible to students.
    refused(await people.instructor.insert("internship_opportunities", { title: "A role nobody approved" }), 403);
    const draft = (await people.admin.insert("internship_opportunities", { title: "Research Analyst Intern", organisation: "NairaStock Academy" })).data[0];
    expect((await people.student.get("internship_opportunities", { select: "id" })).data).toEqual([]);
    const opens = { p_opportunity_id: draft.id };
    const publish = await people.admin.update("internship_opportunities", { status: "open", description: "A competitive placement for top graduates.", closes_at: new Date(Date.now() + 30 * 86_400_000).toISOString() }, { eq: { id: draft.id } });
    expect(publish.error).toBeNull();
    expect((await people.student.get("internship_opportunities", { select: "title,organisation" })).data)
      .toEqual([{ title: "Research Analyst Intern", organisation: "NairaStock Academy" }]);

    // Eligibility is computed from the student's own record and explained in plain words.
    const check = (actor: any) => actor.rpc("internship_eligibility", opens);
    refused(await people.outsider.rpc("internship_eligibility", { p_opportunity_id: "00000000-0000-0000-0000-000000000000" }), 404);
    const notYet = await check(people.otherStudent);
    expect(notYet.data).toMatchObject({ eligible: false, certified: false });
    expect(notYet.data.reasons.join(" | ")).toContain("verifiable programme certificate is required");
    refused(await people.otherStudent.rpc("apply_for_internship", { ...opens, p_statement: "I would like to apply for this position, please." }), 400);

    const applicant = people.student; // holds an issued certificate
    expect(await check(applicant)).toMatchObject({ error: null, data: { eligible: true, certified: true } });
    refused(await applicant.rpc("apply_for_internship", { ...opens, p_statement: "too short" }), 400);
    const application = await applicant.rpc("apply_for_internship", { ...opens, p_statement: "I want to build on the capstone research I completed on the programme." });
    expect(application.data).toMatchObject({ status: "submitted", student_id: applicant.id });
    const applicationId = application.data.id;
    refused(await applicant.rpc("apply_for_internship", { ...opens, p_statement: "Applying a second time for the same role." }), 400); // one live application

    // Applications are private to their author and are reviewed by management only.
    expect((await people.otherStudent.get("internship_applications", { select: "id" })).data).toEqual([]);
    refused(await people.instructor.rpc("review_internship_application", { p_application_id: applicationId, p_status: "shortlisted" }), 403);
    refused(await applicant.rpc("review_internship_application", { p_application_id: applicationId, p_status: "offered" }), 403);
    refused(await people.admin.rpc("review_internship_application", { p_application_id: applicationId, p_status: "accepted" }), 400); // acceptance follows a placement
    expect((await people.admin.rpc("review_internship_application", { p_application_id: applicationId, p_status: "shortlisted", p_note: "Strong capstone." })).data.status).toBe("shortlisted");
    expect(await titles(applicant)).toContain("Update on your internship application");

    // An interview is scheduled by management for a future time.
    const interviewArgs = { p_application_id: applicationId, p_starts_at: new Date(Date.now() + 5 * 86_400_000).toISOString(), p_duration_minutes: 45, p_mode: "online", p_location_or_link: "https://meet.example.com/call" };
    refused(await people.instructor.rpc("schedule_interview", interviewArgs), 403);
    refused(await people.admin.rpc("schedule_interview", { ...interviewArgs, p_starts_at: "2020-01-01T09:00:00Z" }), 400);
    refused(await people.admin.rpc("schedule_interview", { ...interviewArgs, p_duration_minutes: 300 }), 400);
    const scheduled = await people.admin.rpc("schedule_interview", interviewArgs);
    expect(scheduled.error, scheduled.error?.message).toBeNull();
    expect(scheduled.data).toMatchObject({ status: "scheduled", duration_minutes: 45, mode: "online" });
    expect((await applicant.get("internship_applications", { select: "status" })).data[0].status).toBe("interview_scheduled");
    expect((await applicant.get("internship_interviews", { select: "duration_minutes,location_or_link" })).data[0]).toEqual({ duration_minutes: 45, location_or_link: "https://meet.example.com/call" });
    expect((await people.otherStudent.get("internship_interviews", { select: "id" })).data).toEqual([]);
    expect(await titles(applicant)).toContain("Interview scheduled");

    // Withdrawing closes the application; applying again reopens the same record.
    expect((await applicant.rpc("withdraw_internship_application", { p_application_id: applicationId })).data.status).toBe("withdrawn");
    refused(await people.otherStudent.rpc("withdraw_internship_application", { p_application_id: applicationId }), 404);
    const placementArgs = { p_application_id: applicationId, p_mentor_id: people.instructor.id, p_supervisor_id: people.admin.id, p_start_date: inDays(14), p_end_date: inDays(70) };
    refused(await people.admin.rpc("start_internship", placementArgs), 400); // a withdrawn application cannot be placed
    const again = await applicant.rpc("apply_for_internship", { ...opens, p_statement: "I remain very interested and have updated my research notes." });
    expect(again.data).toMatchObject({ id: applicationId, status: "submitted" });

    // Placement: management starts it, and the mentor must be teaching or management staff.
    refused(await people.instructor.rpc("start_internship", placementArgs), 403);
    refused(await people.admin.rpc("start_internship", { ...placementArgs, p_mentor_id: people.finance.id }), 400);
    refused(await people.admin.rpc("start_internship", { ...placementArgs, p_end_date: inDays(7) }), 400); // ends before it starts
    const placement = await people.admin.rpc("start_internship", placementArgs);
    expect(placement.data).toMatchObject({ status: "active", student_id: applicant.id, mentor_id: people.instructor.id, supervisor_id: people.admin.id });
    const internshipId = placement.data.id;
    expect((await applicant.get("internship_applications", { select: "status" })).data[0].status).toBe("accepted");
    refused(await applicant.rpc("withdraw_internship_application", { p_application_id: applicationId }), 400); // an accepted place is not withdrawable here
    expect(await titles(applicant)).toContain("Internship placement");

    // Reviews come from the assigned mentor or supervisor.
    const reviewArgs = { p_internship_id: internshipId, p_kind: "progress", p_feedback: "Strong research notes." };
    refused(await people.otherInstructor.rpc("review_internship", reviewArgs), 403);
    refused(await applicant.rpc("review_internship", reviewArgs), 403);
    refused(await people.instructor.rpc("review_internship", { ...reviewArgs, p_rating: 9 }), 400);
    refused(await people.instructor.rpc("review_internship", { ...reviewArgs, p_feedback: "" }), 400);
    expect((await people.instructor.rpc("review_internship", { ...reviewArgs, p_rating: 4 })).data).toMatchObject({ kind: "progress", reviewer_id: people.instructor.id, rating: 4 });
    expect((await applicant.get("internships", { select: "status,mentor_id" })).data[0]).toEqual({ status: "active", mentor_id: people.instructor.id });
    expect((await applicant.get("internship_reviews", { select: "kind,rating" })).data).toEqual([{ kind: "progress", rating: 4 }]);
    expect((await people.otherStudent.get("internships", { select: "id" })).data).toEqual([]);
    expect((await people.otherStudent.get("internship_reviews", { select: "id" })).data).toEqual([]);
    // A final review completes the placement.
    expect((await people.instructor.rpc("review_internship", { p_internship_id: internshipId, p_kind: "final", p_feedback: "Completed the research brief to a high standard.", p_rating: 5 })).data.kind).toBe("final");
    expect((await applicant.get("internships", { select: "status" })).data[0].status).toBe("completed");

    // Only management can terminate or withdraw a placement, and it is audited.
    refused(await people.instructor.rpc("close_internship", { p_internship_id: internshipId, p_status: "terminated", p_evaluation: "Ended early." }), 403);
    refused(await people.admin.rpc("close_internship", { p_internship_id: internshipId, p_status: "paused", p_evaluation: "On hold." }), 400);
    expect((await people.admin.rpc("close_internship", { p_internship_id: internshipId, p_status: "terminated", p_evaluation: "Placement ended early." })).data.status).toBe("terminated");
    const audit = await people.ceo.get("audit_logs", { select: "action,actor_id", eq: { action: "internship.started" } });
    expect(audit.data).toEqual([{ action: "internship.started", actor_id: people.admin.id }]);
  });
});
