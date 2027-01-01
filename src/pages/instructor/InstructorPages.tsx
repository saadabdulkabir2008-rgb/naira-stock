import {Activities,TeachingList} from "../admin/Activities";
import { Link, navigate } from "../../lib/router";
import { useState } from "react";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { dateTime } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, Field, Grid, Input, Loading, Notice, Select, Table, Textarea, useToast, type Column } from "../../components/ui";

export default function InstructorPage({mode}:{mode:string}) {
 const titles:Record<string,[string,string]>={root:["My cohorts","Teaching schedule and enrolment capacity."],grading:["Gradebook","Review and grade student submissions."],sessions:["Live classes","Start teaching now or set a date for later."],mentorship:["Mentorship","Available mentors and booked sessions."],guidance:["Student guidance","Set targeted work for students."],discussions:["Moderate discussions","Community threads and reports."],"market-data":["Market data","Publish clearly labelled datasets."],profile:["My profile","Your instructor account"]};
 const [title,description]=titles[mode]??["Instructor","Teaching workspace"];
 usePageTitle(title);
 const page=useData(()=>loadInstructor(mode),[mode]);
 return <AppShell area="instructor" title={title} description={description}>{["grading","guidance","discussions","mentorship"].includes(mode)&&<Activities key={mode} mode={mode} reload={page.reload}/>}{page.initialLoading?<Loading label="Loading teaching records…"/>:null}{page.error?<Notice tone="danger">{page.error}</Notice>:null}{mode==="root"&&page.data?<CohortsTable rows={page.data}/>:mode==="grading"&&page.data?<Grading rows={page.data} reload={page.reload}/>:mode==="sessions"&&page.data?<Sessions rows={page.data} reload={page.reload}/>:mode==="profile"?<Card title="Instructor account" flush><div className="card__body"><p className="muted">Academic and classroom access only.</p></div></Card>:mode==="guidance"?null:page.data&&["discussions","mentorship"].includes(mode)?<TeachingList mode={mode} rows={page.data} reload={page.reload}/>:page.data?<SimpleInstructorTable mode={mode} rows={page.data}/>:null}</AppShell>;
}

async function loadInstructor(mode:string){
 const table:Record<string,[string,string]>={
 root:["cohorts","id,name,status,start_date,capacity"],grading:["submissions","id,assignment_id,student_id,body,status,score,feedback,attempt,submitted_at,graded_at"],
 sessions:["class_sessions","id,cohort_id,host_instructor_id,title,description,room_kind,starts_at,duration_minutes,capacity,status,chart_symbol"],
 mentorship:["mentorship_sessions","id,mentor_id,student_id,room_session_id,starts_at,duration_minutes,topic,student_notes,mentor_notes,status"],
 guidance:["guidance_items","id,student_id,instructor_id,kind,title,body,status,due_at,created_at"],discussions:["discussion_threads","id,channel_id,author_id,title,body,is_pinned,is_locked,is_archived,is_announcement,created_at"],
 "market-data":["market_datasets","id,market,symbol,company_name,currency,title,data_type,as_of,source_name,source_url,is_published"],profile:["profiles","id,full_name,email,headline,bio,timezone"],
 };
 const entry=table[mode]??table.root;
 const orderBy: Record<string,string> = {
   root:"name", grading:"submitted_at", sessions:"starts_at", mentorship:"starts_at",
   guidance:"created_at", discussions:"created_at", "market-data":"symbol", profile:"full_name",
 };
 const {data,error}=await supabase.from(entry[0]).select(entry[1]).order(orderBy[mode] ?? "id",{ascending:false});
 if(error)throw error;return data??[];
}
function CohortsTable({rows}:{rows:any[]}){
const cols:Column<any>[]=[{key:"name",label:"Cohort",render:r=><strong>{r.name}</strong>},{key:"status",label:"Status",render:r=>r.status.replaceAll("_"," ")},{key:"start_date",label:"Starts",render:r=>r.start_date??"To be announced"},{key:"capacity",label:"Capacity",render:r=>r.capacity??"Open"}];
return <div className="stack"><div className="cluster"><Link className="btn btn--primary" to="/instructor/sessions">Manage live classes</Link><Link className="btn btn--secondary" to="/admin/cohorts">Edit cohorts</Link></div><Card flush><Table rows={rows} rowKey={r=>r.id} columns={cols}/></Card></div>}
function Grading({ rows, reload }: { rows: any[]; reload: () => void }) {
  const toast = useToast();
  const [scores, setScores] = useState<Record<string, { score: string; feedback: string }>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const grade = async (row: any) => {
    const value = scores[row.id] ?? { score: "", feedback: "" };
    const numeric = Number(value.score);
    if (!value.score.trim() || !Number.isFinite(numeric) || numeric < 0) return setFailure("Enter a valid score.");
    setFailure(null);
    try {
      const { error } = await supabase.rpc("grade_submission", { p_submission_id: row.id, p_score: numeric, p_feedback: value.feedback.trim() });
      if (error) throw error;
      toast("Submission graded.");
      reload();
    } catch (cause) { setFailure(friendlyError(cause)); }
  };
  const columns: Column<any>[] = [
    { key:"body", label:"Submission", render:(row)=><details><summary>Read submission</summary><p style={{whiteSpace:"pre-wrap"}}>{row.body}</p></details> },
    { key:"attempt", label:"Attempt", render:(row)=>row.attempt },
    { key:"submitted_at", label:"Submitted", render:(row)=>dateTime(row.submitted_at) },
    { key:"score", label:"Grade", render:(row)=>row.status==="graded" ? <Badge tone="green">{row.score}</Badge> : (
      <div className="stack stack--sm">
        <Input type="number" min="0" placeholder="Score" value={scores[row.id]?.score ?? ""} onChange={(event)=>setScores({...scores,[row.id]:{score:event.target.value,feedback:scores[row.id]?.feedback??""}})} />
        <Textarea rows={2} placeholder="Feedback" value={scores[row.id]?.feedback ?? ""} onChange={(event)=>setScores({...scores,[row.id]:{score:scores[row.id]?.score??"",feedback:event.target.value}})} />
        <Button size="sm" onClick={()=>grade(row)}>Save grade</Button>
      </div>
    ) },
  ];
  return <div className="stack">{failure?<Notice tone="danger">{failure}</Notice>:null}<Card flush><Table rows={rows} rowKey={(row)=>row.id} columns={columns}/></Card></div>;
}
function Sessions({rows,reload}:{rows:any[];reload:()=>void}){const toast=useToast();const [title,setTitle]=useState("");const [date,setDate]=useState("");const [cohort,setCohort]=useState("");const [failure,setFailure]=useState<string|null>(null);const [room,setRoom]=useState("class");const [capacity,setCapacity]=useState("8");const [later,setLater]=useState(false);
const create=async()=>{
 if(pending)return;
 if(!Number.isInteger(+capacity)||+capacity<2||+capacity>25)return setFailure("Choose a capacity from 2 to 25.");
 if(!title.trim()||!cohort)return setFailure("Choose a cohort and enter a class title.");
 if(later && (!date || !(new Date(date).getTime()>Date.now())))return setFailure("Choose a future time or select Start now.");
 setPending(true);setFailure(null);
 try{
   const {data,error}=await supabase.from("class_sessions").insert({
     cohort_id:cohort,title:title.trim(),room_kind:room,
     starts_at:(later?new Date(date):new Date()).toISOString(),duration_minutes:90,capacity:+capacity
   }).select("id").single();
   if(error)throw error;
   setTitle("");setDate("");
   if(!later){
     const result=await supabase.rpc("set_session_status",{p_session_id:data.id,p_status:"live"});
     if(result.error){reload();setFailure("Class saved. Choose Start class below to retry. "+friendlyError(result.error));return;}
     navigate("/instructor/classroom/"+data.id);return;
   }
   toast("Class scheduled. Choose Start class when you are ready.");reload();
 }catch(cause){setFailure(friendlyError(cause))}finally{setPending(false)}
};
const cohorts=useData(async()=>{
 const {data,error}=await supabase.from("cohorts").select("id,name").order("name");
 if(error)throw error;
 return data||[];
},[]);
const [pending,setPending]=useState(false);
async function change(id:string,status:string){
 if(pending)return;
 setFailure(null);
 if(status!=="live"&&!window.confirm(status==="ended"?"End this class for everyone?":"Cancel this class?"))return;
 setPending(true);
 try{
 const {error}=await supabase.rpc("set_session_status",{p_session_id:id,p_status:status});
 if(error)throw error;
 if(status==="live")navigate("/instructor/classroom/"+id);
 else reload();
 }catch(e){setFailure(friendlyError(e))}finally{setPending(false)}
}
const actions:Column<any>={key:"controls",label:"Classroom",render:row=>row.status==="scheduled"?<><Button size="sm" disabled={pending} onClick={()=>change(row.id,"live")}>Start class</Button> <Button size="sm" variant="ghost" onClick={()=>change(row.id,"cancelled")}>Cancel</Button></>:row.status==="live"?<><Link to={"/instructor/classroom/"+row.id}>Join class</Link> <Button size="sm" variant="ghost" onClick={()=>change(row.id,"ended")}>End class</Button></>:null};const columns:Column<any>[]=[actions,{key:"title",label:"Session",render:(row)=><strong>{row.title}</strong>},{key:"starts_at",label:"Starts",render:(row)=>dateTime(row.starts_at)},{key:"capacity",label:"Capacity",render:(row)=>row.capacity||"—"},{key:"status",label:"Status",render:(row)=><Badge tone={row.status==="live"?"red":row.status==="scheduled"?"blue":"neutral"}>{row.status}</Badge>}];return <div className="stack"><Card title="1. Choose when to teach" flush><div className="card__body stack">{failure?<Notice tone="danger">{failure}</Notice>:null}<div className="teach-switch">{[false,true].map(option=><button key={String(option)} type="button" disabled={pending} aria-pressed={later===option} onClick={()=>{setLater(option);setFailure(null)}}>{option?"Schedule for later":"Start now"}</button>)}</div>
<h3>2. Choose who can join</h3>
{cohorts.error&&<Notice tone="danger">{cohorts.error}</Notice>}
{cohorts.data?.length===0&&<Link to="/admin/cohorts">Create a cohort first</Link>}
<Field label="Audience"><Select value={room} onChange={e=>setRoom(e.target.value)}><option value="class">All enrolled students</option><option value="trading">Premium trading room</option></Select></Field><Grid columns={2}><Field label="Cohort" required><Select value={cohort} onChange={(event)=>setCohort(event.target.value)}><option value="">Choose a cohort</option>{cohorts.data?.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field><Field label="Title" required><Input value={title} onChange={(event)=>setTitle(event.target.value)}/></Field></Grid><Field label="Room capacity" hint="2–25 people. Small groups work best on direct browser connections."><Input type="number" min="2" max="25" value={capacity} onChange={e=>setCapacity(e.target.value)}/></Field><h3>3. {later?"Set the time":"Open the classroom"}</h3>{later?<><Field label="Start" required><Input type="datetime-local" value={date} onChange={(event)=>setDate(event.target.value)}/></Field><p>Times use {Intl.DateTimeFormat().resolvedOptions().timeZone}. Return here and choose Start class at the scheduled time.</p></>:<p>Students in your audience can join from Live classes. Your microphone and camera start off.</p>}
<div><Button disabled={pending} onClick={create}>{pending?"Please wait…":later?"Create session":"Go live now"}</Button></div></div></Card>
<Card title="Your classes" flush>{rows.length===0?<p className="card__body">Your classes will appear here once you create one.</p>:<Table rows={[...rows].sort((a,b)=>Number(b.status==="live")-Number(a.status==="live")||Number(b.status==="scheduled")-Number(a.status==="scheduled"))} rowKey={(row)=>row.id} columns={columns}/>}</Card></div>}
function SimpleInstructorTable({mode,rows}:{mode:string;rows:any[]}){const keys=Object.keys(rows[0]??{}).filter((key)=>!["id","created_at","updated_at"].includes(key)).slice(0,7);const columns:Column<any>[]=keys.map((key)=>({key,label:key.replace(/_/g," "),render:(row:any)=>row[key]===null||row[key]===""?"—":typeof row[key]==="boolean"?<Badge tone={row[key]?"green":"neutral"}>{row[key]?"Yes":"No"}</Badge>:String(row[key]).slice(0,120)}));return rows.length?<Card flush><Table rows={rows} rowKey={(row)=>row.id} columns={columns}/></Card>:<Card><div className="card__body"><p className="muted">Nothing has been created in this section yet.</p></div></Card>}

