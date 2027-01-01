// Support: a request the academy's support team answers, tracked to resolution.
// Raising one is a Premium feature of the package access rules, checked by the database.
import { useEffect, useState, type FormEvent } from "react";
import { LifeBuoy, Plus, Send } from "lucide-react";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { dateTime, titleCase } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, Loading, Notice, Select, Textarea, useToast } from "../../components/ui";
import type { SupportReply, SupportRequest } from "../../lib/types";
import { NotEnrolled, useStudent } from "./shared";

const CATEGORIES = ["general", "payment", "live_class", "assignment", "mentorship", "account", "technical"];
const STATUS: Record<string, { label: string; tone: "blue" | "green" | "gold" | "neutral" }> = {
  open: { label: "Open", tone: "blue" },
  in_progress: { label: "Being handled", tone: "gold" },
  resolved: { label: "Resolved", tone: "green" },
  closed: { label: "Closed", tone: "neutral" },
};

export default function SupportPage() {
  usePageTitle("Support");
  const student = useStudent();
  const s = student.data;
  const page = useData(() => loadRequests(), [], { enabled: Boolean(s?.enrolment) });
  const [compose, setCompose] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const requests = page.data ?? [];
  const open = requests.find((request) => request.id === openId) ?? null;

  return (
    <AppShell
      area="student"
      title="Support"
      description="One-to-one help from the academy's support team."
      actions={<Button variant="primary" icon={<Plus size={16} aria-hidden />} onClick={() => setCompose(true)}>New request</Button>}
    >
      {student.initialLoading || page.initialLoading ? <Loading label="Loading your requests…" /> : null}
      {student.error || page.error ? <Notice tone="danger" title="Your requests could not be loaded">{student.error ?? page.error}</Notice> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {s && s.enrolment && !s.features.premium_support ? (
        <Notice tone="info" title="Personal support is part of the Premium package">You can read any request you already have. To raise new ones, contact the academy about moving to Premium.</Notice>
      ) : null}
      {page.data && requests.length === 0 ? (
        <EmptyState icon={<LifeBuoy size={24} />} title="No requests yet" description="When something is blocking you, raise a request here. It is tracked until it is resolved." />
      ) : null}
      <div className="list-rows card" style={{ padding: "0 var(--space-6)" }}>
        {requests.map((request) => {
          const state = STATUS[request.status] ?? { label: request.status, tone: "neutral" as const };
          return (
            <div key={request.id} className="list-row">
              <LifeBuoy size={18} className="muted" aria-hidden />
              <div className="list-row__main">
                <button type="button" className="list-row__title" style={{ display: "block", textAlign: "left", background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => setOpenId(request.id)}>{request.subject}</button>
                <div className="list-row__meta">{titleCase(request.category)} · raised {dateTime(request.created_at)}</div>
              </div>
              {request.priority === "high" ? <Badge tone="red">High</Badge> : null}
              <Badge tone={state.tone}>{state.label}</Badge>
            </div>
          );
        })}
      </div>

      <Dialog open={compose} onClose={() => setCompose(false)} title="Raise a support request" description="Say what you were trying to do and what happened; a screenshot description helps too.">
        <NewRequestForm canRaise={Boolean(s?.features.premium_support)} onDone={() => { setCompose(false); page.reload(); }} />
      </Dialog>
      <Dialog open={Boolean(open)} onClose={() => setOpenId(null)} title={open?.subject ?? ""} description={open ? `Raised ${dateTime(open.created_at)}` : undefined} wide>
        {open ? <RequestThread request={open} reload={page.reload} /> : null}
      </Dialog>
    </AppShell>
  );
}

async function loadRequests(): Promise<SupportRequest[]> {
  const { data, error } = await supabase.from("support_requests").select("id,student_id,category,subject,body,status,priority,assigned_to,resolution_note,created_at,updated_at").order("created_at", { ascending: false });
  if (error) throw error;
  return data as SupportRequest[];
}

function NewRequestForm({ canRaise, onDone }: { canRaise: boolean; onDone: () => void }) {
  const toast = useToast();
  const [values, setValues] = useState({ subject: "", category: "general", body: "" });
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (field: keyof typeof values) => (event: { target: { value: string } }) => setValues((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (values.subject.trim().length < 4) return setFailure("Give the request a short subject.");
    if (values.body.trim().length < 10) return setFailure("Describe the problem in a little more detail.");
    setBusy(true);
    setFailure(null);
    try {
      const { error } = await supabase.from("support_requests").insert({ subject: values.subject.trim(), category: values.category, body: values.body.trim() });
      if (error) throw error;
      toast("Your request is with the support team.");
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
      {!canRaise ? <Notice tone="warning" title="Premium feature">Raising new requests is part of the Premium package. The database will decline this unless your package includes it.</Notice> : null}
      <Field label="Subject" required>
        <Input value={values.subject} onChange={set("subject")} maxLength={200} />
      </Field>
      <Field label="What is it about?" required>
        <Select value={values.category} onChange={set("category")}>
          {CATEGORIES.map((category) => <option key={category} value={category}>{titleCase(category)}</option>)}
        </Select>
      </Field>
      <Field label="Describe the problem" required hint="What happened, what you expected, and anything you already tried.">
        <Textarea value={values.body} onChange={set("body")} rows={5} maxLength={5000} />
      </Field>
      <div className="cluster cluster--between">
        <span className="muted small">Never post passwords or payment details here.</span>
        <Button type="submit" loading={busy} icon={<Send size={16} aria-hidden />}>Send request</Button>
      </div>
    </form>
  );
}

function RequestThread({ request, reload }: { request: SupportRequest; reload: () => void }) {
  const [replies, setReplies] = useState<SupportReply[] | null>(null);
  const [authors, setAuthors] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data, error } = await supabase.from("support_replies").select("id,request_id,author_id,body,is_internal_note,created_at").eq("request_id", request.id).order("created_at");
    if (error) return setFailure(friendlyError(error));
    const rows = data as SupportReply[];
    setReplies(rows.filter((row) => !row.is_internal_note));
    const known = rows.filter((row) => !row.is_internal_note).map((row) => row.author_id);
    if (known.length > 0) {
      const { data: people } = await supabase.from("profiles").select("id,full_name").in("id", known);
      setAuthors(Object.fromEntries(((people ?? []) as Array<{ id: string; full_name: string }>).map((person) => [person.id, person.full_name])));
    }
  };
  useEffect(() => {
    setReplies(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.id]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    setFailure(null);
    try {
      const { error } = await supabase.from("support_replies").insert({ request_id: request.id, body });
      if (error) throw error;
      setDraft("");
      await load();
      reload();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  const state = STATUS[request.status] ?? { label: request.status, tone: "neutral" as const };
  return (
    <div className="stack">
      <div className="cluster">
        <Badge tone={state.tone}>{state.label}</Badge>
        <span className="muted small">{titleCase(request.category)}</span>
      </div>
      <p className="small" style={{ whiteSpace: "pre-line", color: "#33415e" }}>{request.body}</p>
      {request.resolution_note ? <div className="notice notice--success"><div className="notice__text"><strong className="notice__title">How it was resolved</strong><div>{request.resolution_note}</div></div></div> : null}
      <div className="stack stack--sm">
        {replies === null ? <Loading label="Loading the conversation…" /> : null}
        {failure ? <Notice tone="danger">{failure}</Notice> : null}
        {(replies ?? []).map((reply) => (
          <div key={reply.id} className="message">
            <div style={{ minWidth: 0 }}>
              <div className="message__author">{authors[reply.author_id] ?? "Support"} · {dateTime(reply.created_at)}</div>
              <div className="message__body">{reply.body}</div>
            </div>
          </div>
        ))}
      </div>
      {request.status === "resolved" || request.status === "closed" ? null : (
        <form className="stack stack--sm" onSubmit={send}>
          <Field label="Add to the conversation">
            <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} maxLength={5000} />
          </Field>
          <div><Button type="submit" loading={busy} size="sm" icon={<Send size={16} aria-hidden />} disabled={!draft.trim()}>Send</Button></div>
        </form>
      )}
    </div>
  );
}
