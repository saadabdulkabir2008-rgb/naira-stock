import {useState,useEffect,useRef} from 'react'
import {supabase as db} from '../lib/supabase'
import {useData} from '../lib/data'
import {AppShell} from './layout/AppShell'
import {Code,bucket,ok,save,upload,useAction,useStudents,verify} from './studioShared'
import {PublicLayout} from '../pages/public/PublicLayout'
import {Link} from '../lib/router'
async function files(f:File){
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
 const original=await upload(f,'originals')
 let preview=null
 try{
 if(f.type!=='application/pdf'){
 const img=await createImageBitmap(f),c=document.createElement('canvas')
 c.width=Math.min(660,img.width);c.height=Math.round(c.width*img.height/img.width)
 c.getContext('2d')!.drawImage(img,0,0,c.width,c.height);img.close()
 const b=await new Promise<Blob>((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('Preview failed')),'image/jpeg',.83))
 preview=await upload(new File([b],'preview.jpg',{type:'image/jpeg'}),'previews')
 }
 return {original,preview,filename:f.name,sha256}
 }catch(e){await bucket.remove([original]);throw e}
}
async function path(item:any,pub:boolean,full:boolean){
 return pub?ok(await db.rpc('gallery_file',{ref:item.id,full_size:full})):full?item.original:item.preview
}
function Preview({item,pub}:{item:any;pub:boolean}){
 const el=useRef<HTMLDivElement>(null),[src,set]=useState(''),[err,error]=useState(false)
 useEffect(()=>{let alive=true,url=''
 const obs=new IntersectionObserver(entries=>{if(!entries.some(e=>e.isIntersecting))return;obs.disconnect()
 ;(async()=>{const k=await path(item,pub,false);if(k&&alive){const b=ok(await bucket.download(k));if(alive){url=URL.createObjectURL(b);set(url)}}})().catch(()=>error(true))})
 if(el.current)obs.observe(el.current)
 return ()=>{obs.disconnect();alive=false;if(url)URL.revokeObjectURL(url)}
 },[item.id,item.preview,pub])
 return <div ref={el} style={{minHeight:32}}>{src?<img loading="lazy" src={src} alt={'Certificate preview for '+item.holder}/>:err?'Preview unavailable':null}</div>
}
export function GalleryPage(){return <PublicLayout><div className="container section"><Gallery/></div></PublicLayout>}
export function Gallery(){return <section className="studio" id="cohort-one"><span className="eyebrow">Cohort 1 archive</span><h2>First Cohort — Certificates &amp; Achievements</h2><p>Our first cohort studied equity markets and portfolio management across Nigeria and the US. This public archive records the work and certificates from that completed cohort; it is not a new certificate application.</p><Archive mode="public"/></section>}
export function ManageArchive(){return <AppShell area="admin" title="First cohort certificates" description="Check the name, dates and printed number against the original before confirming an award."><Archive mode="admin"/></AppShell>}
export function Archive({mode}:{mode:'public'|'admin'|'student'}){
 const admin=mode==='admin',pub=mode==='public',people=useStudents(admin),{run,busy,status}=useAction()
 const page=useData(async()=>ok(await (pub?db.rpc('original_gallery'):db.from('academy_originals').select('*').order('filename'))),[mode])
 const [term,search]=useState(''),[filter,choose]=useState(''),[limit,more]=useState(6),[edit,set]=useState<any>(null),[progress,report]=useState('')
 const rows=(page.data||[]).filter((x:any)=>(!filter||filter===x.state)&&[x.holder,x.number,x.printed_id,x.filename,x.programme].join(' ').toLowerCase().includes(term.trim().toLowerCase()))
 async function batch(input:File[]){
 let count=0;const failed:string[]=[]
 for(const f of input){report('Processing '+f.name)
 try{if(f.size>20971520)throw Error('File exceeds 20 MB')
 const info=await files(f)
 const result=await db.from('academy_originals').insert(info)
 if(result.error){await bucket.remove([info.original,...info.preview?[info.preview]:[]]);throw result.error}
 count++}catch(e:any){failed.push(f.name+' – '+e.message)}
 }
 report(count+' private drafts saved. '+failed.join(' • '));page.reload()
 }
 return <div className="studio">
 {admin&&<div className="studio-panel"><h2>Upload originals</h2><label>JPEG, PNG or PDF · up to 20 MB each<input type="file" disabled={busy} accept="image/jpeg,image/png,application/pdf" multiple onChange={e=>{const list=Array.from(e.target.files||[]);e.target.value='';if(list.length)run(()=>batch(list),'Import finished.')}}/></label><p>{progress}</p>
 <p>Each original gets a unique online number. If several documents share a printed ID, keep it in the printed ID field. Gallery publication requires the student’s consent.</p></div>}
 {mode==='student'&&<p className="muted">Cohort 1 certificates are displayed publicly on the About page. This portal only shows certificates issued for your current enrolment.</p>}
 {status}{page.error&&<p>{page.error}</p>}
 {admin&&edit&&<form className="studio-panel" onSubmit={e=>{e.preventDefault();run(async()=>{
 const {id,consent,created_at,original,preview,filename,sha256,...changes}=edit; if(edit.state==="issued"&&!edit.student)throw Error("Link the matching student before issuing.")
 ok(await db.from('academy_originals').update(changes).eq('id',id).select().single());set(null);page.reload()
 })}}><h2>Review {edit.filename}</h2>
 <Preview key={edit.original} item={edit} pub={false}/>
 <label>Student account<select value={edit.student||''} onChange={e=>set({...edit,student:e.target.value||null})}><option value="">Unassigned</option>{people.map(p=><option value={p.id} key={p.id}>{p.full_name} · {p.email}</option>)}</select></label>
 {Object.entries({holder:'Holder name',title:'Certificate title',programme:'Programme',cohort:'Cohort',printed_id:'Printed ID',number:'Unique online number',issued:'Issue date'}).map(([k,l])=><label key={k}>{l}<input type={k==='issued'?'date':'text'} value={edit[k]||''} readOnly={k==='number'&&edit.state==='issued'} onChange={e=>set({...edit,[k]:k==='number'?e.target.value.toUpperCase():k==='issued'?e.target.value||null:e.target.value})}/></label>)}
 <label>Replace the saved file immediately<input type="file" disabled={busy} accept="image/jpeg,image/png,application/pdf" onChange={e=>{const f=e.target.files?.[0];if(f&&window.confirm('Replace the original now and reset consent?'))run(async()=>{
 const info=await files(f)
 try{ok(await db.from('academy_originals').update(info).eq('id',edit.id).select().single())}catch(e){await bucket.remove([info.original,...info.preview?[info.preview]:[]]);throw e}
 set({...edit,...info});page.reload()
 })}}/></label>
 <label>Status<select value={edit.state} onChange={e=>set({...edit,state:e.target.value})}><option value="draft">Private draft</option><option value="issued">Confirmed award</option><option value="revoked">Revoke permanently</option></select></label>
 {['gallery','downloads'].map(k=><label key={k}><input type="checkbox" checked={edit[k]} onChange={e=>set({...edit,[k]:e.target.checked})}/>{k==='gallery'?'List in public gallery with consent':'Allow public original download with consent'}</label>)}
 <div className="tools"><button disabled={busy} onClick={e=>{if(edit.state==='revoked'&&!window.confirm('Permanently revoke this certificate?'))e.preventDefault()}}>Save record</button><button type="button" onClick={()=>set(null)}>Cancel</button></div></form>}
 {mode!=='student'&&<div className="tools"><input aria-label="Search certificates" placeholder="Search names or certificate numbers" value={term} onChange={e=>search(e.target.value)}/>{admin&&<select aria-label="Status filter" value={filter} onChange={e=>choose(e.target.value)}><option value="">All statuses</option><option>draft</option><option>issued</option><option>revoked</option></select>}<span>{rows.length} records</span></div>}
 {page.initialLoading?'Loading certificates…':!rows.length&&!page.error?<p>{pub?'No matching certificates approved for public display.':'No matching originals.'}</p>:null}
 <div className="studio-list">{rows.slice(0,limit).map((x:any)=><article className="studio-panel" key={x.id}>
 <Preview item={x} pub={pub}/><h3>{x.holder||x.filename}</h3><p>{x.title} · {x.cohort}</p><p>{x.programme}</p><small>{x.number} {x.issued} {x.state}</small>
 {admin&&<p>{x.filename} · {x.consent?'Consent received':'No public consent'} {x.gallery?' · Gallery selected':''}</p>}
 {admin&&x.state!=='revoked'&&<button onClick={()=>{set(x);window.scrollTo({top:0,behavior:'smooth'})}}>Review & edit</button>}
 {(!pub||x.downloads)&&x.state!=='revoked'&&<button onClick={()=>run(async()=>{const k=await path(x,pub,true);if(!k)throw Error('Download unavailable');save(ok(await bucket.download(k)),x.filename||x.number+'.'+k.split('.').pop())},'Download started.')}>Download original</button>}
 {mode==='student'&&x.state==='issued'&&<label><input type="checkbox" checked={x.consent} disabled={busy} onChange={()=>run(async()=>{ok(await db.rpc('original_consent',{ref:x.id,allowed:!x.consent}));page.reload()})}/> I allow public name verification and gallery display, including download if the academy enables it.</label>}
 {x.number&&x.state!=='draft'&&<Code url={verify(x.number)}/>}</article>)}</div>
 {limit<rows.length&&<button onClick={()=>more(limit+6)}>Show more</button>}
 {pub&&<Link to="/verify">Check a certificate number</Link>}
 </div>
}

