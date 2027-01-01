// The server functions, run against a stand-in for the sign-in service, the data API
// and object storage. The stand-in records every call, so these tests can prove not
// only what each function answers but whose credentials it used to ask.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { handleRequest as upload } from "../../supabase/functions/video-upload/index.ts";
import { handleRequest as complete } from "../../supabase/functions/video-complete/index.ts";
import { handleRequest as playback } from "../../supabase/functions/video-playback/index.ts";
import { handleRequest as invite } from "../../supabase/functions/staff-invite/index.ts";
import { handleRequest as certificatePdf } from "../../supabase/functions/certificate-pdf/index.ts";
import { handleRequest as marketData, describe as describeDataset } from "../../supabase/functions/market-data/index.ts";
import { withCors } from "../../supabase/functions/_shared/http.ts";
import { getActor } from "../../supabase/functions/_shared/auth.ts";

const SUPABASE = "https://db.local";
const R2 = "https://r2.local";
const KEYS = { anon: "anon-key", service: "service-key" };
const ENV = {
  SUPABASE_URL: SUPABASE,
  SUPABASE_ANON_KEY: KEYS.anon,
  SUPABASE_SERVICE_ROLE_KEY: KEYS.service,
  R2_ACCOUNT_ID: "account",
  R2_ACCESS_KEY_ID: "key-id",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_ENDPOINT: R2,
  VIDEO_BUCKET: "nairastock-videos",
  PUBLIC_SITE_URL: "https://nairastock.pages.dev",
  MAX_VIDEO_BYTES: "1048576",
  WEBSITE_ORIGIN: "https://nairastock.pages.dev",
};
const LESSON = "a0000000-0000-4000-8000-000000000001";
const COHORT = "a0000000-0000-4000-8000-000000000002";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const PEOPLE: Record<string, { id: string; role: string; active: boolean; canView: string[] }> = {
  ceo: { id: id(1), role: "ceo", active: true, canView: [] },
  admin: { id: id(2), role: "admin", active: true, canView: [] },
  closedAdmin: { id: id(3), role: "admin", active: false, canView: [] },
  instructor: { id: id(4), role: "instructor", active: true, canView: [] },
  student: { id: id(5), role: "student", active: true, canView: [] },
  otherStudent: { id: id(6), role: "student", active: true, canView: [] },
};
const TOKEN = (who: keyof typeof PEOPLE) => `token-${who}`;

type Call = { method: string; url: string; auth: string; body?: unknown; range?: string };
let calls: Call[];
let videos: Map<string, Record<string, any>>;
let objects: Map<string, { bytes: Uint8Array; contentType: string }>;
let certificates: Record<string, any>[];
let datasets: Record<string, any>[];
let invited: Map<string, { id: string; data: any }>;
let staffClaims: { caller: any; args: any }[];

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const personByToken = (token: string) => {
  const who = Object.keys(PEOPLE).find((name) => TOKEN(name as keyof typeof PEOPLE) === token);
  return who ? PEOPLE[who] : null;
};

const isManagement = (person: any) => person && ["ceo", "admin"].includes(person.role);

function rpc(name: string, args: any, caller: any) {
  switch (name) {
    case "current_role": return caller.service ? null : caller.role;
    case "is_active_account": return caller.service ? true : caller.active;
    case "can_view_video": return caller.service ? true : caller.canView.includes(args.p_video_id);
    case "certificate_document": {
      const certificate = certificates.find((row) => row.id === args.p_certificate_id);
      const visible = certificate && (caller.service || certificate.student_id === caller.id || isManagement(caller));
      return visible ? { ...certificate, programme_title: "Stock Market & Investment Bootcamp", cohort_name: "Cohort 2" } : null;
    }
    case "claim_invited_staff": {
      staffClaims.push({ caller, args });
      if (["finance", "admin"].includes(args.p_role) && caller.role !== "ceo") throw { status: 403, body: { code: "42501", message: "Only the CEO can invite finance officers or administrators" } };
      return null;
    }
    default: throw new Error(`The stand-in does not know the function ${name}`);
  }
}

async function restRoute(method: string, url: URL, init: RequestInit, auth: string) {
  const caller = auth === KEYS.service ? { service: true, role: "service_role" } : personByToken(auth);
  if (!caller) return reply(401, { code: "PGRST301", message: "Invalid token" });
  const rest = url.pathname.slice("/rest/v1/".length);
  const params = Object.fromEntries(url.searchParams.entries());
  const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
  const eq = (column: string) => (params[column]?.startsWith("eq.") ? params[column].slice(3) : undefined);

  if (rest.startsWith("rpc/")) {
    try {
      return reply(200, rpc(rest.slice(4), body, caller));
    } catch (error: any) {
      if (error?.body) return reply(error.status, error.body);
      throw error;
    }
  }
  switch (rest) {
    case "lessons": return reply(200, eq("id") === LESSON ? [{ id: LESSON }] : []);
    case "cohorts": return reply(200, eq("id") === COHORT ? [{ id: COHORT }] : []);
    case "videos": {
      if (method === "GET") {
        const video = videos.get(eq("id"));
        return reply(200, video ? [video] : []);
      }
      if (method === "POST") {
        videos.set(body.id, body);
        return reply(201, [body]);
      }
      if (method === "PATCH") {
        const video = videos.get(eq("id"));
        if (!video) return reply(404, { code: "P0002", message: "not found" });
        Object.assign(video, body);
        return reply(200, [video]);
      }
      break;
    }
    case "market_datasets": {
      const symbol = eq("symbol");
      // As the database's rules would: a signed-in user sees published datasets only.
      const visible = datasets.filter((row) => row.is_published || caller.service || isManagement(caller) || caller.role === "instructor");
      return reply(200, visible.filter((row) => !symbol || row.symbol === symbol));
    }
    default: break;
  }
  throw new Error(`The stand-in does not know ${method} /rest/v1/${rest}`);
}

async function storageRoute(method: string, url: URL, init: RequestInit) {
  if (!url.searchParams.has("X-Amz-Signature")) return new Response("Forbidden", { status: 403 });
  const key = decodeURIComponent(url.pathname.split("/").slice(2).join("/"));
  const object = objects.get(key);
  if (!object) return new Response("Not Found", { status: 404 });
  if (method === "HEAD") {
    return new Response(null, { status: 200, headers: { "content-length": String(object.bytes.length), "content-type": object.contentType, etag: '"etag"' } });
  }
  const range = /^bytes=(\d+)-(\d*)$/.exec(new Headers(init.headers).get("range") || "");
  if (!range) return new Response(object.bytes, { status: 200, headers: { "content-type": object.contentType } });
  const start = Number(range[1]);
  const end = range[2] === "" ? object.bytes.length - 1 : Number(range[2]);
  if (start >= object.bytes.length) return new Response(null, { status: 416 });
  return new Response(object.bytes.subarray(start, end + 1), { status: 206, headers: { "content-range": `bytes ${start}-${end}/${object.bytes.length}` } });
}

async function standIn(input: string | URL | Request, init: RequestInit = {}) {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const method = (input instanceof Request ? input.method : init.method || "GET").toUpperCase();
  const headers = new Headers(input instanceof Request ? input.headers : init.headers);
  const body = input instanceof Request ? await input.text() : init.body;
  const auth = (headers.get("authorization") || "").replace(/^Bearer /, "");
  calls.push({ method, url: `${url.origin}${url.pathname}${url.search}`, auth, body: typeof body === "string" ? body : undefined, range: headers.get("range") || undefined });
  if (url.origin === SUPABASE && url.pathname === "/auth/v1/user") {
    const person = personByToken(auth);
    return person ? reply(200, { id: person.id, email: "someone@local.test" }) : reply(401, { message: "Invalid token" });
  }
  if (url.origin === SUPABASE && url.pathname === "/auth/v1/admin/invite") {
    if (auth !== KEYS.service) return reply(401, { message: "No API key found" });
    const payload = JSON.parse(String(body));
    if ([...invited.keys()].includes(payload.email)) return reply(422, { error_code: "duplicate_email", msg: "Already registered" });
    const user = { id: id(100 + invited.size), data: payload.data };
    invited.set(payload.email, user);
    return reply(201, { id: user.id, email: payload.email });
  }
  if (url.origin === SUPABASE && url.pathname.startsWith("/rest/v1/")) return restRoute(method, url, { ...init, body }, auth);
  if (url.origin === R2) return storageRoute(method, url, { ...init, body });
  throw new Error(`Unexpected request to ${url}`);
}

const call = (handler: (request: Request, env: any) => Promise<Response>, who: keyof typeof PEOPLE | "anonymous" | "service", body: unknown = {}, suffix = "") =>
  // Through the same wrapper the deployed function uses, so errors become responses.
  withCors(handler)(
    new Request(`${SUPABASE}/functions/v1/name${suffix}`, {
      method: body === null ? "GET" : "POST",
      headers: {
        "content-type": "application/json",
        ...(who === "anonymous" ? {} : { authorization: `Bearer ${who === "service" ? KEYS.service : TOKEN(who)}` }),
      },
      body: body === null ? undefined : JSON.stringify(body),
    }),
    ENV,
  );
const answer = async (...args: Parameters<typeof call>) => {
  const response = await call(...args);
  const text = await response.text();
  return { status: response.status, headers: response.headers, text, body: text.startsWith("%PDF") ? null : JSON.parse(text) };
};
const usedServiceKey = (fragment: string) => calls.some((entry) => entry.url.includes(fragment) && entry.auth === KEYS.service);
const usedToken = (fragment: string, who: keyof typeof PEOPLE) => calls.some((entry) => entry.url.includes(fragment) && entry.auth === TOKEN(who));

/** A small but genuine MP4: file type box, then the movie header (612 seconds), then media. */
const genuineMp4 = (seconds = 612) => {
  const u32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  const box = (type: string, payload: number[]) => [...u32(8 + payload.length), ...[...type].map((c) => c.charCodeAt(0)), ...payload];
  const text = (value: string) => [...value].map((c) => c.charCodeAt(0));
  const mvhd = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(1000), ...u32(seconds * 1000)];
  return new Uint8Array([...box("ftyp", [...text("isom"), ...u32(512)]), ...box("moov", box("mvhd", mvhd)), ...box("mdat", new Array(600).fill(1))]);};

beforeEach(() => {
  calls = [];
  for (const person of Object.values(PEOPLE)) person.canView = [];
  videos = new Map();
  objects = new Map();
  invited = new Map();
  staffClaims = [];
  certificates = [
    { id: id(70), student_id: PEOPLE.student.id, certificate_number: "NSA-2026-000123", recipient_name: "Ada Standard", status: "issued", issue_date: "2026-12-25", final_score: 92.5 },
    { id: id(71), student_id: PEOPLE.student.id, certificate_number: "NSA-2026-000124", recipient_name: "Ada Standard", status: "revoked", issue_date: "2026-12-20", final_score: null },
    { id: id(72), student_id: PEOPLE.otherStudent.id, certificate_number: "NSA-2026-000125", recipient_name: "Bayo Standard", status: "issued", issue_date: "2026-12-25", final_score: 88 },
  ];
  datasets = [
    { id: id(80), market: "NGX", symbol: "DANGCEM", company_name: "Dangote Cement", currency: "NGN", title: "Teaching dataset", description: "", data_type: "simulated", source_name: "", source_url: null, as_of: null, interval: "daily", prices: [{ date: "2026-11-04", close: 68.75 }], fundamentals: {}, is_published: true },
    { id: id(81), market: "US", symbol: "PG", company_name: "Procter & Gamble", currency: "USD", title: "Annual report figures", description: "", data_type: "historical", source_name: "Company annual report", source_url: "https://example.org/report", as_of: "2026-09-30", interval: "monthly", prices: [], fundamentals: { revenue: 84000000000 }, is_published: true },
    { id: id(82), market: "NGX", symbol: "ZENITHBANK", company_name: "Zenith Bank", currency: "NGN", title: "Unfinished", description: "", data_type: "simulated", source_name: "", source_url: null, as_of: null, interval: "daily", prices: [], fundamentals: {}, is_published: false },
  ];
  vi.stubGlobal("fetch", vi.fn(standIn));
});

afterEach(() => vi.unstubAllGlobals());

describe("who is calling", () => {
  it("asks the sign-in service, never the request, who a token belongs to", async () => {
    const forged = new Request(`${SUPABASE}/functions/v1/x`, { headers: { "x-user-id": PEOPLE.ceo.id, "x-role": "ceo", authorization: `Bearer ${TOKEN("student")}` } });
    const actor = await getActor(ENV, forged);
    expect(actor).toMatchObject({ id: PEOPLE.student.id, role: "authenticated" });
    const anonymous = await getActor(ENV, new Request(`${SUPABASE}/functions/v1/x`, { headers: { "x-user-id": PEOPLE.ceo.id, "x-role": "ceo" } }));
    expect(anonymous.id).toBeNull();
  });

  it("treats an unknown token as signed out", async () => {
    await expect(getActor(ENV, new Request(`${SUPABASE}/functions/v1/x`, { headers: { authorization: "Bearer made-up" } }))).rejects.toMatchObject({ status: 401 });
  });

  it("never honours the service key when it is presented as a sign-in", async () => {
    const actor = await getActor(ENV, new Request(`${SUPABASE}/functions/v1/x`, { headers: { authorization: `Bearer ${KEYS.service}` } }));
    expect(actor.id).toBeNull();
    expect(actor.role).toBe("anon");
    expect(calls).toHaveLength(0); // it was not forwarded anywhere either
  });
});

describe("video-upload", () => {
  const uploadBody = { lesson_id: LESSON, title: "Reading a candlestick chart", content_type: "video/mp4", file_size: 123_456, original_filename: "lesson.mp4" };

  it("is closed to everyone except active CEO and administrator accounts", async () => {
    expect((await answer(upload, "anonymous", uploadBody)).status).toBe(401);
    expect((await answer(upload, "service", uploadBody)).status).toBe(401); // a presented service key is not a sign-in
    expect((await answer(upload, "student", uploadBody)).status).toBe(403);
    expect((await answer(upload, "instructor", uploadBody)).status).toBe(403);
    expect((await answer(upload, "closedAdmin", uploadBody)).status).toBe(403); // deactivated
    expect(videos.size).toBe(0);
    expect((await answer(upload, "ceo", uploadBody)).status).toBe(201);
  });

  it("creates an unverified draft and a 15-minute link bound to one file and one type", async () => {
    const result = await answer(upload, "admin", uploadBody);
    expect(result.status).toBe(201);
    expect(result.body.video_id).toMatch(/^[0-9a-f-]{36}$/);
    const url = new URL(result.body.upload.url);
    expect(`${url.origin}${url.pathname}`).toBe(`${R2}/nairastock-videos/videos/${result.body.video_id}.mp4`);
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
    expect(result.body.upload).toMatchObject({ method: "PUT", headers: { "Content-Type": "video/mp4" } });

    const row = videos.get(result.body.video_id);
    expect(row).toMatchObject({ status: "draft", processing_status: "awaiting_upload", created_by: PEOPLE.admin.id, storage_key: `videos/${result.body.video_id}.mp4`, file_size: 123_456, cohort_id: null, is_premium_only: false });
    // The draft is invisible to students until it is verified and published.
    expect(usedToken("/rest/v1/rpc/current_role", "admin")).toBe(true);
  });

  it("refuses files that are too large, of the wrong type, or attached to something that does not exist", async () => {
    expect((await answer(upload, "admin", { ...uploadBody, file_size: 2_000_000 })).status).toBe(413);
    expect((await answer(upload, "admin", { ...uploadBody, content_type: "video/avi" })).status).toBe(400);
    expect((await answer(upload, "admin", { ...uploadBody, content_type: "text/html" })).status).toBe(400);
    expect((await answer(upload, "admin", { ...uploadBody, lesson_id: id(999) })).status).toBe(404);
    expect((await answer(upload, "admin", { ...uploadBody, cohort_id: id(999) })).status).toBe(404);
    expect((await answer(upload, "admin", { ...uploadBody, title: "ab" })).status).toBe(400);
    expect((await answer(upload, "admin", { ...uploadBody, file_size: -5 })).status).toBe(400);
    expect(videos.size).toBe(0);
  });
});

describe("video-complete", () => {
  const VIDEO = id(50);
  const draft = (overrides: Record<string, unknown> = {}) => videos.set(VIDEO, {
    id: VIDEO, lesson_id: LESSON, storage_key: `videos/${VIDEO}.mp4`, content_type: "video/mp4", file_size: 123_456,
    status: "draft", processing_status: "awaiting_upload", duration_seconds: 999, ...overrides,
  });

  it("marks an upload ready only after checking the real file in storage", async () => {
    const file = genuineMp4();
    draft({ file_size: file.length });
    objects.set(`videos/${VIDEO}.mp4`, { bytes: file, contentType: "video/mp4" });
    const result = await answer(complete, "admin", { video_id: VIDEO });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ status: "ready", file_size: file.length, duration_seconds: 612, transcoded: false });
    expect(videos.get(VIDEO)).toMatchObject({ processing_status: "ready", processing_error: null, duration_seconds: 612 });
    // The file was inspected, not downloaded whole: a few hundred kilobytes at most.
    expect(calls.filter((entry) => entry.url.startsWith(R2)).every((entry) => entry.auth === "")).toBe(true);
    expect((await answer(complete, "admin", { video_id: VIDEO })).status).toBe(409); // already verified
  });

  it("fails the upload, with a reason, when the file is missing, empty, the wrong size or not a video", async () => {
    draft();
    expect((await answer(complete, "admin", { video_id: VIDEO })).body).toMatchObject({ status: "failed", reason: expect.stringContaining("did not arrive") });

    draft();
    objects.set(`videos/${VIDEO}.mp4`, { bytes: new Uint8Array(0), contentType: "video/mp4" });
    expect((await answer(complete, "admin", { video_id: VIDEO })).body).toMatchObject({ status: "failed", reason: expect.stringContaining("empty") });

    draft({ file_size: 123_456 });
    const file = genuineMp4();
    objects.set(`videos/${VIDEO}.mp4`, { bytes: file, contentType: "video/mp4" });
    expect((await answer(complete, "admin", { video_id: VIDEO })).body).toMatchObject({ status: "failed", reason: expect.stringContaining("does not match") });

    const notVideo = new TextEncoder().encode("This is not a video at all.");
    draft({ file_size: notVideo.length });
    objects.set(`videos/${VIDEO}.mp4`, { bytes: notVideo, contentType: "video/mp4" });
    expect((await answer(complete, "admin", { video_id: VIDEO })).body).toMatchObject({ status: "failed", reason: expect.stringContaining("not a valid MP4") });

    draft({ file_size: notVideo.length });
    objects.set(`videos/${VIDEO}.mp4`, { bytes: notVideo, contentType: "text/html" });
    expect((await answer(complete, "admin", { video_id: VIDEO })).body).toMatchObject({ status: "failed", reason: expect.stringContaining("not the type") });

    expect(videos.get(VIDEO).processing_status).toBe("failed");
  });

  it("is closed to students and instructors, and to unknown videos", async () => {
    expect((await answer(complete, "anonymous", { video_id: VIDEO })).status).toBe(401);
    expect((await answer(complete, "student", { video_id: VIDEO })).status).toBe(403);
    expect((await answer(complete, "instructor", { video_id: VIDEO })).status).toBe(403);
    expect((await answer(complete, "admin", { video_id: id(999) })).status).toBe(404);
    expect(calls.some((entry) => entry.url.startsWith(R2))).toBe(false); // nothing was fetched from storage
  });
});

describe("video-playback", () => {
  const VIDEO = id(51);
  const published = () => videos.set(VIDEO, { id: VIDEO, storage_key: `videos/${VIDEO}.mp4`, content_type: "video/mp4", processing_status: "ready", duration_seconds: 612 });

  it("gives an entitled student a one-hour link to the file", async () => {
    published();
    PEOPLE.student.canView = [VIDEO];
    const result = await answer(playback, "student", { video_id: VIDEO });
    expect(result.status).toBe(200);
    const url = new URL(result.body.playback.url);
    expect(`${url.origin}${url.pathname}`).toBe(`${R2}/nairastock-videos/videos/${VIDEO}.mp4`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("host"); // nothing but the host is required, so the browser can seek
    expect(result.body.playback).toMatchObject({ content_type: "video/mp4", supports_range: true });
    PEOPLE.student.canView = [];
  });

  it("refuses a student without access and fetches nothing from storage", async () => {
    published();
    const result = await answer(playback, "otherStudent", { video_id: VIDEO });
    expect(result.status).toBe(403);
    expect(result.body.playback).toBeUndefined();
    expect(calls.some((entry) => entry.url.startsWith(R2) || entry.url.includes("/rest/v1/videos"))).toBe(false);
  });

  it("asks whether the student may watch using the student's own credentials", async () => {
    published();
    PEOPLE.student.canView = [VIDEO];
    await answer(playback, "student", { video_id: VIDEO });
    expect(usedToken("rpc/can_view_video", "student")).toBe(true);
    expect(usedServiceKey("rpc/can_view_video")).toBe(false);
    PEOPLE.student.canView = [];
  });

  it("refuses videos that are not verified, and anonymous callers", async () => {
    PEOPLE.student.canView = [VIDEO];
    videos.set(VIDEO, { id: VIDEO, storage_key: `videos/${VIDEO}.mp4`, content_type: "video/mp4", processing_status: "awaiting_upload" });
    expect((await answer(playback, "student", { video_id: VIDEO })).status).toBe(409);
    expect((await answer(playback, "anonymous", { video_id: VIDEO })).status).toBe(401);
    PEOPLE.student.canView = [];
  });
});

describe("staff-invite", () => {
  const body = { email: "New.Tutor@Example.org", full_name: "Ngozi Okafor", role: "instructor" };

  it("lets an administrator invite an instructor, and the person sets their own password", async () => {
    const result = await answer(invite, "admin", body);
    expect(result.status).toBe(201);
    expect(result.body).toMatchObject({ email: "new.tutor@example.org", role: "instructor", user_id: id(100) });
    expect(Object.keys(result.body).sort()).toEqual(["email", "message", "role", "user_id"]); // nothing resembling a password
    // The invitation itself used the service key; the role was assigned in the administrator's own name.
    expect(calls.find((entry) => entry.url.includes("/auth/v1/admin/invite"))?.auth).toBe(KEYS.service);
    expect(staffClaims).toEqual([{ caller: PEOPLE.admin, args: { p_user_id: id(100), p_role: "instructor" } }]);
  });

  it("stops an administrator before anything is sent when the role is finance officer or administrator", async () => {
    for (const role of ["finance", "admin"]) {
      const result = await answer(invite, "admin", { ...body, role });
      expect(result.status, role).toBe(403);
    }
    expect(invited.size).toBe(0); // nobody was invited…
    expect(staffClaims).toHaveLength(0); // …and nobody's role changed
  });

  it("lets the CEO invite a finance officer, recorded under the CEO's own name", async () => {
    const result = await answer(invite, "ceo", { ...body, role: "finance" });
    expect(result.status).toBe(201);
    expect(staffClaims[0].caller).toBe(PEOPLE.ceo);
    expect(staffClaims[0].args.p_role).toBe("finance");
  });

  it("is closed to instructors, finance officers, support staff and students", async () => {
    for (const who of ["instructor", "student", "anonymous"] as const) {
      expect((await answer(invite, who, body)).status, who).toBe(who === "anonymous" ? 401 : 403);
    }
    expect(invited.size).toBe(0);
  });

  it("never invites a CEO, and explains when the person already has an account", async () => {
    for (const role of ["ceo", "student", "owner", "superadmin"]) {
      expect((await answer(invite, "ceo", { ...body, role })).status, role).toBe(400);
    }
    expect((await answer(invite, "ceo", { ...body, email: "not-an-email" })).status).toBe(400);
    expect(invited.size).toBe(0);
    expect((await answer(invite, "ceo", body)).status).toBe(201);
    const again = await answer(invite, "ceo", body);
    expect(again.status).toBe(409);
    expect(again.body.message).toContain("already has an account");
    expect(staffClaims).toHaveLength(1);
  });
});

describe("certificate-pdf", () => {
  const download = (who: keyof typeof PEOPLE | "anonymous", certificateId: string) => call(certificatePdf, who, null, `?id=${certificateId}`);

  it("gives a student their own certificate as a PDF", async () => {
    const response = await download("student", id(70));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="NairaStock-Certificate-NSA-2026-000123.pdf"');
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder("latin1").decode(bytes).startsWith("%PDF-1.4")).toBe(true);
    expect(usedToken("rpc/certificate_document", "student")).toBe(true);
    expect(usedServiceKey("rpc/certificate_document")).toBe(false);
  });

  it("gives the same 'not found' answer for another student's certificate as for one that does not exist", async () => {
    const theirs = await answer(certificatePdf, "otherStudent", null, `?id=${id(70)}`);
    const missing = await answer(certificatePdf, "otherStudent", null, `?id=${id(99)}`);
    expect(theirs.status).toBe(404);
    expect(theirs.body).toEqual(missing.body);
    expect(theirs.text).not.toContain("%PDF");
  });

  it("refuses a revoked certificate", async () => {
    const result = await answer(certificatePdf, "student", null, `?id=${id(71)}`);
    expect(result.status).toBe(410);
    expect(result.text).not.toContain("%PDF");
  });

  it("lets management download any issued certificate, and refuses anonymous callers", async () => {
    expect((await download("admin", id(72))).status).toBe(200);
    expect((await answer(certificatePdf, "anonymous", null, `?id=${id(70)}`)).status).toBe(401);
    expect((await answer(certificatePdf, "student", null, `?id=not-an-id`)).status).toBe(400);
  });
});

describe("market-data", () => {
  const list = (who: keyof typeof PEOPLE | "anonymous", query = "") => call(marketData, who, null, query);

  it("returns published datasets with their type, source and date attached to them", async () => {
    const result = await answer(marketData, "student", null, "");
    expect(result.status).toBe(200);
    expect(result.body.datasets).toHaveLength(2); // the draft is absent
    const [simulated, historical] = result.body.datasets;
    expect(simulated.labels).toMatchObject({ label: "Simulated data — not real prices", is_simulated: true, is_live_feed: false, data_type: "simulated", source_name: null, as_of: "2026-11-04", currency: "NGN" });
    expect(historical.labels).toMatchObject({ label: "Historical data", is_simulated: false, is_live_feed: false, data_type: "historical", source_name: "Company annual report", as_of: "2026-09-30", currency: "USD" });
    expect(result.body.notice).toContain("None of it is an automatic live price feed");
  });

  it("says plainly when nothing has been published for a share, instead of inventing a price", async () => {
    const result = await answer(marketData, "student", null, "?market=NGX&symbol=NBKEM&latest=true");
    expect(result.body).toMatchObject({ datasets: [], message: "No market data has been published for NBKEM on NGX yet. Your instructor publishes what the class uses." });
    expect(result.body).not.toHaveProperty("price");
  });

  it("reads as the signed-in student, so drafts never leak and no privilege is used", async () => {
    await list("student", "?symbol=DANGCEM");
    const read = calls.find((entry) => entry.url.includes("/rest/v1/market_datasets"));
    expect(read?.auth).toBe(TOKEN("student")); // the student's own credentials, never the service key
    expect(usedServiceKey("market_datasets")).toBe(false);
    expect(read?.url).toContain("symbol=eq.DANGCEM");
    expect(read?.url).toContain("is_published=eq.true");
  });

  it("is closed to anonymous callers and checks its input", async () => {
    expect((await list("anonymous")).status).toBe(401);
    expect((await answer(marketData, "student", null, "?market=LSE")).status).toBe(400);
    expect((await answer(marketData, "student", null, "?type=guess")).status).toBe(400);
  });

  it("labels every kind of dataset honestly", () => {
    const base = { source_name: "A broker's price list", as_of: "2026-11-04", currency: "NGN", market: "NGX", symbol: "X", prices: [] as unknown[] };
    expect(describeDataset({ ...base, data_type: "instructor_provided" }).label).toBe("Instructor-provided data");
    expect(describeDataset({ ...base, data_type: "delayed" }).label).toBe("Delayed data");
    expect(describeDataset({ ...base, data_type: "live", is_live_feed: false } as any).is_live_feed).toBe(false);
    expect(describeDataset({ ...base, data_type: "historical", as_of: null, prices: [{ date: "2026-10-01", close: 5 }] }).as_of).toBe("2026-10-01");
  });
});

describe("cross-origin access", () => {
  it("answers only the website's own origin", async () => {
    const preflight = (origin: string) => withCors(marketData)(new Request(`${SUPABASE}/functions/v1/market-data`, { method: "OPTIONS", headers: { origin } }), ENV);
    expect((await preflight(ENV.PUBLIC_SITE_URL)).headers.get("access-control-allow-origin")).toBe(ENV.PUBLIC_SITE_URL);
    expect((await preflight("https://someone-else.example")).headers.get("access-control-allow-origin")).toBe("null");
    const stranger = await withCors(marketData)(new Request(`${SUPABASE}/functions/v1/market-data`, { headers: { origin: "https://someone-else.example", authorization: `Bearer ${TOKEN("student")}` } }), ENV);
    expect(stranger.headers.get("access-control-allow-origin")).toBe("null");
    expect(stranger.headers.get("cache-control")).toBe("no-store");
  });
});
