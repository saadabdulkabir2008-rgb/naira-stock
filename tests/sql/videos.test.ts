import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestApi, createPeople, enrol, publishCurriculum, refused, seedIds, untouched } from "../helpers/api";

let api: TestApi;
let people: Awaited<ReturnType<typeof createPeople>>;
let ids: Awaited<ReturnType<typeof seedIds>>;
let lesson: string;

beforeAll(async () => {
  api = await TestApi.create();
  people = await createPeople(api);
  ids = await seedIds(api);
  await publishCurriculum(api, ids.cohort, people.instructor.id);
  await enrol(api, people.student.id, ids.cohort, ids.standard);
  await enrol(api, people.otherStudent.id, ids.cohort, ids.standard);
  await enrol(api, people.premium.id, ids.cohort, ids.premium);
  lesson = (await people.student.get("lessons", { select: "id", order: [["order_index", "asc"]], limit: 1 })).data[0].id;
});

afterAll(async () => {
  await api.close();
});

/** What the upload service does once it has checked the file in private storage. */
const verifiedUpload = (fields: Record<string, unknown>) =>
  api.asService("POST", "videos", {}, { lesson_id: lesson, storage_key: `videos/${Math.random().toString(36).slice(2)}.mp4`, content_type: "video/mp4", processing_status: "ready", ...fields });

describe("lesson videos", () => {
  it("publishes a video only after the server has verified the uploaded file", async () => {
    const draft = { lesson_id: lesson, title: "Reading a candlestick chart", storage_key: "videos/candlesticks.mp4", content_type: "video/mp4" };
    refused(await people.instructor.insert("videos", draft), 403);
    refused(await people.student.insert("videos", draft), 403);

    // An upload begins as an unverified draft that nobody can watch.
    const video = await people.admin.insert("videos", draft);
    expect(video.error).toBeNull();
    expect(video.data[0]).toMatchObject({ status: "draft", processing_status: "awaiting_upload", created_by: people.admin.id });
    const id = video.data[0].id;
    expect((await people.student.get("videos", { select: "id" })).data).toEqual([]);
    expect((await people.admin.update("videos", { status: "published" }, { eq: { id } })).error!.status).toBe(400); // not verified yet
    expect((await people.admin.update("videos", { status: "scheduled", publish_at: new Date(Date.now() + 86_400_000).toISOString() }, { eq: { id } })).error!.status).toBe(400);
    expect((await people.student.get("videos", { select: "id", eq: { id } })).data).toEqual([]);

    // Marking an upload "ready" is reserved for the server-side verification service. No
    // account can do it by hand, not even the CEO's.
    refused(await people.admin.update("videos", { processing_status: "ready" }, { eq: { id } }), 403);
    refused(await people.ceo.update("videos", { processing_status: "ready" }, { eq: { id } }), 403);
    refused(await people.admin.insert("videos", { ...draft, processing_status: "ready", status: "published" }), 403);
    expect((await people.admin.get("videos", { select: "processing_status", eq: { id } })).data[0].processing_status).toBe("awaiting_upload");

    expect((await api.asService("PATCH", "videos", { eq: { id } }, { processing_status: "verifying" })).error).toBeNull();
    expect((await api.asService("PATCH", "videos", { eq: { id } }, { processing_status: "ready", file_size: 48_200_000, duration_seconds: 612 })).error).toBeNull();
    // Verified but unpublished is still invisible to students.
    expect((await people.student.get("videos", { select: "id", eq: { id } })).data).toEqual([]);
    refused(await people.student.insert("video_progress", { video_id: id, position_seconds: 30 }), 403);

    // Management publishes. The programme's instructors can see it; enrolled students can watch it.
    expect((await people.admin.update("videos", { status: "published" }, { eq: { id } })).error).toBeNull();
    expect((await people.student.get("videos", { select: "status,processing_status", eq: { id } })).data[0]).toEqual({ status: "published", processing_status: "ready" });
    expect((await people.instructor.get("videos", { select: "id", eq: { id } })).data).toHaveLength(1);
    expect((await people.otherInstructor.get("videos", { select: "id" })).data).toEqual([]);
    expect((await people.outsider.get("videos", { select: "id" })).data).toEqual([]);
    expect((await api.asAnon("GET", "videos", {})).error!.status).toBe(403);
    // Neither students nor instructors can edit the video library.
    const titleStays = async () => expect((await api.asService("GET", "videos", { select: "title", eq: { id } })).data[0].title).toBe("Reading a candlestick chart");
    await untouched(await people.student.update("videos", { title: "Renamed by a student" }, { eq: { id } }), titleStays);
    await untouched(await people.instructor.update("videos", { title: "Renamed by an instructor" }, { eq: { id } }), titleStays);
    await untouched(await people.instructor.delete("videos", { eq: { id } }), titleStays);

    // Unpublishing withdraws access at once.
    expect((await people.admin.update("videos", { status: "unpublished" }, { eq: { id } })).error).toBeNull();
    expect((await people.student.get("videos", { select: "id", eq: { id } })).data).toEqual([]);
    expect((await people.admin.update("videos", { status: "published" }, { eq: { id } })).error).toBeNull();
  });

  it("takes a scheduled video live at its time and keeps Premium videos to Premium students", async () => {
    // A scheduled video is invisible until its publication time, and live from then on.
    const scheduled = (await verifiedUpload({ title: "Next week's lesson", status: "scheduled", publish_at: new Date(Date.now() + 86_400_000).toISOString() })).data[0];
    expect((await people.student.get("videos", { select: "id", eq: { id: scheduled.id } })).data).toEqual([]);
    expect((await people.student.rpc("is_video_live", { p_video_id: scheduled.id })).data).toBe(false);
    expect((await people.admin.update("videos", { publish_at: new Date(Date.now() - 60_000).toISOString() }, { eq: { id: scheduled.id } })).error).toBeNull();
    expect((await people.student.rpc("is_video_live", { p_video_id: scheduled.id })).data).toBe(true);
    expect((await people.student.get("videos", { select: "id", eq: { id: scheduled.id } })).data).toHaveLength(1);

    // A Premium-only video is a Premium benefit.
    const premiumOnly = (await verifiedUpload({ title: "Premium masterclass", status: "published", is_premium_only: true })).data[0];
    expect((await people.premium.get("videos", { select: "id", eq: { id: premiumOnly.id } })).data).toHaveLength(1);
    expect((await people.student.get("videos", { select: "id", eq: { id: premiumOnly.id } })).data).toEqual([]);
    expect((await people.premium.rpc("can_view_video", { p_video_id: premiumOnly.id })).data).toBe(true);
    expect((await people.student.rpc("can_view_video", { p_video_id: premiumOnly.id })).data).toBe(false);
    expect((await people.outsider.rpc("can_view_video", { p_video_id: premiumOnly.id })).data).toBe(false);

    // A video attached to one cohort is for that cohort's students only.
    const otherCohort = (await people.admin.insert("cohorts", { programme_id: ids.programme, name: "Cohort 3", is_published: false })).data[0].id;
    const restricted = (await verifiedUpload({ title: "For another cohort", status: "published", cohort_id: otherCohort })).data[0];
    expect((await people.student.get("videos", { select: "id", eq: { id: restricted.id } })).data).toEqual([]);
    expect((await people.premium.rpc("can_view_video", { p_video_id: restricted.id })).data).toBe(false);

    // A storage key is a plain path inside the private bucket: no traversal, no address, no capitals.
    for (const storage_key of ["../secret.mp4", "https://cdn.example.org/clip.mp4", "Videos/Clip.MP4", "videos/clip.mp4?download=1"]) {
      expect((await api.asService("POST", "videos", {}, { lesson_id: lesson, title: "Bad key", storage_key })).error!.status, storage_key).toBe(400);
    }
    expect((await api.asService("POST", "videos", {}, { lesson_id: lesson, title: "Wrong type", storage_key: "videos/clip.avi", content_type: "video/avi" })).error!.status).toBe(400);
  });

  it("tracks each student's own progress and completes a lesson only when all its videos are finished", async () => {
    const watchable = (await people.student.get("videos", { select: "id", eq: { lesson_id: lesson, is_premium_only: false } })).data.map((row: any) => row.id);
    expect(watchable).toHaveLength(2); // the first video and the scheduled one
    const [first, second] = watchable;

    // A lesson with two videos is incomplete after the first one and complete after the second.
    const completed = async (client: any) =>
      (await client.get("lesson_progress", { select: "is_completed", eq: { lesson_id: lesson } })).data.some((row: any) => row.is_completed);
    expect((await people.otherStudent.insert("video_progress", { video_id: first, completed: true, duration_seconds: 612 })).error).toBeNull();
    expect(await completed(people.otherStudent)).toBe(false); // one of two finished
    expect((await people.otherStudent.insert("video_progress", { video_id: second, completed: true })).error).toBeNull();
    expect(await completed(people.otherStudent)).toBe(true);

    expect((await people.student.insert("video_progress", { video_id: first, position_seconds: 305.5, duration_seconds: 612, notes: "Replay the hammer candle.", view_count: 1 })).error).toBeNull();
    expect((await people.student.update("video_progress", { position_seconds: 612, completed: true, bookmarked: true, view_count: 4 }, { eq: { video_id: first } })).error).toBeNull();
    expect((await people.student.get("video_progress", { select: "position_seconds,completed,bookmarked,notes,view_count", eq: { video_id: first } })).data[0])
      .toEqual({ position_seconds: 612, completed: true, bookmarked: true, notes: "Replay the hammer candle.", view_count: 4 });
    expect(await completed(people.student)).toBe(false); // one of two finished

    // Progress is private to its owner and the cohort's instructors.
    expect((await people.instructor.get("video_progress", { select: "student_id,video_id,completed", eq: { video_id: first } })).data.map((row: any) => row.student_id).sort())
      .toEqual([people.otherStudent.id, people.student.id].sort());
    expect((await people.otherStudent.get("video_progress", { select: "student_id", eq: { video_id: first } })).data).toEqual([{ student_id: people.otherStudent.id }]); // only their own row
    for (const outsider of [people.premium, people.otherInstructor, people.outsider]) {
      expect((await outsider.get("video_progress", { select: "student_id" })).data).toEqual([]);
    }
    refused(await people.student.insert("video_progress", { video_id: lesson, student_id: people.otherStudent.id, completed: true }), 403); // not a video, and not their record
    refused(await people.student.update("video_progress", { student_id: people.otherStudent.id }, { eq: { video_id: first } }), 403);
  });
});
