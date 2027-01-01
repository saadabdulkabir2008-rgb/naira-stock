import {MediaList,uploadMedia} from "./MediaList"
import {useState} from "react";
import {supabase} from "../lib/supabase";
import {useData} from "../lib/data";
import {fileSize} from "../lib/format";
import {Button,Card,Field,Loading,Notice,Select,Textarea,useToast} from "./ui";

const bucket=supabase.storage.from("academy-lessons");
const kinds={
 video:["Lesson video",".mp4,.webm"],
 notes:["Lesson notes",".txt,.pdf,.docx"],
 material:["Downloadable material",".pdf,.docx,.xlsx,.pptx,.csv,.txt,.png,.jpg,.jpeg"]
};
type Kind=keyof typeof kinds;
type Topic={id:string;title:string;body:string;is_published:boolean;is_premium_only:boolean;updated_at:string};
export function LessonStudio(){
 const topics=useData(async()=>{
 const {data,error}=await supabase.from("lessons").select("id,title,body,is_published,is_premium_only,updated_at").order("title");
 if(error)throw error;return data as Topic[];
 },[]);
 const [selected,choose]=useState("");
 const [dirty,mark]=useState(false);
 const [busy,lock]=useState(false);
 if(topics.error)return <Notice tone="danger">{topics.error}</Notice>;
 if(!topics.data)return <Loading label="Loading lessons…"/>;
 const topic=topics.data.find(t=>t.id===selected)??topics.data[0];
 if(!topic)return <Notice tone="info">Create a lesson in Curriculum first.</Notice>;
 return <div className="stack">
 <Card flush><div className="card__body stack">
 <Field label={"Choose a lesson ("+topics.data.length+")"}><Select disabled={busy} value={topic.id} onChange={e=>{if(!dirty||window.confirm("Discard your unsaved notes?")){choose(e.target.value);mark(false)}}}>{topics.data.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</Select></Field>
 <p className="muted small">{topic.is_published?"Published":"Draft"} · {topic.is_premium_only?"Premium only":"Standard and Premium"} · Saved content follows lesson access immediately.</p>
 </div></Card>
 <Editor key={topic.id} topic={topic} mark={mark} busy={busy} lock={lock}/>
 </div>
}
function Editor({topic,mark,busy,lock}:{topic:Topic;mark:(v:boolean)=>void;busy:boolean;lock:(v:boolean)=>void}){
 const [body,setBody]=useState(topic.body??"");
 const [kind,setKind]=useState<Kind>("video");
 const [error,setError]=useState("");
 const [pct,progress]=useState(0);const [revision,refresh]=useState(0);
 const toast=useToast();
 async function run(task:()=>Promise<void>){
 if(busy)return;
 lock(true);setError("");
 try{await task()}catch(e){setError(e instanceof Error?e.message:"Could not save. Please retry.")}finally{lock(false)}
 }
 async function save(){
 const {data,error}=await supabase.from("lessons").update({body}).eq("id",topic.id).eq("updated_at",topic.updated_at).select("body,updated_at").single();
 if(error)throw new Error("Could not save. Reload to check if another admin edited this lesson.");
 Object.assign(topic,data);mark(false);toast("Lesson notes saved.");
 }
 return <>
 {error&&<Notice tone="danger">{error}</Notice>}
 <div className="grid grid--2"><Card title="Written notes" flush><div className="card__body stack">
 <Field label="Lesson text"><Textarea disabled={busy} rows={7} value={body} onChange={e=>{setBody(e.target.value);mark(e.target.value!==topic.body)}} placeholder="Write or paste the lesson here…"/></Field>
 <Button disabled={busy||body===topic.body} onClick={()=>run(save)}>Save notes</Button>
 </div></Card>
 <Card title="Upload a file" flush><form className="card__body stack" onSubmit={e=>{
 e.preventDefault();const form=e.currentTarget;
 const file=new FormData(form).get("asset");
 if(!(file instanceof File)||!file.size||file.size>52428800)return setError("Select a non-empty file up to 50 MB.");
 const ext=file.name.split(".").pop()?.toLowerCase();
 if(!kinds[kind][1].split(",").includes("."+ext))return setError("Select a supported file type.");
 const safe=file.name.replace(/[^a-zA-Z0-9._ -]/g,"_").slice(-140);
 void run(async()=>{
 if(kind==='video'){
 progress(0)
 const path=await uploadMedia(topic.id,file,'video',progress)
 const {error}=await supabase.from('lesson_media').insert({lesson_id:topic.id,path,title:file.name})
 if(error){await bucket.remove([path]);throw Error(error.message)}
 form.reset();refresh(n=>n+1);toast("Video saved as a draft. Open Manage video to publish.");return
 }
 const {error}=await bucket.upload(topic.id+"/"+kind+"-"+crypto.randomUUID()+"-"+safe,file,{cacheControl:"0"});
 if(error)throw new Error(error.message);
 form.reset();refresh(n=>n+1);toast("File uploaded.");
 });
 }}>
 <Field label="File type"><Select disabled={busy} value={kind} onChange={e=>setKind(e.target.value as Kind)}>{Object.entries(kinds).map(([key,[label]])=><option key={key} value={key}>{label}</option>)}</Select></Field>
 <Field label="Choose file" hint={kinds[kind][1].replaceAll(","," · ")+" · 50 MB maximum"}><input key={kind} disabled={busy} type="file" name="asset" accept={kinds[kind][1]} required/></Field>
 {kind==="video"&&<p>Video uploads start as drafts. Choose Manage video below to preview and publish.</p>}{busy&&kind==="video"&&<progress value={pct} max={100}/> }<Button type="submit" loading={busy}>Upload to lesson</Button>
 </form></Card></div>
 <LessonFiles key={revision} id={topic.id} manage/>
 </>
}
export function LessonFiles(props:{id:string;manage?:boolean;empty?:boolean}){
 return <><MediaList id={props.id} manage={!!props.manage}/><Documents {...props}/></>
}
function Documents({id,manage=false,empty=false}:{id:string;manage?:boolean;empty?:boolean}){
 const [error,setError]=useState("");
 const files=useData(async()=>{
 const result=[];
 for(let offset=0;;offset+=100){
 const {data,error}=await bucket.list(id,{limit:100,offset,sortBy:{column:"created_at",order:"asc"}});
 if(error)throw error;
 result.push(...data);if(data.length<100)break;
 }
 return result.filter(f=>! /^(video|thumb|captions)-/.test(f.name));
 },[id]);
 if(files.error)return <Notice tone="danger">Files could not be loaded. <button onClick={files.reload}>Retry</button></Notice>;
 if(!files.data)return <Loading label="Loading files…"/>;
 if(!files.data.length)return manage?<p>No additional documents attached.</p>:empty?<Notice tone="info">No written notes or additional documents for this lesson.</Notice>:null;
 return <div className="stack">{error&&<Notice tone="danger">{error}</Notice>}
 {files.data.map(f=>{
 const path=id+"/"+f.name,kind=f.name.split("-")[0] as Kind,name=f.name.slice(kind.length+38);
 async function remove(){
 if(!window.confirm("Remove "+name+" from this lesson?"))return;
 const r=await bucket.remove([path]);if(r.error||!r.data?.length)setError("Removal failed.");else files.reload();
 }
 return <Card key={path} title={kinds[kind]?.[0]??"Lesson file"} flush><div className="card__body stack">
 <strong style={{overflowWrap:"anywhere"}}>{name}</strong><small>{fileSize(f.metadata?.size??0)}</small>
 <FileAction path={path} video={kind==="video"} name={name}/>
 {manage&&<div><Button variant="danger" size="sm" onClick={remove}>Remove file</Button></div>}
 </div></Card>
 })}</div>
}
function FileAction({path,video,name}:{path:string;video:boolean;name:string}){
 const [url,setUrl]=useState(""),[error,setError]=useState("");
 async function open(){
 setError("");
 const r=await bucket.createSignedUrl(path,video?3600:90,video?{}:{download:name});
 if(r.error)return setError("Access unavailable. Check your enrolment or try again.");
 if(video)setUrl(r.data.signedUrl);
 else {const a=document.createElement("a");a.href=r.data.signedUrl;a.download=name;a.click()}
 }
 return <>{error&&<Notice tone="warning">{error}</Notice>}{url?<video style={{width:"100%",maxHeight:"65vh",background:"#071839"}} controls autoPlay playsInline src={url} onError={()=>{setUrl("");setError("Video unavailable. Retry or ask your instructor to check the format.")}}/>:<Button onClick={open}>{video?"Play video":"Download"}</Button>}</>
}