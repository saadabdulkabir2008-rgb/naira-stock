import {useState} from 'react'
import {supabase as db} from '../lib/supabase'
import {SUPABASE_ANON_KEY,SUPABASE_URL} from '../lib/config'
import {ok,useAction} from './studioShared'
import {useData} from '../lib/data'
const bucket=db.storage.from('academy-lessons')
export async function uploadMedia(id:string,file:File,kind:string,progress:(n:number)=>void){
 if(!file.size||file.size>52428800)throw Error('Files must be between 1 byte and 50 MB.')
 const ext=file.name.split('.').pop()?.toLowerCase()||''
 const mime:Record<string,string>={mp4:'video/mp4',webm:'video/webm',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',vtt:'text/vtt'}
 if(!(kind==='video'?['mp4','webm']:kind==='thumb'?['png','jpg','jpeg']:['vtt']).includes(ext))throw Error('Unsupported file type.')
 if(kind==='video'){
 const head=new Uint8Array(await file.slice(0,12).arrayBuffer())
 if(ext==='mp4'?String.fromCharCode(...head.slice(4,8))!=='ftyp':head.slice(0,4).join(',')!=='26,69,223,163')throw Error('The video header does not match the selected format.')
 const url=URL.createObjectURL(file)
 try{await new Promise<void>((resolve,reject)=>{
 const el=document.createElement('video'),timer=setTimeout(()=>reject(Error('Video check timed out.')),20000)
 el.onloadeddata=()=>{clearTimeout(timer);if(el.videoWidth>0)resolve();else reject(Error('No playable video track.'))}
 el.onerror=()=>{clearTimeout(timer);reject(Error('Cannot decode this video. Try a browser-compatible MP4 or WebM.'))}
 el.preload='auto';el.src=url
 })}finally{URL.revokeObjectURL(url)}
 }else if(kind==='thumb'){const image=await createImageBitmap(file);image.close()}
 else if(file.size>2000000||!(await file.text()).trim().startsWith('WEBVTT'))throw Error('Choose WebVTT captions up to 2 MB.')
 const path=id+'/'+kind+'-'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-96)
 const token=(await db.auth.getSession()).data.session?.access_token
 if(!token)throw Error('Sign in again.')
 await new Promise<void>((resolve,reject)=>{
 const req=new XMLHttpRequest()
 req.open('POST',SUPABASE_URL+'/storage/v1/object/academy-lessons/'+path)
 req.setRequestHeader('authorization','Bearer '+token);req.setRequestHeader('apikey',SUPABASE_ANON_KEY)
 req.setRequestHeader('Content-Type',mime[ext]);req.setRequestHeader('cache-control','max-age=0')
 req.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.round(e.loaded/e.total*100))}
 req.timeout=300000;req.ontimeout=req.onerror=()=>reject(Error('Connection interrupted. Please retry.'))
 req.onload=()=>req.status>=200&&req.status<300?resolve():reject(Error('Upload failed ('+req.status+'). Check the file and retry.'))
 req.send(file)
 })
 return path
}
export function MediaList({id,manage}:{id:string;manage:boolean}){
 const page=useData(async()=>{
 const [media,cohorts]=await Promise.all([db.from('lesson_media').select('*,lesson_media_views(count)').eq('lesson_id',id).order('position'),manage?db.from('cohorts').select('id,name'):{data:[]}])
 const clips=ok(media)
 const sizes=manage&&clips.length?ok(await bucket.list(id,{limit:1000})):[] 
 return {clips:clips.map((m:any)=>({...m,bytes:sizes.find((f:any)=>id+'/'+f.name===m.path)?.metadata?.size})),cohorts:ok(cohorts)}
 },[id])
 return <div className="studio">{page.error||page.data?.clips.map((m:any)=><Clip key={m.path} m={m} manage={manage} cohorts={page.data?.cohorts} reload={page.reload}/>)}</div>
}
function Clip({m,manage,cohorts,reload}:any){
 const {busy,status,run}=useAction(),[pct,progress]=useState(0),[source,show]=useState<any>(null)
 async function play(){
 const sign=async(k:string)=>k?ok(await bucket.createSignedUrl(k,3600)).signedUrl:undefined
 const [url,poster,captions]=await Promise.all([sign(m.path),sign(m.thumbnail),sign(m.captions)])
 show({url,poster,captions})
 }
 const scheduled=m.state==='published'&&m.publish_at&&Date.parse(m.publish_at)>Date.now()
 return <article className="studio-panel"><h3>{m.title}</h3><p>{m.description}</p>{status}
 {source?<video controls playsInline autoPlay crossOrigin="anonymous" style={{width:'100%',maxHeight:'65vh'}} src={source.url} poster={source.poster} onPlay={()=>{if(!manage)void Promise.resolve(db.from('lesson_media_views').insert({media_id:m.id})).catch(()=>{})}} onError={()=>{show(null);alert('Playback failed. Retry or ask the admin to check the format.')}}>{source.captions&&<track kind="captions" srcLang="en" label="English" src={source.captions} default/>}</video>:<button disabled={busy} onClick={()=>run(play,'')}>Play video</button>}
 {manage&&<><p>{scheduled?'Scheduled':m.state} · {m.premium?'Premium only':'Follows lesson access'} · {m.lesson_media_views?.[0]?.count||0} distinct viewers {m.bytes?" · "+(m.bytes/1048576).toFixed(2)+" MB":""}</p>
 <details><summary>Manage video</summary><form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,fields=new FormData(form),get=(k:string)=>String(fields.get(k)||'').trim()
 run(async()=>{
 const patch:any={title:get('title'),description:get('description'),position:Number(get('position')),cohort_id:get('cohort')||null,premium:fields.has('premium'),state:get('state'),publish_at:get('date')?new Date(get('date')).toISOString():null}
 const added:string[]=[],retire:string[]=[]
 try{
 for(const [key,kind] of [['path','video'],['thumbnail','thumb'],['captions','captions']]){
 const file=fields.get(key)
 if(file instanceof File&&file.size){patch[key]=await uploadMedia(m.lesson_id,file,kind,progress);added.push(patch[key]);if(m[key])retire.push(m[key])}
 }
 ok(await db.from('lesson_media').update(patch).eq('id',m.id).eq('path',m.path).select('id').single())
 }catch(e){if(added.length)await bucket.remove(added);throw e}
 if(retire.length)ok(await bucket.remove(retire))
 form.reset();show(null);reload()
 },'Video settings saved.')
 }}>
 <label>Video title<input required name="title" defaultValue={m.title}/></label>
 <label>Description<textarea name="description" defaultValue={m.description}/></label>
 <label>Display order<input type="number" name="position" required min="1" defaultValue={m.position}/></label>
 <label>Publication<select name="state" defaultValue={m.state}><option value="draft">Draft / unpublished</option><option value="published">Published</option><option value="archived">Archived</option></select></label>
 <label>Publish from · local time (optional)<input name="date" type="datetime-local" defaultValue={m.publish_at?new Date(Date.parse(m.publish_at)-new Date(m.publish_at).getTimezoneOffset()*60000).toISOString().slice(0,16):''}/></label>
 <label>Cohort<select name="cohort" defaultValue={m.cohort_id||''}><option value="">All eligible cohorts</option>{cohorts.map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 <label><input name="premium" type="checkbox" defaultChecked={m.premium}/> Restrict to Premium students</label>
 <label>Replace video<input type="file" name="path" accept=".mp4,.webm"/></label>
 <label>Thumbnail<input type="file" name="thumbnail" accept=".png,.jpg,.jpeg"/></label>
 <label>Captions<input type="file" name="captions" accept=".vtt"/></label>
 {busy&&<progress max={100} value={pct}/>}
 <button className="gold" disabled={busy}>Save video settings</button>
 <button type="button" disabled={busy} onClick={()=>window.confirm('Permanently delete this video and its attachments?')&&run(async()=>{
 ok(await db.from('lesson_media').update({state:'archived'}).eq('id',m.id));ok(await bucket.remove([m.path,m.captions,m.thumbnail].filter(Boolean)));ok(await db.from('lesson_media').delete().eq('id',m.id));reload()
 })}>Delete video</button>
 </form></details></>}
 </article>
}
