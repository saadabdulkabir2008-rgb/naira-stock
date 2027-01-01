import {Placement} from "../../components/Placement"
import {Code,verify} from "../../components/studioShared";
import Eligibility from "../../components/Eligibility";
import { useState, type FormEvent } from "react";
import { Briefcase, FileText, Plus, Send, Award } from "lucide-react";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { dateShort, dateTime } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Loading, Notice, Textarea, useToast } from "../../components/ui";
import type { CapstoneProject, Certificate, InternshipOpportunity } from "../../lib/types";
import { NotEnrolled, useStudent } from "./shared";

export function WorkspacesPage() {
  usePageTitle("Analysis workspaces");
  const student = useStudent();
  const s = student.data;
  const data = useData(async () => {
    const [workspaces, datasets] = await Promise.all([
      supabase.from("research_reports").select("id,title,market,symbol,status,sections,created_at").order("created_at", { ascending: false }),
      supabase.from("market_datasets").select("id,market,symbol,company_name,title,data_type,as_of,source_name,description").eq("is_published", true).order("market").order("symbol"),
    ]);
    if (workspaces.error) throw workspaces.error;
    if (datasets.error) throw datasets.error;
    return { workspaces: workspaces.data ?? [], datasets: datasets.data ?? [] };
  }, [s?.enrolment?.id], { enabled: Boolean(s?.enrolment) });
  const [title, setTitle] = useState("");
  const [market,setMarket]=useState("NGX"); const [editingId,setEditingId]=useState("");const [symbol, setSymbol] = useState("");
  const [body, setBody] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 3) return setFailure("Give the workspace a title.");
    setBusy(true); setFailure(null);
    try {
      const patch={title:title.trim(),symbol:symbol.trim().toUpperCase(),market,sections:{...data.data?.workspaces.find((w:any)=>w.id===editingId)?.sections,notes:body.trim()}};
      const {error}=await (editingId?supabase.from("research_reports").update(patch).eq("id",editingId):supabase.from("research_reports").insert(patch)).select("id").single();
      if(!error)setEditingId("");
      if (error) throw error;
      toast("Workspace saved.");
      setTitle(""); setSymbol(""); setBody(""); data.reload();
    } catch (cause) { setFailure(friendlyError(cause)); } finally { setBusy(false); }
  };

  return (
    <AppShell area="student" title="Market analysis workspaces" description="Fundamental, technical and risk work for NGX and US examples.">
      {student.initialLoading || data.initialLoading ? <Loading label="Loading workspaces…" /> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      {data.error&&<Notice tone="danger">{data.error}</Notice>}{data.data ? (
        <div className="grid grid--2" style={{ alignItems: "start" }}>
          <Card title={editingId?"Edit analysis":"New analysis"} flush>
            <form className="card__body stack" onSubmit={submit}>
              <Field label="Workspace title" required><Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} /></Field>
              <Field label="Market"><Select value={market} onChange={e=>setMarket(e.target.value)}><option>NGX</option><option>US</option></Select></Field><Field label="Instrument symbol" hint="For example DANGCEM or PG."><Input required value={symbol} onChange={(event) => setSymbol(event.target.value)} maxLength={30} /></Field>
              <Field label="Analysis notes" hint="Document assumptions, evidence and risk."><Textarea value={body} onChange={(event) => setBody(event.target.value)} rows={7} maxLength={20000} /></Field>
              <div className="cluster cluster--between"><span className="muted small">Saved as your private draft.</span><Button type="submit" loading={busy} icon={<Plus size={16} />}>{editingId?"Save changes":"Create workspace"}</Button></div>
            </form>
          </Card>
          <Card title="Published market datasets" description="Use only the labels and sources shown." flush>
            <div className="card__body stack">
              {data.data.datasets.length === 0 ? <p className="muted small">No published datasets yet.</p> : null}
              {data.data.datasets.map((dataset: any) => (
                <div key={dataset.id} className="notice notice--info"><div className="notice__text"><strong className="notice__title">{dataset.symbol} · {dataset.company_name}</strong><div>{dataset.market} · {dataset.data_type} · {dataset.source_name || "Source not stated"} · as of {dataset.as_of || "unknown"}</div><p>{dataset.description}</p></div></div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}
      {data.data?.workspaces.length ? (
        <Card title="Your workspaces" flush>
          <div className="card__body stack">
            {data.data.workspaces.map((workspace: any) => (
              <div key={workspace.id} className="card card--pad-sm"><div className="card__body"><div className="cluster cluster--between"><strong>{workspace.title}</strong><Badge tone="neutral">{workspace.status}</Badge></div>{workspace.symbol ? <p className="small muted">{workspace.symbol} · {workspace.market}</p> : null}<p className="small" style={{ whiteSpace: "pre-line", marginTop: 8 }}>{workspace.sections?.notes || "No notes yet."}</p>{workspace.status==="draft"&&<Button variant="secondary" onClick={()=>{setEditingId(workspace.id);setMarket(workspace.market);setTitle(workspace.title);setSymbol(workspace.symbol);setBody(workspace.sections.notes??"");window.scrollTo(0,0)}}>Edit draft</Button>}</div></div>
            ))}
          </div>
        </Card>
      ) : null}
    </AppShell>
  );
}

export function CertificatesPage() {
  usePageTitle("Certificates");
  const [downloading,setDownloading]=useState("");
  const [downloadError,setDownloadError]=useState("");
  async function download(id:string) {
    setDownloading(id);
    setDownloadError("");
    try {
      const {data,error}=await supabase.rpc("certificate_document",{p_certificate_id:id});
      if(error || !data || data.id!==id || data.status!=="issued") throw new Error();
      const {buildCertificatePdf}=await import("../../../supabase/functions/_shared/certificate");
      const bytes=buildCertificatePdf(data,"NairaStock Academy",window.location.origin+"/verify");
      const href=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}));
      const link=document.createElement("a");
      link.href=href;
      link.download="NairaStock-Certificate-"+data.certificate_number+".pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(href),60000);
    } catch {
      setDownloadError("Could not download the certificate. Refresh to check its status and try again.");
    } finally { setDownloading(""); }
  }
  const student = useStudent();
  const s = student.data;
  const page = useData(async () => {
    const { data, error } = await supabase.from("certificates").select("id,student_id,certificate_number,recipient_name,status,issue_date,final_score,certificate_design,issued_at,revocation_reason").order("issued_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as Certificate[];
  }, [s?.enrolment?.id], { enabled: Boolean(s?.enrolment) });
  return (
    <AppShell area="student" title="My certificates" description="View and download certificates issued for your current programme.">
      {page.error&&<Notice tone="danger">{page.error}</Notice>}{student.initialLoading || page.initialLoading ? <Loading label="Loading certificates…" /> : null}
      
      {page.data && s?.enrolment && !page.data.some(c=>c.status==="issued") && <Eligibility student={s.enrolment.student_id} cohort={s.enrolment.cohort_id}/>}
      {downloadError && <Notice tone="danger">{downloadError}</Notice>}
      {page.data?.map((certificate) => (
        <Card key={certificate.id} title={`Certificate ${certificate.certificate_number}`} actions={<Badge tone={certificate.status === "issued" ? "green" : "red"}>{certificate.status}</Badge>} flush>
          <div className="card__body stack">
            <p><strong>{certificate.recipient_name}</strong></p>
            <p className="small muted">Issued {dateShort(certificate.issue_date)}{certificate.final_score !== null ? ` · final score ${certificate.final_score}%` : ""}</p>
            <div className="studio"><Code url={verify(certificate.certificate_number)}/></div>{certificate.status==="issued" && <Button disabled={!!downloading} onClick={()=>download(certificate.id)}>{downloading===certificate.id?"Preparing PDF…":"Download certificate"}</Button>}
            {certificate.revocation_reason ? <Notice tone="danger" title="Certificate revoked">{certificate.revocation_reason}</Notice> : null}
          </div>
        </Card>
      ))}
    </AppShell>
  );
}

export function CareerPage() {
  usePageTitle("Career & internship");
  const student = useStudent();
  const s = student.data;
  const page = useData(async () => {
    const [opportunities, applications] = await Promise.all([
      supabase.from("internship_opportunities").select("id,title,organisation,description,positions,opens_at,closes_at,status").eq("status", "open").order("opens_at"),
      supabase.from("internship_applications").select("id,opportunity_id,statement,status,review_note,created_at").order("created_at", { ascending: false }),
    ]);
    if (opportunities.error) throw opportunities.error;
    if (applications.error) throw applications.error;
    return { opportunities: (opportunities.data ?? []) as InternshipOpportunity[], applications: applications.data ?? [] };
  }, [s?.enrolment?.id], { enabled: Boolean(s?.enrolment) });
  const [selected, setSelected] = useState<string | null>(null);
  const [statement, setStatement] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const apply = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || statement.trim().length < 20) return setFailure("Choose an opportunity and explain why you are suitable.");
    setBusy(true); setFailure(null);
    try {
      const { error } = await supabase.rpc("apply_for_internship", { p_opportunity_id: selected, p_statement: statement.trim() });
      if (error) throw error;
      toast("Internship application submitted.");
      setSelected(null); setStatement(""); page.reload();
    } catch (cause) { setFailure(friendlyError(cause)); } finally { setBusy(false); }
  };

  return (
    <AppShell area="student" title="Career & internship" description="Competitive opportunities for eligible top graduates. No placement is guaranteed.">
      {page.error&&<Notice tone="danger">{page.error}</Notice>}{student.initialLoading || page.initialLoading ? <Loading label="Loading opportunities…" /> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      {s?.enrolment&&<Placement/>}
      {page.data?.opportunities.length === 0 ? <EmptyState icon={<Briefcase size={24} />} title="No opportunities open" description="Open internship opportunities will appear here when the academy publishes them." /> : null}
      {page.data?.opportunities.map((opportunity) => (
        <Card key={opportunity.id} title={opportunity.title} description={`${opportunity.organisation}${opportunity.positions ? ` · ${opportunity.positions} place(s)` : ""}`} flush>
          <div className="card__body stack">
            <p className="small muted">{opportunity.description}</p>
            {opportunity.closes_at ? <p className="small">Applications close {dateTime(opportunity.closes_at)}</p> : null}
            {selected === opportunity.id ? (
              <form className="stack" onSubmit={apply}>
                <Field label="Why are you suitable?" required><Textarea rows={6} value={statement} onChange={(event) => setStatement(event.target.value)} maxLength={5000} /></Field>
                <div className="cluster cluster--between"><Button variant="secondary" onClick={() => setSelected(null)}>Cancel</Button><Button type="submit" loading={busy} icon={<Send size={16} />}>Submit application</Button></div>
              </form>
            ) : <div><Button variant="secondary" size="sm" onClick={() => setSelected(opportunity.id)}>Apply</Button></div>}
          </div>
        </Card>
      ))}
    </AppShell>
  );
}

const capstoneFields={investment_research:"Investment research",fundamental_analysis:"Fundamental analysis",technical_analysis:"Technical analysis",portfolio_construction:"Portfolio construction",risk_management:"Risk management",investment_rationale:"Investment rationale"};
const fieldKeys=Object.keys(capstoneFields) as (keyof typeof capstoneFields)[];
function draftSections(saved:Record<string,string>={}){
 return {investment_research:saved.investment_research??saved.plan??"",fundamental_analysis:saved.fundamental_analysis??saved.analysis??"",technical_analysis:saved.technical_analysis??"",portfolio_construction:saved.portfolio_construction??saved.portfolio??"",risk_management:saved.risk_management??saved.risks??"",investment_rationale:saved.investment_rationale??""};
}
export function CapstonePage() {
  usePageTitle("Capstone project");
  const student = useStudent();
  const s = student.data;
  const page = useData(async () => {
    const { data, error } = await supabase.from("capstone_projects").select("id,student_id,cohort_id,title,sections,status,submitted_at,reviewer_feedback,score,reviewed_at").order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as CapstoneProject[];
  }, [s?.enrolment?.id], { enabled: Boolean(s?.enrolment) });
  const [title, setTitle] = useState("");
  const [sections, setSections] = useState(draftSections());
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const portfolios=useData(async()=>{
   const {data,error}=await supabase.from('portfolios').select('id,name,kind,base_currency,cash_balance,portfolio_holdings(symbol,quantity,average_price,rationale)')
   if(error)throw error;return data||[]
  },[s?.enrolment?.id],{enabled:Boolean(s?.enrolment)})
  const project = page.data?.[0] ?? null;
  const [editing, setEditing] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 5) return setFailure("Give the capstone a descriptive title.");
    setBusy(true); setFailure(null);
    try {
      if (project) {
        const { error } = await supabase.from("capstone_projects").update({ title: title.trim(), sections }).eq("id", project.id);
        if (error) throw error;
      } else if (s?.cohort) {
        const { error } = await supabase.from("capstone_projects").insert({ cohort_id: s.cohort.id, title: title.trim(), sections });
        if (error) throw error;
      }
      setEditing(false);toast("Capstone draft saved.");
      page.reload();
    } catch (cause) { setFailure(friendlyError(cause)); } finally { setBusy(false); }
  };

  const submit = async () => {
    if (!project) return;
    const missing=fieldKeys.filter(k=>(project.sections?.[k]??"").trim().length<40);if(missing.length)return setFailure("Edit and save at least 40 characters for "+missing.map(k=>capstoneFields[k]).join(", ")+".");
    setBusy(true); setFailure(null);
    try {
      const { error } = await supabase.rpc("submit_capstone", { p_capstone_id: project.id });
      if (error) throw error;
      toast("Your capstone is ready for review.");
      page.reload();
    } catch (cause) { setFailure(friendlyError(cause)); } finally { setBusy(false); }
  };

  return (
    <AppShell area="student" title="Capstone portfolio project" description="Prepare and submit the project required for certificate eligibility.">
      {page.error&&<Notice tone="danger">{page.error}</Notice>}{student.initialLoading || page.initialLoading ? <Loading label="Loading your capstone…" /> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      {page.data ? (
        project && !editing ? (
          <div className="stack">
            <Card title={project.title} description={`Status: ${project.status}`} actions={project.status === "approved" ? <Badge tone="green">Approved</Badge> : <Badge tone="blue">{project.status}</Badge>} flush>
              <div className="card__body stack">
                {project.reviewer_feedback ? <Notice tone="info" title="Reviewer feedback">{project.reviewer_feedback}</Notice> : null}
                {Object.entries(project.sections ?? {}).map(([name, value]) => <div key={name}><strong style={{ textTransform: "capitalize" }}>{name.replaceAll("_"," ")}</strong><p className="small muted" style={{ whiteSpace: "pre-line" }}>{value || "Not written yet."}</p></div>)}
                {["draft","revision_required","rejected"].includes(project.status) ? (
                  <div className="cluster">
                    <Button variant="secondary" onClick={() => { setTitle(project.title); setSections(draftSections(project.sections)); setEditing(true); }}>Edit draft</Button>
                    <Button onClick={submit} loading={busy}>Submit for review</Button>
                  </div>
                ) : null}
              </div>
            </Card>
          </div>
        ) : (
          <Card title={project ? "Edit capstone draft" : "Start your capstone"} flush>
            <form className="card__body stack" onSubmit={save}>
              <Field label="Project title" required><Input value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
              {portfolios.error&&<Notice tone="danger">{portfolios.error}</Notice>}
              {portfolios.data?.map((p:any)=><Button key={p.id} type="button" variant="secondary" onClick={()=>{
                const snapshot=[p.name+' · '+p.kind+' · '+p.base_currency+' · cash '+p.cash_balance,...p.portfolio_holdings.map((h:any)=>h.symbol+' · '+h.quantity+' units at '+h.average_price+' · '+(h.rationale||''))].join('\n')
                setSections(prev=>({...prev,portfolio_construction:[prev.portfolio_construction,snapshot].filter(Boolean).join('\n')}))
              }}>Add {p.base_currency} {p.kind} portfolio snapshot</Button>)}
              {fieldKeys.map((key) => (
                <Field key={key} label={capstoneFields[key]} hint={sections[key].trim().length+" characters · 40 required to submit"}><Textarea rows={5} value={sections[key]} onChange={(event) => setSections((current) => ({ ...current, [key]: event.target.value }))} /></Field>
              ))}
              <div className="cluster cluster--between"><span className="muted small">Save before submitting for review.</span><Button type="submit" loading={busy} icon={<FileText size={16} />}>Save draft</Button></div>
            </form>
          </Card>
        )
      ) : null}
    </AppShell>
  );
}

