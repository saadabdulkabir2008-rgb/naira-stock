import {useSession} from '../lib/session'
import {useData} from '../lib/data'
import {supabase as db} from '../lib/supabase'
import {ok,useAction} from './studioShared'
export function Placement({apps=[],reload}:{apps?:any[];reload?:()=>void}){
 const {isOps,isCeo}=useSession(),{run,status,busy}=useAction()
 const page=useData(async()=>{
 const [placements,profiles,rules]=await Promise.all([db.from('internships').select('*,internship_reviews(kind,feedback,rating,created_at)').order('created_at',{ascending:false}),isOps?db.from('profiles').select('id,role,full_name').eq('is_active',true):{data:[]},isCeo?db.from('academy_settings').select('internship_eligibility').single():{data:null}])
 return {records:ok(placements),profiles:ok(profiles),rules:ok(rules)?.internship_eligibility}
 },[apps.length])
 const {records=[],profiles=[],rules}=page.data||{}
 const person=(id:string)=>profiles.find((p:any)=>p.id===id)?.full_name||'Student'
 const send=(fn:string,p:any)=>run(async()=>{ok(await db.rpc(fn,p));page.reload();reload?.()})
 if(page.error)return <p role="alert">{page.error}</p>
 if(!isOps&&!records.length)return null
 return <div className="studio">{status}
 {rules&&<details className="studio-panel"><summary>Internship eligibility</summary>
 <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(window.confirm('Apply these requirements to all internship opportunities?'))send('set_career_rules',{score:Number(f.get('score')),certificate:f.has('certificate')})}}>
 <label>Minimum graduation score (%)<input type="number" min="0" max="100" defaultValue={rules.min_graduation_score} name="score" required/></label>
 <label><input type="checkbox" name="certificate" defaultChecked={rules.require_certificate}/> Require an issued certificate</label>
 <button disabled={busy}>Save eligibility</button></form></details>}
 {isOps&&apps.filter(a=>a.status==='offered').map(a=><form key={a.id} className="studio-panel" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(window.confirm('Confirm the accepted placement and notify this student?'))send('start_internship',{p_application_id:a.id,p_mentor_id:f.get('mentor'),p_supervisor_id:f.get('supervisor'),p_start_date:f.get('start'),p_end_date:f.get('end')})}}>
 <h3>Start placement · {person(a.student_id)}</h3><p>{a.statement}</p>
 {['mentor','supervisor'].map(k=><label key={k}>Select {k}<select required name={k}><option value="">Choose a team member</option>{profiles.filter((p:any)=>['admin','ceo'].includes(p.role)).map((p:any)=><option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>)}
 <div className="tools"><label>Start date<input type="date" required name="start"/></label><label>End date<input type="date" required name="end"/></label></div>
 <button disabled={busy}>Start internship</button></form>)}
 {isOps&&!records.length&&<p>After a candidate accepts an offer, select Offered in the application decisions below to assign a mentor and supervisor.</p>}
 {records.map((r:any)=><section key={r.id} className="studio-panel"><h3>{isOps?person(r.student_id):'My internship'} · {r.status}</h3>
 <p>{r.start_date} – {r.end_date}</p>
 {isOps&&<p>Mentor · {person(r.mentor_id)} / Supervisor · {person(r.supervisor_id)}</p>}
 {r.internship_reviews.map((x:any)=><p key={x.created_at}>{x.kind} · {x.feedback} {x.rating?x.rating+'/5':''}</p>)}
 {r.final_evaluation&&<p>Final evaluation · {r.final_evaluation}</p>}
 {isOps&&r.status==='active'&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),kind=String(f.get('kind'))
 if(kind!=='progress'&&!window.confirm('Close this placement with the selected decision?'))return
 if(['terminated','withdrawn'].includes(kind))send('close_internship',{p_internship_id:r.id,p_status:kind,p_evaluation:f.get('feedback')})
 else send('review_internship',{p_internship_id:r.id,p_kind:kind,p_feedback:f.get('feedback'),p_rating:f.get('rating')?Number(f.get('rating')):null})
 }}><label>Review<select name="kind"><option value="progress">Progress</option><option value="final">Final evaluation</option><option value="terminated">Terminate placement</option><option value="withdrawn">Record withdrawal</option></select></label>
 <label>Rating (1–5)<input name="rating" type="number" min="1" max="5"/></label>
 <label>Feedback<textarea name="feedback" required/></label><button disabled={busy}>Record decision</button></form>}</section>)}
 </div>
}
