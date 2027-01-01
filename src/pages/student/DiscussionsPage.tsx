// Discussions: rooms for the cohort, threads and replies. Members report anything that
// breaks the rules; only the cohort's instructors can act on a report.
import { useEffect, useState, type FormEvent } from "react";
import { Flag, Lock, MessageSquareText, Pin, Plus, Send } from "lucide-react";
import { Link, navigate, useRouter } from "../../lib/router";
import { useData } from "../../lib/data";
import { useSession } from "../../lib/session";
import { friendlyError, supabase } from "../../lib/supabase";
import { routes } from "../../lib/config";
import { relative } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Avatar, Badge, Button, Dialog, EmptyState, ErrorText, Field, Input, Loading, Notice, Select, Textarea, confirmed, useToast } from "../../components/ui";
import { NotEnrolled, useStudent } from "./shared";

interface Channel { id: string; name: string; description: string; kind: string }
interface Thread { id: string; channel_id: string; author_id: string; author_name: string; title: string; body: string; is_pinned: boolean; is_locked: boolean; is_announcement: boolean; is_archived: boolean; created_at: string }
interface Post { id: string; thread_id: string; author_id: string; author_name: string; body: string; is_answer: boolean; is_removed: boolean; created_at: string }

const REPORT_REASONS = ["Misleading information", "Offensive or abusive", "Spam or advertising", "Shares personal details", "Something else"];

export default function DiscussionsPage() {
  const { query } = useRouter();
  const channelId = query.get("channel");
  const threadId = query.get("thread");
  const student = useStudent();
  const s = student.data;
  const enrolled = Boolean(s?.enrolment);
  const channels = useData(async () => { const { data, error } = await supabase.from("discussion_channels").select("id,name,description,kind").eq("is_active", true).order("name"); if (error) throw error; return data as Channel[]; }, [], { enabled: enrolled });
  const threads = useData(() => loadThreads(channelId!), [channelId], { enabled: enrolled && Boolean(channelId) });
  const posts = useData(() => loadPosts(threadId!), [threadId], { enabled: enrolled && Boolean(threadId) });
  const [compose, setCompose] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ thread_id?: string; post_id?: string; label: string } | null>(null);
  usePageTitle(threadId ? "Discussion" : "Discussions");

  const channelList = (channels.data ?? []) as Channel[];
  const firstChannel = channelList[0]?.id ?? null;
  // Open the first room by default, so the page never starts empty.
  useEffect(() => {
    if (!channelId && firstChannel) navigate(`${routes.discussions}?channel=${firstChannel}`, { replace: true });
  }, [channelId, firstChannel]);

  const open = (thread?: string) => navigate(`${routes.discussions}?channel=${channelId}${thread ? `&thread=${thread}` : ""}`);

  return (
    <AppShell area="student" title="Discussions" description="Ask questions, share what you are learning and help your cohort. Be specific, be kind, and never post account details.">
      {student.initialLoading || channels.initialLoading ? <Loading label="Loading discussions…" /> : null}
      {student.error || channels.error ? <Notice tone="danger" title="Discussions could not be loaded">{student.error ?? channels.error}</Notice> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {enrolled && channels.data && channelList.length === 0 ? <EmptyState icon={<MessageSquareText size={24} />} title="No discussion rooms yet" description="Your instructor will open rooms for the cohort." /> : null}
      {channelId ? (
        <div className="discuss">
          <aside className="card card--pad-sm discuss__rooms">
            <h2 className="card__title" style={{ fontSize: "var(--text-base)", marginBottom: 12 }}>Rooms</h2>
            {channelList.map((channel) => (
              <button key={channel.id} type="button" className={`tree-item${channel.id === channelId ? " is-active" : ""}`} style={{ width: "100%", textAlign: "left", background: "transparent", border: 0 }} onClick={() => navigate(`${routes.discussions}?channel=${channel.id}`)}>
                <MessageSquareText size={16} aria-hidden />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{channel.name}</span>
                  <span className="muted small" style={{ display: "block" }}>{channel.kind}</span>
                </span>
              </button>
            ))}
          </aside>
          <div className="discuss__main">
            {!threadId ? (
              <div className="stack">
                <div className="cluster cluster--between">
                  <h2 style={{ fontSize: "var(--text-lg)" }}>{channelList.find((channel) => channel.id === channelId)?.name ?? "Threads"}</h2>
                  <Button variant="primary" size="sm" icon={<Plus size={16} aria-hidden />} onClick={() => setCompose(true)}>New thread</Button>
                </div>
                {threads.error ? <Notice tone="danger">{threads.error}</Notice> : null}
                {threads.initialLoading ? <Loading /> : null}
                {threads.data && threads.data.length === 0 ? <EmptyState icon={<MessageSquareText size={24} />} title="No threads yet" description="Start the first one: a question you have, or something useful you found." /> : null}
                <div className="list-rows card" style={{ padding: "0 var(--space-6)" }}>
                  {(threads.data ?? []).map((thread) => (
                    <div key={thread.id} className="list-row">
                      <div className="list-row__main">
                        <Link to={`${routes.discussions}?channel=${channelId}&thread=${thread.id}`} className="list-row__title" style={{ display: "block", textDecoration: "none", whiteSpace: "normal" }}>{thread.title}</Link>
                        <div className="list-row__meta">{thread.author_name} · {relative(thread.created_at)}{thread.body ? ` · ${thread.body.slice(0, 90)}${thread.body.length > 90 ? "…" : ""}` : ""}</div>
                      </div>
                      {thread.is_announcement ? <Badge tone="gold">Announcement</Badge> : null}
                      {thread.is_pinned ? <Badge tone="blue"><Pin size={11} aria-hidden /> Pinned</Badge> : null}
                      {thread.is_locked ? <Badge tone="neutral"><Lock size={11} aria-hidden /> Locked</Badge> : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : posts.data ? (
              <ThreadView thread={posts.data.thread} posts={posts.data.posts} backToList={() => open()} onReport={setReportTarget} reload={() => posts.reload()} />
            ) : posts.error ? (
              <Notice tone="danger">{posts.error}</Notice>
            ) : (
              <Loading label="Loading the thread…" />
            )}
          </div>
        </div>
      ) : null}

      <Dialog open={compose} onClose={() => setCompose(false)} title="Start a new thread" description="A clear title helps others find it later.">
        <NewThreadForm channelId={channelId ?? ""} onDone={(id) => { setCompose(false); open(id); threads.reload(); }} />
      </Dialog>
      <Dialog open={reportTarget !== null} onClose={() => setReportTarget(null)} title="Report to the moderators" description="Your cohort's instructors review reports. They see who reported, and the person reported does not.">
        {reportTarget ? <ReportForm target={reportTarget} onDone={() => setReportTarget(null)} /> : null}
      </Dialog>
    </AppShell>
  );
}

async function loadThreads(channelId: string) {
  const { data, error } = await supabase.from("discussion_threads_with_author").select("*").eq("channel_id", channelId).eq("is_archived", false).order("is_pinned", { ascending: false }).order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return data as Thread[];
}

async function loadPosts(threadId: string) {
  const { data, error } = await supabase.from("discussion_posts_with_author").select("*").eq("thread_id", threadId).order("created_at").limit(500);
  const thread = await supabase.from("discussion_threads_with_author").select("id,title,is_locked,is_pinned,is_announcement,author_name,body").eq("id", threadId).maybeSingle();
  if (error) throw error;
  if (thread.error) throw thread.error;
  return { thread: thread.data as { id: string; title: string; body:string; author_name:string; is_locked: boolean; is_pinned: boolean; is_announcement: boolean } | null, posts: data as Post[] };
}

function NewThreadForm({ channelId, onDone }: { channelId: string; onDone: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      const { data, error } = await supabase.from("discussion_threads").insert({ channel_id: channelId, title: title.trim(), body: body.trim() }).select("id").single();
      if (error) throw error;
      onDone(data.id);
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stack" onSubmit={submit} noValidate>
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      <Field label="Title" required hint="Between 3 and 200 characters.">
        <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} />
      </Field>
      <Field label="First post" hint="Optional. The detail behind your title.">
        <Textarea value={body} onChange={(event) => setBody(event.target.value)} rows={5} maxLength={10000} />
      </Field>
      <div className="cluster cluster--between">
        <span className="muted small">Please do not post account numbers, passwords or anything private.</span>
        <Button type="submit" loading={busy} disabled={title.trim().length < 3}>Post thread</Button>
      </div>
    </form>
  );
}

function ReportForm({ target, onDone }: { target: { thread_id?: string; post_id?: string; label: string }; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      const args = { p_reason: reason, p_details: details.trim() };
      const { error } = await supabase.rpc("report_content", target.post_id ? { ...args, p_post_id: target.post_id } : { ...args, p_thread_id: target.thread_id });
      if (error) throw error;
      toast("Reported. Thank you.");
      onDone();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stack" onSubmit={submit} noValidate>
      <p className="small">You are reporting: <strong>{target.label}</strong></p>
      {failure ? <ErrorText>{failure}</ErrorText> : null}
      <Field label="What is wrong?" required>
        <Select value={reason} onChange={(event) => setReason(event.target.value)}>
          {REPORT_REASONS.map((item) => <option key={item} value={item}>{item}</option>)}
        </Select>
      </Field>
      <Field label="Anything else the moderators should know?" hint="Optional.">
        <Textarea value={details} onChange={(event) => setDetails(event.target.value)} rows={3} maxLength={1000} />
      </Field>
      <div className="cluster cluster--between">
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
        <Button type="submit" variant="danger" loading={busy} icon={<Flag size={16} aria-hidden />}>Send report</Button>
      </div>
    </form>
  );
}

function ThreadView({ thread, posts, backToList, onReport, reload }: { thread: { id: string; title: string; body:string; author_name:string; is_locked: boolean; is_pinned: boolean; is_announcement: boolean } | null; posts: Post[]; backToList: () => void; onReport: (target: { thread_id?: string; post_id?: string; label: string }) => void; reload: () => void }) {
  const session = useSession();
  const me = session.profile?.id ?? "";
  const currentId=thread?.id;
  const [draft, setDraft] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!currentId) return <EmptyState title="Thread unavailable" action={<Button variant="secondary" onClick={backToList}>Back</Button>} />;

  const reply = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    setFailure(null);
    try {
      const { error } = await supabase.from("discussion_posts").insert({ thread_id: currentId, body });
      if (error) throw error;
      setDraft("");
      reload();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };
  const removeOwn = async (post: Post) => {
    if (!confirmed("Delete your post? The moderators keep a record if it had been reported.")) return;
    const { error } = await supabase.from("discussion_posts").delete().eq("id", post.id);
    if (error) setFailure(friendlyError(error));
    else reload();
  };

  return (
    <div className="stack">
      <button type="button" className="btn btn--ghost btn--sm" onClick={backToList}>← All threads in this room</button>
      <div className="cluster cluster--between">
        <h2 style={{ fontSize: "var(--text-xl)" }}>{thread?.title ?? "Thread"}</h2>
        {thread?.is_locked ? <Badge tone="neutral"><Lock size={11} aria-hidden /> Locked by the moderators</Badge> : null}
      </div>
      <div className="card card--flush">
        <div className="card__body"><strong>{thread?.author_name}</strong><p className="post__body">{thread?.body}</p></div>{posts.map((post) => (
          <article key={post.id} className="post" style={{ padding: "var(--space-4) var(--space-6)" }}>
            <Avatar name={post.author_name} size="md" />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="post__head">
                <strong>{post.author_name}{post.author_id === me ? " (you)" : ""}</strong>
                <span>{relative(post.created_at)}</span>
                {post.is_answer ? <Badge tone="green">Answer</Badge> : null}
                
              </div>
              {post.is_removed ? (
                <p className="post__body muted" style={{ fontStyle: "italic" }}>This post was removed by the moderators.</p>
              ) : (
                <p className="post__body">{post.body}</p>
              )}
              <div className="cluster" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => onReport({ post_id: post.id, label: `a post by ${post.author_name}` })}><Flag size={14} aria-hidden /> Report</button>
                {post.author_id === me && !post.is_removed  ? (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => removeOwn(post)}>Delete</button>
                ) : null}
              </div>
            </div>
          </article>
        ))}
      </div>
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      {thread?.is_locked ? <Notice tone="info">This thread is locked. You can still report it.</Notice> : (
      <form className="card card--pad-sm stack" onSubmit={reply}>
        <Field label="Reply">
          <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} maxLength={10000} placeholder="Add to the discussion…" />
        </Field>
        <div className="cluster cluster--between">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onReport({ thread_id: currentId, label: "this thread" })}><Flag size={14} aria-hidden /> Report thread</button>
          <Button type="submit" loading={busy} disabled={!draft.trim()} icon={<Send size={16} aria-hidden />}>Reply</Button>
        </div>
      </form>
      )}
    </div>
  );
}
