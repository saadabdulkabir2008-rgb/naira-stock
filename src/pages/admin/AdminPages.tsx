import { PORTAL_NAV } from "../../lib/navigation";
import {Activities} from "./Activities";
import {LessonStudio} from "../../components/LessonFiles";
import { Link } from "../../lib/router";
import { useSession } from "../../lib/session";
import { Catalogue } from "./Catalogue";
import { useState, type FormEvent } from "react";
import { useData } from "../../lib/data";
import { callFunction, friendlyError, supabase } from "../../lib/supabase";
import { dateTime, money } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, Field, Grid, Input, Loading, Notice, Select, Stat, Table, Textarea, useToast, type Column } from "../../components/ui";

const TITLES: Record<string, [string, string]> = {
  overview:["Admin dashboard","Choose a task below. You can return here by selecting Dashboard."],students:["Students","Student accounts and enrolments."],staff:["Accounts","Create student and admin accounts."],
  cohorts:["Cohorts","Cohort dates, status and capacity."],curriculum:["Curriculum","Courses, modules and lesson structure."],videos:["Lesson content","Manage videos, notes and downloads for each lesson."],
  history:["Cohort 1 & academy history","Publish approved records on the About page."],packages:["Packages & offers","Standard and Premium prices and promotions."],website:["Website content","Published public programme and academy content."],
  market:["Market data","Published datasets and source information."],certificates:["Certificates","Issued, revoked and eligible certificates."],internships:["Internships","Internship opportunities and applications."],
  audit:["Audit log","Security-sensitive system activity."],settings:["Payment settings","Manage the receiving account and public contact number."],profile:["My profile","Your command-centre account."],
};

export default function AdminPage({ mode }: { mode: string }) {
  const [title, description] = TITLES[mode] ?? ["Command centre","Academy management."];
  usePageTitle(title);
  const editing = ["videos","curriculum","packages","cohorts","website","history"].includes(mode);
  const page = useData(() => editing ? Promise.resolve(null) : loadAdmin(mode), [mode]);
  return (
    <AppShell area="admin" title={title} description={description}>
      {mode==="overview" && <AdminTasks />}
      {mode==="videos"?<LessonStudio/>:editing && <Catalogue key={mode} mode={mode} />}
      {page.initialLoading ? <Loading label={`Loading ${title.toLowerCase()}…`} /> : null}
      {page.error ? <Notice tone="danger" title={`${title} could not be loaded`}>{page.error}</Notice> : null}
      {["market","internships","certificates"].includes(mode)&&<Activities key={mode} mode={mode} reload={page.reload}/>}
      {mode === "staff" && page.data ? <StaffManager reload={page.reload} /> : null}
      {mode === "settings" && page.data ? <SettingsManager data={page.data} reload={page.reload} /> : null}
      {mode === "profile" ? <ProfileCard /> : null}
      {mode === "overview" && page.data ? <Overview data={page.data} /> : null}
      {!editing && !["market","internships"].includes(mode) && mode !== "staff" && mode !== "settings" && mode !== "profile" && mode !== "overview" && page.data ? <AdminTable mode={mode} data={page.data} reload={page.reload} /> : null}
    </AppShell>
  );
}

async function loadAdmin(mode: string): Promise<any> {
  if (mode === "overview") {
    const names = ["profiles","applications","payments","enrolments","certificates","support_requests"];
    const results = await Promise.all([...names.map(name=>{const q=supabase.from(name).select("id",{count:"exact"});return (name==="profiles"?q.eq("role","student"):q).limit(1)}),supabase.from("payments").select("id",{count:"exact"}).eq("status","pending_verification").limit(1)]);
    const error = results.find((result) => result.error)?.error;
    if (error) throw error;
    return { counts: results.map((result) => result.count ?? "—") };
  }
  const config: Record<string,[string,string]> = {
    students:["profiles","id,full_name,email,phone,role,is_active,student_identifier,created_at"],cohorts:["cohorts","id,name,status,start_date,end_date,capacity,registration_deadline"],
    curriculum:["courses","id,title,summary,order_index,is_published"],videos:["videos","id,lesson_id,title,status,processing_status,is_premium_only,cohort_id,sort_order"],
    packages:["packages","id,code,name,tier_label,original_price,discount_percent,is_available,is_published,order_index"],website:["website_content","id,kind,title,status,published_at,sort_order"],
    market:["market_datasets","id,market,symbol,company_name,currency,data_type,as_of,source_name,is_published"],certificates:["certificates","id,certificate_number,recipient_name,status,issue_date,final_score"],
    internships:["internship_opportunities","id,title,organisation,status,positions,opens_at,closes_at"],audit:["audit_logs","id,actor_id,action,resource_type,resource_id,created_at"],
  };
  if(mode==="students"){
 const [users,apps,plans,enrolments]=await Promise.all([supabase.from("profiles").select("id,full_name,email,is_active,student_identifier").eq("role","student").order("full_name"),supabase.from("applications").select("student_id,package_id,status").order("created_at",{ascending:false}),supabase.from("packages").select("id,name"),supabase.from("enrolments").select("student_id,package_id,status").order("created_at",{ascending:false})]);
 for(const result of [users,apps,plans,enrolments])if(result.error)throw result.error;
 return users.data?.map(u=>{const row=enrolments.data?.find(e=>e.student_id===u.id)??apps.data?.find(a=>a.student_id===u.id);return {id:u.id,student:u.full_name,student_id:u.student_identifier??"Pending verification",email:u.email,package:plans.data?.find(p=>p.id===row?.package_id)?.name??"—",status:row?.status?.replaceAll("_"," ")??"Registered",active:u.is_active}})??[];
 }
 if (mode === "staff") {
    const { data, error } = await supabase.from("profiles").select("id,full_name,email,role,is_active").neq("role","student").order("full_name");
    if (error) throw error;
    return data ?? [];
  }
  if (mode === "settings") {
    const [academy, bank] = await Promise.all([
 supabase.from("academy_settings").select("id,enquiry_phone").maybeSingle(),
 supabase.from("payment_settings").select("id,bank_name,account_name,account_number,is_active,updated_at").maybeSingle()
 ]);
 if(academy.error||bank.error)throw academy.error||bank.error;
 return {academy:academy.data,bank:bank.data};
 }
  const entry = config[mode];
  if (!entry) return [];
  const orderBy: Record<string,string> = {
    students:"full_name", cohorts:"start_date", curriculum:"order_index", videos:"sort_order",
    packages:"order_index", website:"sort_order", market:"symbol", certificates:"issue_date",
    internships:"opens_at", audit:"created_at",
  };
  const listing = supabase.from(entry[0]).select(entry[1]); if(mode==="students") listing.eq("role","student"); const {data,error}=await listing.order(orderBy[mode] ?? "id",{ascending:true});
  if (error) throw error;
  return data ?? [];
}

function AdminTasks() {
  const {role,isCeo}=useSession();
  const tasks = [
    ["/instructor/sessions","Go live or schedule a class","Teach now, plan a class or return to a live room."],
    
    ["/admin/videos","Upload lesson materials","Choose a lesson to add a video, notes or files."],
    
    ["/admin/students","Student IDs","View verified students and their NSA-FIRSTNAME-001 IDs."],
    ["/admin/staff",isCeo?"Create an admin or student":"Create a student account","Enter a name and email to set up access."],
    ["/admin/certificates","Certificates","Select a premium design and publish certificates for a cohort."],
    ["/finance","Review payments","Check transfers and approve or reject payments."],
    ["/admin/packages","Edit packages","Change prices and discounts."],
    ["/instructor/grading","Review coursework","Manage assignments and quizzes."],
    ["/admin/research","Review analysis","Check research, charts, risk plans and portfolios."],
    ["/admin/studio","Cohort selection banners","Create and publish shareable Cohort 2 selection cards."],
    ["/admin/originals","Cohort 1 certificates","Check originals, assign holders and review consent."],
    ["/support/requests","Help students","Read and reply to support requests."]
  ];
  const available=PORTAL_NAV.filter(item=>!item.roles || (role!==null && item.roles.includes(role)));
  return <section className="admin-start" aria-label="Admin tasks">
    <div className="task-intro"><strong>What do you want to do?</strong><Link to="/admin/guide">How to use this dashboard →</Link></div>
    <div className="task-grid">{tasks.map(([url,label,hint])=>{
      const entry=available.find(item=>item.to===url);
      if(!entry)return null;
      return <Link key={url} to={url}><entry.icon size={21} aria-hidden/><span><strong>{label}</strong><small>{hint}</small></span></Link>
    })}</div>
    <details><summary>More admin tools</summary><div className="task-grid">{available.filter(item=>item.to!=="/admin"&&!tasks.some(([url])=>url===item.to)).map(item=><Link key={item.to} to={item.to}><item.icon size={18}/>{item.label}</Link>)}</div></details>
  </section>
}

function Overview({data}:{data:{counts:number[]}}){
 const [people,applications,payments,enrolments,certificates,support,pending]=data.counts;
 return <div className="stack stack--lg">
 <div className="portal-banner"><div><small>PAYMENT REVIEW</small><h2>{pending===0?"No transfers awaiting review":pending+" transfer"+(pending===1?"":"s")+" awaiting review"}</h2><p>Match the reference, payer and amount before granting access.</p></div><Link className="btn btn--gold btn--md" to="/finance">Review payments →</Link></div>
 <div className="portal-links">{[["Students","/admin/students",people],["Applications","/admin/students",applications],["Payments","/finance/history",payments],["Enrolments","/admin/students",enrolments],["Certificates","/admin/certificates",certificates],["Support requests","/support/requests",support]].map(([name,to,n])=><Link key={name} to={String(to)}><span>{name} ↗</span><strong>{n}</strong></Link>)}</div>
 </div>
}
function ProfileCard() {
  const page = useData(async () => (await supabase.auth.getUser()).data.user, []);
  return <Card title="Signed-in account" flush><div className="card__body"><p className="mono">{page.data?.email ?? "Loading…"}</p></div></Card>;
}

function StaffManager({ reload }: { reload:()=>void }) {
  const { isCeo } = useSession();
  const [link,setLink]=useState("");
  const toast = useToast();
  const [values,setValues] = useState({ full_name:"",email:"",role:"student" });
  const [failure,setFailure] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const submit = async (event:FormEvent) => {
    event.preventDefault(); setFailure(null);
    if (values.full_name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email)) return setFailure("Enter a full name and valid email.");
    setBusy(true);
    try {
      setLink("");
      const {data,error}=await supabase.rpc("issue_account",{p_email:values.email.trim().toLowerCase(),p_name:values.full_name.trim(),p_role:values.role});
      if(error||!data) throw error||Error("No link created.");
      setLink(data);
      toast("Temporary password created.");
      setValues({full_name:"",email:"",role:"student"}); reload();
    } catch(cause){setFailure(friendlyError(cause));} finally{setBusy(false);}
  };
  return <Card title="Create an account" description="Use an existing email address. The recipient sets their own password." flush><form className="card__body stack" onSubmit={submit}>{failure?<Notice tone="danger">{failure}</Notice>:null}<div className="grid grid--3"><Field label="Full name" required><Input value={values.full_name} onChange={(event)=>setValues({...values,full_name:event.target.value})}/></Field><Field label="Email" required><Input type="email" value={values.email} onChange={(event)=>setValues({...values,email:event.target.value})}/></Field><Field label="Role" required><Select value={values.role} onChange={(event)=>setValues({...values,role:event.target.value})}><option value="student">Student</option>{isCeo && <option value="admin">Admin</option>}</Select></Field></div><div className="right"><Button type="submit" loading={busy}>Create account</Button></div>{link&&<Notice tone="warning"><p>Give this temporary password only to the account holder. It expires in 48 hours.</p><Input aria-label="Temporary password" readOnly value={link} onFocus={e=>e.target.select()}/><Button type="button" onClick={()=>setLink("")}>Hide password</Button></Notice>}</form></Card>;
}

function SettingsManager({ data,reload }: { data:any;reload:()=>void }) {
 const {role,profile}=useSession();
 const toast=useToast();
 const [phone,setPhone]=useState(data.academy?.enquiry_phone??"");
 const [busy,setBusy]=useState(false);
 const [failure,setFailure]=useState("");
 const bank=data.bank;
 if(role!=="ceo")return <Notice tone="info">Only the main admin can manage the receiving account and public contact information.</Notice>;
 async function save(payment:boolean){
 if(payment&&!window.confirm(bank.is_active?"Pause student transfers?":"Confirm the displayed bank details and enable transfers?"))return;
 setBusy(true);setFailure("");
 try{
 const result=payment?await supabase.from("payment_settings").update({is_active:!bank.is_active,verified_at:bank.is_active?null:new Date().toISOString(),verified_by:bank.is_active?null:profile?.id}).eq("id",bank.id).eq("updated_at",bank.updated_at).select("id").single():await supabase.from("academy_settings").update({enquiry_phone:phone.trim()||null,enquiry_phone_published:Boolean(phone.trim())}).eq("id",true).select("id").single();
 if(result.error)throw result.error;
 toast("Settings saved.");reload()
 }catch(e){setFailure(friendlyError(e))}finally{setBusy(false)}
 }
 return <div className="stack">{failure&&<Notice tone="danger">{failure}</Notice>}
 <Grid columns={2}><Card title="Student transfers" flush><div className="card__body stack">
 {bank?<><div><Badge tone={bank.is_active?"green":"neutral"}>{bank.is_active?"Accepting transfers":"Transfers paused"}</Badge></div>
 <div className="account-panel"><small>{bank.bank_name}</small><strong>{bank.account_number}</strong>{bank.account_name}</div>
 <p className="small muted">Students see this account when they apply. Confirm each transfer against your bank statement.</p>
 <Button variant="secondary" loading={busy} onClick={()=>save(true)}>{bank.is_active?"Pause transfers":"Confirm and enable transfers"}</Button>
 <Link to="/finance">Review student payments →</Link></>:<Notice tone="warning">No receiving account has been configured.</Notice>}
 </div></Card><Card title="Academy contact" flush><div className="card__body stack"><Field label="Public enquiry phone" hint="Clear this field to hide the number."><Input type="tel" value={phone} onChange={e=>setPhone(e.target.value)}/></Field><Button loading={busy} onClick={()=>save(false)}>Save contact</Button>
 <Link to="/admin/packages">Manage packages and pricing →</Link><Link to="/admin/cohorts">Manage enrolment dates →</Link></div></Card></Grid></div>
}

function AdminTable({ mode,data,reload }: { mode:string;data:any[];reload:()=>void }) {
  const [search,setSearch]=useState("");
  if (mode === "videos") return <VideoLibrary rows={data} reload={reload} />;
  if (!Array.isArray(data) || data.length===0) return <Card><div className="card__body"><p className="muted">Nothing has been created in this section yet.</p></div></Card>;
  const keys=Object.keys(data[0]).filter((key)=>!["id","created_at","updated_at"].includes(key)).slice(0,6);
  const columns:Column<any>[] = keys.map((key)=>({key,label:key.replace(/_/g," "),render:(row:any)=>typeof row[key]==="boolean"?<Badge tone={row[key]?"green":"neutral"}>{row[key]?"Yes":"No"}</Badge>:row[key]===null||row[key]===""?"—":String(row[key]).slice(0,120)}));
  return <div className="stack"><Input aria-label="Search records" placeholder="Search records…" value={search} onChange={e=>setSearch(e.target.value)}/><Card flush><Table rows={data.filter(row=>keys.some(k=>String(row[k]).toLowerCase().includes(search.toLowerCase())))} rowKey={(row)=>row.id} columns={columns}/></Card></div>;
}

type VideoRow = {
  id:string; lesson_id:string; title:string; status:string; processing_status:string;
  is_premium_only:boolean; cohort_id:string|null;
};

function VideoLibrary({rows,reload}:{rows:VideoRow[];reload:()=>void}) {
  const options = useData(async () => {
    const [lessons,cohorts] = await Promise.all([
      supabase.from("lessons").select("id,title").order("title"),
      supabase.from("cohorts").select("id,name").order("name")
    ]);
    if (lessons.error || cohorts.error) throw lessons.error || cohorts.error;
    return { lessons:lessons.data ?? [], cohorts:cohorts.data ?? [] };
  }, []);
  const [stage,setStage] = useState("");
  const [failure,setFailure] = useState("");
  const toast = useToast();
  async function run(action:()=>Promise<void>) {
    if (stage) return;
    setFailure("");
    try { await action(); }
    catch (error) { setFailure(friendlyError(error)); }
    finally { setStage(""); reload(); }
  }
  async function verify(video_id:string) {
    setStage("Checking video…");
    const check = await callFunction<{status:string;reason?:string}>("video-complete",{video_id});
    if (check.status !== "ready") throw new Error(check.reason || "Verification failed.");
    toast("Video verified. Review the draft before publishing.");
  }
  function upload(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = fields.get("video");
    if (!(file instanceof File) || !file.size) return setFailure("Choose a non-empty video.");
    void run(async () => {
      setStage("Creating draft…");
      const draft = await callFunction<{video_id:string;upload:{url:string;headers:Record<string,string>}}>("video-upload",{
        title:fields.get("title"),lesson_id:fields.get("lesson"),cohort_id:fields.get("cohort"),
        is_premium_only:fields.has("premium"),original_filename:file.name,file_size:file.size,content_type:file.type
      });
      setStage("Uploading video…");
      const result = await fetch(draft.upload.url,{method:"PUT",headers:draft.upload.headers,body:file});
      if (!result.ok) throw new Error("Upload failed. The draft remains private.");
      await verify(draft.video_id);
      form.reset();
    });
  }
  function change(row:VideoRow,status:string) {
    void run(async () => {
      setStage("Saving visibility…");
      const {error} = await supabase.from("videos").update({status}).eq("id",row.id).eq("status",row.status).select("id").single();
      if(error) throw error;
      toast("Video visibility updated.");
    });
  }
  return <div className="stack">
    {options.error || failure ? <Notice tone="danger">{options.error || failure}</Notice> : null}
    <Card title="Upload a lesson video">
      <form className="stack" onSubmit={upload}>
        <Field label="Title"><Input name="title" required minLength={3} maxLength={200}/></Field>
        <Field label="Lesson"><Select name="lesson" required defaultValue="">
          <option value="">Choose a lesson</option>
          {options.data?.lessons.map(l=><option key={l.id} value={l.id}>{l.title}</option>)}
        </Select></Field>
        <Field label="Cohort"><Select name="cohort" defaultValue="">
          <option value="">All eligible cohorts</option>
          {options.data?.cohorts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </Select></Field>
        <label><input type="checkbox" name="premium"/> Premium only</label>
        <Field label="MP4 or WebM"><Input type="file" name="video" required accept="video/mp4,video/webm"/></Field>
        <Button type="submit" disabled={!!stage || !options.data?.lessons.length}>Upload private draft</Button>
      </form>
    </Card>
    <div role="status">{stage}</div>
    {rows.map(row=><Card key={row.id} title={row.title}>
      <p>{options.data?.lessons.find(l=>l.id===row.lesson_id)?.title} · {row.is_premium_only?"Premium":"Both packages"} · {row.cohort_id ? options.data?.cohorts.find(c=>c.id===row.cohort_id)?.name ?? "Restricted cohort":"All eligible cohorts"}</p>
      <div className="cluster">
        <Badge>{row.status}</Badge><Badge>{row.processing_status}</Badge>
        {row.processing_status==="awaiting_upload" && <Button disabled={!!stage} onClick={()=>run(()=>verify(row.id))}>Check upload</Button>}
        {row.processing_status==="ready" && (["published","scheduled"].includes(row.status)
          ? <Button disabled={!!stage} onClick={()=>change(row,"unpublished")}>Unpublish</Button>
          : <Button disabled={!!stage} onClick={()=>change(row,"published")}>Publish</Button>)}
        {row.status!=="archived" && <Button disabled={!!stage} onClick={()=>change(row,"archived")}>Archive</Button>}
      </div>
    </Card>)}
  </div>;
}


