// End to end through the local environment over real HTTP: sign-in, the data API,
// the server functions and private storage, with every signed link genuinely checked.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startLocalStack } from "../../tools/local-stack/server.mjs";

type Stack = Awaited<ReturnType<typeof startLocalStack>>;
let stack: Stack;
let base: string;

const ANON = "local-anon-key";
const SERVICE = "local-service-key";

const signIn = async (email: string) => {
  const account = stack.accounts.find((row) => row.email === email)!;
  const response = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "content-type": "application/json" },
    body: JSON.stringify({ email, password: account.password }),
  });
  return { status: response.status, session: await response.json() };
};
const rest = (token: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/rest/v1/${path}`, {
    method,
    headers: { apikey: token === SERVICE ? SERVICE : ANON, ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const callFunction = (token: string | null, name: string, body: unknown) =>
  fetch(`${base}/functions/v1/${name}`, {
    method: "POST",
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const service = async (path: string) => (await rest(SERVICE, "GET", path)).json();

/** A small but genuine MP4: file type box, the movie header (612 seconds), then media. */
function mp4(seconds = 612) {
  const u32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  const box = (type: string, payload: number[]) => [...u32(8 + payload.length), ...[...type].map((c) => c.charCodeAt(0)), ...payload];
  const mvhd = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(1000), ...u32(seconds * 1000)];
  return new Uint8Array([...box("ftyp", [..."isom"].map((c) => c.charCodeAt(0)).concat(u32(512))), ...box("moov", box("mvhd", mvhd)), ...box("mdat", new Array(600).fill(1))]);
}

beforeAll(async () => {
  stack = await startLocalStack({ port: 0 }); // the operating system picks a free port
  base = stack.base;
});

afterAll(async () => {
  await stack.close();
});

describe("the local environment", () => {
  it("starts with the fixtures and with nothing that has to be earned", async () => {
    expect(stack.accounts.map((account) => account.role)).toEqual(expect.arrayContaining(["CEO", "Finance", "Instructor", "Student (Standard)", "Student (Premium)", "Applicant"]));
    expect(await service("certificates?select=id")).toEqual([]);
    expect(await service("internship_opportunities?select=id")).toEqual([]);
    expect(await service("internships?select=id")).toEqual([]);
    expect(await service("videos?select=id")).toEqual([]); // no pretend lesson videos
    const datasets = await service("market_datasets?select=data_type,source_name");
    expect(datasets).toHaveLength(3);
    expect(datasets.every((row) => row.data_type === "simulated")).toBe(true); // nothing claims to be a live price
  });

  it("signs a student in and gives the session supabase-js expects", async () => {
    const { status, session } = await signIn("ada@nairastock.test");
    expect(status).toBe(200);
    expect(session).toMatchObject({ token_type: "bearer", expires_in: 3600, user: { email: "ada@nairastock.test", role: "authenticated" } });
    expect(session.access_token.split(".")).toHaveLength(3);
    expect(session.refresh_token).toEqual(expect.any(String));

    const wrongPassword = await fetch(`${base}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: ANON, "content-type": "application/json" },
      body: JSON.stringify({ email: "ada@nairastock.test", password: "NotThePassword1" }),
    });
    expect(wrongPassword.status).toBe(400);

    const refreshed = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: ANON, "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });
    expect(refreshed.status).toBe(200);
    expect((await refreshed.json()).access_token).toEqual(expect.any(String));
  });

  it("serves the curriculum to an enrolled student with accurate counts, and nothing to anyone else", async () => {
    const { session } = await signIn("ada@nairastock.test");
    const lessons = await rest(session.access_token, "GET", "lessons?select=id,title&limit=5", undefined, { prefer: "count=exact" });
    expect(lessons.status).toBe(200);
    expect(await lessons.json()).toHaveLength(5);
    expect(lessons.headers.get("content-range")).toBe("0-4/69");

    expect((await rest(null, "GET", "lessons?select=id")).status).toBe(403); // not signed in
    const stranger = await stack.auth().createUser({ email: "stranger@nairastock.test", password: "StrangerPass1", user_metadata: { full_name: "Local Stranger" } });
    const strangerSession = (await stack.auth().signIn("stranger@nairastock.test", "StrangerPass1")).access_token;
    expect(await (await rest(strangerSession, "GET", "lessons?select=id")).json()).toEqual([]);
    void stranger;

    // Roles come from the database, never from what the client claims.
    const role = await rest(session.access_token, "POST", "rpc/current_role", {});
    expect(await role.json()).toBe("student");
    expect((await rest(session.access_token, "PATCH", "profiles?role=eq.ceo", { role: "ceo" })).status).toBe(403);
  });

  it("runs a server function with the student's own session", async () => {
    const { session } = await signIn("ada@nairastock.test");
    const response = await callFunction(session.access_token, "market-data", {});
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.datasets).toHaveLength(3);
    for (const dataset of body.datasets) {
      expect(dataset.labels).toMatchObject({ data_type: "simulated", is_simulated: true, is_live_feed: false });
    }
    expect((await callFunction(null, "market-data", {})).status).toBe(401);
    expect((await callFunction("made-up-token", "market-data", {})).status).toBe(401);
  });

  it("takes a video from an upload link to playback through genuinely signed requests", async () => {
    const admin = (await signIn("admin@nairastock.test")).session.access_token;
    const instructor = (await signIn("instructor@nairastock.test")).session.access_token;
    const lesson = (await service("lessons?select=id&limit=1"))[0].id;
    const file = mp4();

    // 1. Management asks for an upload.
    const started = await callFunction(admin, "video-upload", { lesson_id: lesson, title: "Candlestick patterns in practice", content_type: "video/mp4", file_size: file.length });
    expect(started.status).toBe(201);
    const { video_id: videoId, upload } = await started.json();
    expect(upload.method).toBe("PUT");

    // 2. The browser sends the file straight to storage. The link is checked against the request.
    const put = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: file });
    expect(put.status).toBe(200);
    const reused = await fetch(upload.url, { method: "PUT", headers: { "Content-Type": "text/html" }, body: file });
    expect(reused.status).toBe(403); // the same link cannot upload another type

    // 3. Management finishes the upload; the file is verified before it can be published.
    const studentToken = (await signIn("ada@nairastock.test")).session.access_token;
    const early = await callFunction(studentToken, "video-playback", { video_id: videoId });
    expect(early.status).toBe(403); // not published, so nobody can watch it yet
    const verified = await callFunction(admin, "video-complete", { video_id: videoId });
    expect(verified.status).toBe(200);
    expect(await verified.json()).toMatchObject({ status: "ready", duration_seconds: 612, file_size: file.length });
    // 4. Management publishes with their own session; an instructor cannot.
    // An instructor holds no rule that lets them publish: the request matches no row and changes nothing.
    const notTheirs = await rest(instructor, "PATCH", `videos?id=eq.${videoId}`, { status: "published" }, { prefer: "return=representation" });
    expect(await notTheirs.json()).toEqual([]);
    expect((await service(`videos?select=status&id=eq.${videoId}`))[0].status).toBe("draft");
    const publish = await rest(admin, "PATCH", `videos?id=eq.${videoId}`, { status: "published" }, { prefer: "return=representation" });
    expect((await publish.json())[0]).toMatchObject({ id: videoId, status: "published", processing_status: "ready" });

    // 4. An enrolled student gets a link; someone outside the programme does not.
    const playback = await callFunction(studentToken, "video-playback", { video_id: videoId });
    expect(playback.status).toBe(200);
    const { playback: link } = await playback.json();
    const watched = await fetch(link.url, { headers: { range: "bytes=0-99" } });
    expect(watched.status).toBe(206);
    expect(watched.headers.get("content-range")).toBe(`bytes 0-99/${file.length}`);
    expect([...new Uint8Array(await watched.arrayBuffer())]).toEqual([...file.subarray(0, 100)]);
    const applicant = (await signIn("emeka@nairastock.test")).session.access_token;
    const refused = await callFunction(applicant, "video-playback", { video_id: videoId });
    expect(refused.status).toBe(403);
    expect((await refused.json()).playback).toBeUndefined();

    // 5. A tampered link is worthless.
    const tampered = new URL(link.url);
    tampered.searchParams.set("X-Amz-Signature", `${tampered.searchParams.get("X-Amz-Signature")!.slice(0, -1)}0`);
    expect((await fetch(tampered)).status).toBe(403);
    const borrowed = new URL(link.url);
    borrowed.pathname = borrowed.pathname.replace(/videos\/[^/]+$/, "videos/someone-elses-video.mp4");
    expect((await fetch(borrowed)).status).toBe(403);
  });

  it("invites a finance officer end to end: the email stand-in is delivered and the role applies", async () => {
    const ceo = (await signIn("ceo@nairastock.test")).session.access_token;
    const refused = await callFunction(ceo, "staff-invite", { email: "new.person@nairastock.test", full_name: "Local New Person", role: "ceo" });
    expect(refused.status).toBe(400);
    const invited = await callFunction(ceo, "staff-invite", { email: "new.person@nairastock.test", full_name: "Local New Person", role: "finance" });
    expect(invited.status).toBe(201);

    const delivered = await (await fetch(`${base}/__local/invitations`)).json();
    expect(delivered).toEqual([{ email: "new.person@nairastock.test", password: expect.any(String), accepted: false }]);
    expect(delivered[0].password.length).toBeGreaterThanOrEqual(12);
    const attempt = async () => {
      const response = await fetch(`${base}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: ANON, "content-type": "application/json" },
        body: JSON.stringify({ email: delivered[0].email, password: delivered[0].password }),
      });
      return response;
    };
    // Until the invitation is accepted, the account cannot be used.
    expect((await attempt()).status).toBe(400);
    const accepted = await fetch(`${base}/__local/invitations/accept`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: delivered[0].email }) });
    expect(accepted.status).toBe(200);
    const signedIn = await attempt();
    expect(signedIn.status).toBe(200);
    const token = (await signedIn.json()).access_token;
    expect(await (await rest(token, "POST", "rpc/current_role", {})).json()).toBe("finance");
    // The new finance officer can verify the applicant's payment, and cannot touch academic records.
    expect(await (await rest(token, "GET", "payments?select=reference,status")).json()).toEqual([{ reference: "LOCAL-DEMO-0001", status: "pending_verification" }]);
    // No error, but nothing changes: the finance officer holds no rule over lesson content.
    expect((await rest(token, "PATCH", "lessons?title=eq.x", { title: "y" })).status).toBe(204);
    expect(await service("lessons?select=id&title=eq.y")).toEqual([]);
  });
});
