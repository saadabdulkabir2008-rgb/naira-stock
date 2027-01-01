import {Placement} from "../../components/Placement"
import {historyRows} from "../../lib/labMath"
import Eligibility from "../../components/Eligibility";
import {useState,type FormEvent} from "react";
import {supabase,friendlyError} from "../../lib/supabase";
import {useData} from "../../lib/data";
import {useSession} from "../../lib/session";
import {Badge,Button,Card,Field,Input,Select,Textarea,Notice,Loading,useToast} from "../../components/ui";
import {Link} from "../../lib/router";
import {dateTime} from "../../lib/format";

const modes:Record<string,string>={
 assignment:"Assignment",quiz:"Quiz",discussions:"Discussion channel",guidance:"Student guidance",mentorship:"Mentor availability",internships:"Internship",market:"Market data",certificates:"Capstone reviews"
};
const sources:Record<string,string>={
 assignment:"assignments",quiz:"assessments",discussions:"discussion_channels",guidance:"guidance_items",mentorship:"mentor_availability",internships:"internship_opportunities",market:"market_datasets",certificates:"capstone_projects"
};
async function read(query:any){const {data,error}=await query;if(error)throw error;return data}
export function Activities({mode,reload=()=>{}}:{mode:string;reload?:()=>void}){
 const [count,setCount]=useState(1);
 const [kind,choose]=useState(mode==="grading"?"assignment":mode);
 const {profile}=useSession();
 const [failure,fail]=useState("");
 const [busy,lock]=useState(false);
 const [bulkCohort,setBulkCohort]=useState("");
 const [bulkDesign,setBulkDesign]=useState("heritage");
 const toast=useToast();
 const me=profile!.id;
 const page=useData(async()=>{
 const source=sources[kind];
 const [rows,cohorts,people,apps,plans,enrolled]=await Promise.all([
 read(kind==="mentorship"?supabase.from(source).select("*").eq("mentor_id",me):supabase.from(source).select("*")),
 read(supabase.from("cohorts").select("id,name").order("name")),
 ["guidance","certificates","internships","mentorship","assignment"].includes(kind)?read(supabase.from("profiles").select("id,full_name,email").eq("role","student")):[],
 kind==="internships"?read(supabase.from("internship_applications").select("*")):kind==="certificates"?read(supabase.from("certificates").select("student_id,cohort_id,status")):[],
 kind==="guidance"?read(supabase.from("packages").select("id,access")):[],
 kind==="guidance"?read(supabase.from("enrolments").select("student_id,package_id").eq("status","active")):[]
 ]);
 return {rows,cohorts,people,apps,plans,enrolled};
 },[kind]);
 const {rows=[],cohorts=[],people=[],apps=[],plans=[],enrolled=[]}=page.data??{};
 const student=(id:string)=>people.find((p:any)=>p.id===id)?.full_name||"Student";
 const cohort=["assignment","quiz","discussions"].includes(kind);
 const assessment=["assignment","quiz"].includes(kind);
 async function run(fn:()=>Promise<void>){
 if(busy)return;lock(true);fail("");
 try{await fn();toast("Saved.");page.reload();reload()}catch(e){fail(e instanceof Error?e.message:friendlyError(e))}finally{lock(false)}
 }
 function submit(event:FormEvent<HTMLFormElement>){
 event.preventDefault();const form=event.currentTarget; const fields=new FormData(form);
 const get=(k:string)=>String(fields.get(k)??"").trim();
 const title=get("title"),body=get("body"),cohort_id=get("cohort"),is_premium_only=fields.has("premium");
 void run(async()=>{
 if(!title||(!body&&kind!=="quiz"))throw Error("Enter a title and details.");
 if(kind==="quiz"){
 const questions=Array.from({length:count},(_,i)=>[get("prompt"+i),get("correct"+i),...Array.from({length:4},(_,j)=>get("option"+i+"-"+j))]);
 if(questions.some(q=>q.some(v=>!v)||new Set(q.slice(2)).size<4))throw Error("Enter four different answers per question and select the correct one.");
 const quiz=await read(supabase.from("assessments").insert({title,cohort_id,pass_mark:60,is_premium_only,is_published:false,created_by:me}).select("id").single());
 for(const [order_index,[prompt,correct,...options]] of questions.entries()){
 const q=await read(supabase.from("assessment_questions").insert({assessment_id:quiz.id,prompt,options,order_index:order_index+1}).select("id").single());
 await read(supabase.from("assessment_answer_keys").insert({question_id:q.id,answer_index:Number(correct)-1}));
 }
 await read(supabase.from("assessments").update({is_published:true}).eq("id",quiz.id).select("id").single());
 }else if(kind==="mentorship"){
 if(get("end")<=get("start"))throw Error("End time must be after start time.");
 await read(supabase.from("mentor_profiles").upsert({mentor_id:me,headline:title,bio:body,is_accepting:true}));
 await read(supabase.from("mentor_availability").insert({mentor_id:me,weekday:+get("day"),start_time:get("start"),end_time:get("end"),is_active:true}));
 }else{
 const record:Record<string,any>={
 assignment:{title,cohort_id,instructions:body,is_premium_only,is_published:true,created_by:me,max_score:100},
 guidance:{title,body,student_id:get("student"),instructor_id:me,kind:"recommendation"},
 discussions:{name:title,description:body,cohort_id,is_active:true},
 internships:{title,description:body,organisation:get("organisation"),status:"open",created_by:me},
 market:{title,description:body,symbol:get("symbol").toUpperCase(),market:get("market"),currency:get("market")==="US"?"USD":"NGN",data_type:"instructor_provided",prices:kind==="market"?historyRows(get("history"),get("asof"),Number(get("price"))):[],as_of:get("asof"),source_name:get("source"),company_name:get("company"),uploaded_by:me,is_published:true}
 };
 await read(supabase.from(sources[kind]).insert(record[kind]));
 }
 form.reset();setCount(1);
 });
 }
 const field=(name:string,label:string,type="text")=><Field label={label}><Input name={name} required type={type}/></Field>;
 const toggle=kind==="discussions"||kind==="mentorship"?"is_active":kind==="internships"?"status":"is_published";
 return <div className="stack activity-editor">
 {mode==="grading"&&<div className="cluster">{["assignment","quiz"].map(k=><Button key={k} variant={k===kind?"primary":"secondary"} onClick={()=>{choose(k);fail("")}}>{k==="quiz"?"Quizzes":"Assignments"}</Button>)}</div>}
 {failure&&<Notice tone="danger">{failure}</Notice>}
 {page.error&&<Notice tone="danger">{page.error}</Notice>}
 {page.loading?<Loading label="Loading records…"/>:page.data&&<>
 {kind!=="certificates"&&<Card title={modes[kind]} flush><form key={kind} className="card__body stack" onSubmit={submit}>
 {cohort&&<Field label="Cohort"><Select name="cohort" required>{cohorts.map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
 {kind==="guidance"&&<Field label="Premium student"><Select name="student" required><option value="">Select an enrolled student</option>{people.filter((p:any)=>enrolled.some((e:any)=>e.student_id===p.id&&plans.find((k:any)=>k.id===e.package_id)?.access?.guidance)).map((p:any)=><option key={p.id} value={p.id}>{p.full_name} · {p.email}</option>)}</Select></Field>}
 {field("title",kind==="mentorship"?"Mentor headline":"Title")}
 {kind==="internships"&&field("organisation","Organisation")}
 {kind==="market"&&<><Field label="Exchange"><Select name="market"><option>NGX</option><option>US</option></Select></Field>{field("symbol","Symbol")}{field("company","Company")}{field("asof","As of","date")}<Field label="Closing price"><Input name="price" type="number" min="0.0001" step="0.0001" required/></Field>{field("source","Source")}<Field label="Daily price history" hint="Optional. Paste one row per day, oldest first. The final date and close must match the fields above."><Textarea name="history" rows={6} placeholder="date,open,high,low,close"/></Field></>}
 {kind==="quiz"?<>
 <p className="small muted">Each question has four choices. The pass mark is 60%.</p>
 {Array.from({length:count},(_,i)=><fieldset className="quiz-block" key={i}><legend>Question {i+1}</legend>
 {field("prompt"+i,"Question text")}
 <div className="grid grid--2">{["A","B","C","D"].map((letter,j)=><div key={letter}>{field("option"+i+"-"+j,"Option "+letter)}</div>)}</div>
 <Field label="Correct answer"><Select name={"correct"+i} required><option value="">Select the correct option</option>{["A","B","C","D"].map((letter,j)=><option key={letter} value={j+1}>{letter}</option>)}</Select></Field></fieldset>)}
 <div className="cluster"><Button type="button" variant="secondary" onClick={()=>setCount(n=>n+1)}>Add question</Button>{count>1&&<Button type="button" variant="ghost" onClick={()=>setCount(n=>n-1)}>Remove last question</Button>}</div>
 </>:<Field label="Details"><Textarea required name="body" rows={4}/></Field>}
 {assessment&&<label><input name="premium" type="checkbox"/> Premium only</label>}
 {kind==="mentorship"&&<><Field label="Weekly availability · Lagos time"><Select name="day">{["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((d,i)=><option key={d} value={i}>{d}</option>)}</Select></Field>{field("start","From","time")}{field("end","Until","time")}</>}
 <div><Button type="submit" loading={busy}>{kind==="mentorship"?"Add time slot":kind==="guidance"?"Send guidance":"Publish "+modes[kind].toLowerCase()}</Button></div>
 </form></Card>}
 {kind==="certificates"&&<><Card title="Publish a cohort certificate set" description="Generate each eligible student certificate automatically with the selected premium design." flush><div className="card__body cluster"><Select aria-label="Cohort" value={bulkCohort} onChange={e=>setBulkCohort(e.target.value)}><option value="">Select cohort</option>{cohorts.map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}</Select><Select aria-label="Certificate design" value={bulkDesign} onChange={e=>setBulkDesign(e.target.value)}><option value="heritage">Heritage</option><option value="executive">Executive</option><option value="modern">Modern</option></Select><Button disabled={!bulkCohort||busy} onClick={()=>run(async()=>{const result=await read(supabase.rpc("issue_cohort_certificates",{p_cohort_id:bulkCohort,p_design:bulkDesign}));toast(`Published ${result.issued} certificate${result.issued===1?"":"s"}.`);})}>Publish certificates</Button></div></Card><Card title="Issued certificates" description="Certificates already published and ready for students." flush><div className="card__body stack">{apps.length===0?<p className="muted">No certificates issued yet.</p>:apps.map((certificate:any)=><div className="record-line" key={certificate.id}><div><strong>{student(certificate.student_id)}</strong><p className="small muted">{cohorts.find((c:any)=>c.id===certificate.cohort_id)?.name??"Cohort"} · {certificate.status}</p></div><Badge tone={certificate.status==="issued"?"green":"neutral"}>{certificate.status}</Badge></div>)}</div></Card><h2>Capstone reviews</h2></>}
 {!rows.length&&<p className="muted">No records yet.</p>}
 {rows.filter((r:any)=>kind!=="certificates"||r.status!=="draft").map((row:any)=>{
 const active=kind==="internships"?row.status==="open":row[toggle];
 return <div className="record-line" key={row.id}>
 <div><strong>{row.title||row.name||(["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][row.weekday]+" "+row.start_time+" – "+row.end_time)}</strong>
 <p className="small muted">{row.student_id?student(row.student_id):cohorts.find((c:any)=>c.id===row.cohort_id)?.name} {row.status?.replaceAll("_"," ")}</p></div>
 {kind==="certificates"?apps.some((a:any)=>a.student_id===row.student_id&&a.cohort_id===row.cohort_id&&a.status==="issued")?<strong>Certificate issued</strong>:<Review row={row} run={run} busy={busy}/>:kind!=="guidance"&&<Button variant="secondary" size="sm" disabled={busy} onClick={()=>run(async()=>{
 await read(supabase.from(sources[kind]).update({[toggle]:kind==="internships"?(active?"closed":"open"):!active}).eq("id",row.id).select("id").single())
 })}>{active?"Pause":"Activate"}</Button>}
 </div>})}
 {kind==="internships"&&<Placement apps={apps} reload={page.reload}/>}
 {kind==="internships"&&apps.map((a:any)=><div className="record-line" key={a.id}><div><strong>{student(a.student_id)} · {rows.find((r:any)=>r.id===a.opportunity_id)?.title}</strong><p>{a.statement}</p><small>{a.status}</small></div>
 {!["withdrawn","accepted","rejected"].includes(a.status)&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(async()=>{await read(supabase.rpc("review_internship_application",{p_application_id:a.id,p_status:f.get("status"),p_note:f.get("note")}))})}}><Select name="status" aria-label="Application decision">{["under_review","shortlisted","interview_scheduled","offered","rejected"].map(s=><option key={s} value={s}>{s.replaceAll("_"," ")}</option>)}</Select><Input name="note" required placeholder="Feedback"/><Button type="submit">Save decision</Button></form>}</div>)}
 </>}
 </div>
}
type Runner=(fn:()=>Promise<void>)=>Promise<void>;
function Review({row,run,busy}:{row:any;run:Runner;busy:boolean}){
 const [design,setDesign]=useState("heritage");
 if(row.status==="approved")return <Eligibility student={row.student_id} cohort={row.cohort_id}><div className="cluster"><Select aria-label="Certificate design" value={design} onChange={e=>setDesign(e.target.value)}><option value="heritage">Heritage</option><option value="executive">Executive</option><option value="modern">Modern</option></Select><Button disabled={busy} onClick={()=>run(async()=>{const issued=await read(supabase.rpc("issue_certificate",{p_student_id:row.student_id,p_cohort_id:row.cohort_id}));await read(supabase.rpc("set_certificate_design",{p_certificate_id:issued.id,p_design:design}))})}>Issue certificate</Button></div></Eligibility>;
 if(!["submitted","under_review"].includes(row.status))return null;
 return <details style={{width:"100%"}}><summary>Review project</summary>
 {Object.entries(row.sections).map(([k,v])=><p key={k}><strong>{k.replaceAll("_"," ")}</strong> {String(v)}</p>)}
 <form className="stack" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(async()=>{await read(supabase.rpc("review_capstone",{p_capstone_id:row.id,p_feedback:f.get("feedback"),p_score:Number(f.get("score")),p_decision:f.get("decision")}))})}}>
 <Textarea name="feedback" required placeholder="Feedback"/><Input name="score" type="number" min={0} max={100} required placeholder="Score out of 100"/><Select name="decision"><option value="request_revision">Request revision</option><option value="approve">Approve</option><option value="reject">Reject</option></Select><Button type="submit" disabled={busy}>Save review</Button>
 </form></details>
}
export function TeachingList({mode,rows,reload}:{mode:string;rows:any[];reload:()=>void}){
 const [error,setError]=useState("");
 const toast=useToast();
 const act=async (op:string,args:any)=>{setError("");try{await read(supabase.rpc(op,args));toast("Saved.");reload()}catch(e){setError(friendlyError(e))}};
 return <div className="stack">{error&&<Notice tone="danger">{error}</Notice>}{rows.map(r=><div className="record-line" key={r.id}>
 {mode==="discussions"?<><div><strong>{r.title}</strong><p>{r.body}</p></div><div className="cluster">{[r.is_locked?"unlock":"lock",r.is_pinned?"unpin":"pin",r.is_archived?"restore":"archive"].map(action=><Button key={action} variant="secondary" size="sm" onClick={()=>act("moderate_thread",{p_thread_id:r.id,p_action:action})}>{action}</Button>)}</div></>:<><div><strong>{r.topic}</strong><p>{dateTime(r.starts_at)} · {r.status}</p><p>{r.student_notes}</p></div>
 {r.status==="confirmed"&&<div className="cluster"><Link to={"/instructor/classroom/"+r.room_session_id}>Open room</Link>{["completed","cancelled"].map(status=><Button key={status} size="sm" variant="secondary" onClick={()=>{if(window.confirm("Mark this session "+status+"?"))void act("set_mentorship_status",{p_session_id:r.id,p_status:status})}}>{status==="completed"?"Complete":"Cancel"}</Button>)}</div>}
 <form onSubmit={e=>{e.preventDefault();void act("save_mentorship_notes",{p_session_id:r.id,p_notes:new FormData(e.currentTarget).get("notes")})}}><Textarea name="notes" placeholder="Session notes" defaultValue={r.mentor_notes??""}/><Button type="submit">Save notes</Button></form></>}
 </div>)}</div>
}
