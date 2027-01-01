import { useState } from "react";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { dateTime } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Badge, Button, Card, Grid, Loading, Notice, Stat, Table, Textarea, useToast, type Column } from "../../components/ui";

export default function SupportPage({mode}:{mode:string}) {
  const title=mode==="messages"?"Website messages":mode==="profile"?"My profile":mode==="requests"?"Student requests":"Support overview";
  usePageTitle(title);
  const page=useData(async()=>{
    const table=mode==="messages"?"contact_messages":"support_requests";
    const select=mode==="messages"?"id,name,email,phone,subject,message,status,created_at":"id,student_id,category,subject,body,status,priority,assigned_to,resolution_note,created_at";
    const {data,error}=await supabase.from(table).select(select).order("created_at",{ascending:false});
    if(error)throw error;return data??[];
  },[mode]);
  return <AppShell area="support" title={title} description="Student help and public website enquiries.">{page.initialLoading?<Loading label="Loading support records…"/>:null}{page.error?<Notice tone="danger">{page.error}</Notice>:null}{mode==="profile"?<Card title="Support account" flush><div className="card__body"><p className="muted">You may manage support requests and website messages assigned to you.</p></div></Card>:mode==="overview"&&page.data?<SupportOverview/>:page.data?<SupportTable mode={mode} rows={page.data} reload={page.reload}/>:null}</AppShell>;
}
function SupportOverview(){return <Grid columns={2}><Card title="Working queue" flush><div className="card__body"><p>Open student requests appear in Student requests.</p></div></Card><Card title="Website enquiries" flush><div className="card__body"><p>Public contact messages appear in Website messages.</p></div></Card></Grid>}
function SupportTable({mode,rows,reload}:{mode:string;rows:any[];reload:()=>void}){
 return <div className="stack">{!rows.length&&<p>No messages yet.</p>}{rows.map(row=><Request key={row.id} row={row} reload={reload} contact={mode==="messages"}/>)}</div>
}
function Request({row,reload,contact}:{row:any;reload:()=>void;contact:boolean}){
 const [draft,setDraft]=useState("");
 const [failure,fail]=useState("");
 const [busy,lock]=useState(false);
 const toast=useToast();
 const replies=useData(async()=>{if(contact)return [];const r=await supabase.from("support_replies").select("body,author_id,is_internal_note,created_at").eq("request_id",row.id).order("created_at");if(r.error)throw r.error;return r.data},[row.id]);
 async function act(status:string){
 lock(true);fail("");
 try{
 const result=contact?await supabase.from("contact_messages").update({status}).eq("id",row.id).select("id").single():status==="reply"?await supabase.from("support_replies").insert({request_id:row.id,body:draft.trim(),is_internal_note:false}):await supabase.rpc("set_support_request_status",{p_request_id:row.id,p_status:status,p_resolution_note:draft.trim()||null});
 if(result.error)throw result.error;
 setDraft("");toast("Saved.");replies.reload();reload();
 }catch(e){fail(friendlyError(e))}finally{lock(false)}
 }
 return <Card title={row.subject} flush><div className="card__body stack">
 <small>{dateTime(row.created_at)} · {row.status.replaceAll("_"," ")} · {contact?row.name+" · "+row.email:row.category}</small>
 <p style={{whiteSpace:"pre-wrap"}}>{contact?row.message:row.body}</p>
 {failure&&<Notice tone="danger">{failure}</Notice>}
 {contact?<div className="cluster">{["read","answered","closed"].filter(s=>s!==row.status).map(s=><Button key={s} disabled={busy} variant="secondary" onClick={()=>act(s)}>Mark {s}</Button>)}</div>:<>
 {replies.error&&<Notice tone="danger">{replies.error}</Notice>}
 {replies.data?.map((r,i)=><div key={i}><strong>{r.is_internal_note?"Internal note":r.author_id===row.student_id?"Student":"Admin"}</strong><p>{r.body}</p></div>)}
 {row.resolution_note&&<p>{row.resolution_note}</p>}
 {!["resolved","closed"].includes(row.status)&&<><Textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a reply or resolution"/><div className="cluster"><Button disabled={busy||!draft.trim()} onClick={()=>act("reply")}>Send reply</Button><Button variant="secondary" disabled={busy||!draft.trim()} onClick={()=>act("resolved")}>Resolve request</Button></div></>}
 </>}</div></Card>
}