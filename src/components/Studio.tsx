import {useState,useEffect,useRef} from 'react'
import {AppShell} from './layout/AppShell'
import {PublicLayout} from '../pages/public/PublicLayout'
import {Link,useRouter} from '../lib/router'
import {useSession} from '../lib/session'
import {useData} from '../lib/data'
import {supabase as db} from '../lib/supabase'
import {base,bucket,ok,png,portrait,save,share,upload,useAction,useStudents} from './studioShared'
import {draw,themes} from './artwork'
const categories=['Student acceptance','Bootcamp participation','Programme completion','Graduation','Student achievement','Student ambassador','Competition winner','Special recognition','Investment education','Professional profile','Cohort campaign']
const blank={title:'',programme:'',category:categories[0],opens:new Date().toISOString().slice(0,10),closes:'',cohort_id:'',cohort_name:'',eligibility:'approved',published:false,templates:themes.map(theme=>({theme,name:theme}))}
export function Studio(){
 const {isOps,profile}=useSession(),{query}=useRouter(),[pick,select]=useState(query.get('campaign')||''),[draft,set]=useState<any>(null),[style,choose]=useState(0)
 const {run,status,busy}=useAction(),people=useStudents(isOps)
 const list=useData(async()=>{let [c,d,m,h]=await Promise.all([db.from('brand_campaigns').select('*').order('created_at',{ascending:false}),db.rpc('completed_designs'),db.from('brand_members').select('*'),isOps?db.from('cohorts').select('id,name,programmes(title)'):{data:[]}]);return {campaigns:ok(c),designs:ok(d),members:ok(m),cohorts:ok(h)}},[])
 const data=list.data,active=draft||data?.campaigns.find((c:any)=>c.id===pick),id=active?.id
 const patch=(change:any)=>set({...active,...change})
 const designs:any[]=data?.designs.filter((d:any)=>!id||d.campaign===id)||[]
 const members:any[]=data?.members.filter((m:any)=>m.campaign===id)||[]
 const edit=(item:any)=>{assign("");confirm("");select(item.id||'');set(item);choose(0)}
 const person=members.find(m=>m.student===profile?.id)?.approved_name||profile?.full_name
 const [student,assign]=useState(''),[name,confirm]=useState('')
 const [limit,more]=useState(12),[preview,display]=useState("")
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview])
 return <AppShell area={isOps?'admin':'student'} title="Personalized Branding Studio" description={isOps?'Create a campaign, approve participants and publish designs.':'Create an announcement with your approved name and photo.'}>
 <div className="studio">{status}{list.error&&<p>{list.error}</p>}{list.initialLoading?'Loading campaigns…':null}
 <div className="tools">{isOps&&<button onClick={()=>edit(blank)}>New campaign</button>}
 <select aria-label="Campaign" value={pick} onChange={e=>{select(e.target.value);set(null);choose(0);assign('');confirm('')}}><option value="">Choose campaign</option>{data?.campaigns.map((c:any)=><option value={c.id} key={c.id}>{c.title} · {c.cohort_name}{!c.published?' · Draft':''}</option>)}</select></div>
 {!active&&data&&<div className="studio-list">{data.campaigns.length===0?<p>{isOps?'Start with New campaign. Only published campaigns are available to eligible students.':'No campaigns available for your account yet.'}</p>:data.campaigns.map((c:any)=><button key={c.id} onClick={()=>{select(c.id);choose(0)}}>{c.title} · {c.cohort_name}</button>)}</div>}
 {active&&<div className="atelier"><div className="studio-panel">
 {isOps?<form onSubmit={e=>{e.preventDefault();run(async()=>{
 const {created_at,id,...body}=active
 if(new Set(body.templates.map((t:any)=>t.name.trim())).size!==body.templates.length)throw Error('Use distinct design names.')
 const item=ok(await (id?db.from('brand_campaigns').update(body).eq('id',id):db.from('brand_campaigns').insert(body)).select().single())
 edit(item);list.reload()
 })}}>
 <h2>Campaign details</h2>
 <datalist id="types">{categories.map(t=><option key={t}>{t}</option>)}</datalist>
 <label>Category · choose or type your own<input list="types" required value={active.category} onChange={e=>patch({category:e.target.value,eligibility:'approved'})}/></label>
 <label>Announcement<input required maxLength={110} value={active.title} onChange={e=>patch({title:e.target.value})}/></label>
 <label>Cohort<select required value={active.cohort_id} onChange={e=>{let h=data?.cohorts.find((a:any)=>a.id===e.target.value);patch({cohort_id:h?.id||'',cohort_name:h?.name||'',programme:h?.programmes?.title||''})}}><option value="">Select cohort</option>{data?.cohorts.map((h:any)=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
 <label>Programme<input required value={active.programme} onChange={e=>patch({programme:e.target.value})}/></label>
 <label>Who can participate?<select value={active.eligibility} onChange={e=>patch({eligibility:e.target.value})}><option value="approved">Only students I approve</option>{[0,1,8,9,10].includes(categories.indexOf(active.category))&&<option value="enrolled">Active or completed enrolment</option>}{[2,3].includes(categories.indexOf(active.category))&&<option value="graduate">Certificate holders</option>}</select></label>
 <div className="tools">{['opens','closes'].map(k=><label key={k}>{k} · Lagos<input required type="date" min={k==='closes'?active.opens:undefined} value={active[k]} onChange={e=>patch({[k]:e.target.value})}/></label>)}</div>
 <h3>Templates</h3>
 {active.templates.map((t:any,i:number)=>{
 const change=(a:any)=>{patch({templates:active.templates.map((v:any,j:number)=>i===j?{...v,...a}:v)});choose(i)}
 return <fieldset key={i}><legend>Design {i+1}</legend>
 <input required aria-label="Design name" value={t.name} onChange={e=>change({name:e.target.value})}/>
 <select aria-label="Theme" value={t.theme} onChange={e=>change({theme:e.target.value})}>{themes.map(n=><option key={n}>{n}</option>)}</select>
 <label>Background artwork<input type="file" accept="image/jpeg,image/png" onChange={e=>{const f=e.target.files?.[0];if(f)run(async()=>change({art:await upload(f,'art')}),'Artwork ready. Save campaign to apply.')}}/></label>
 {t.art&&<button type="button" onClick={()=>change({art:null})}>Clear artwork</button>}
 {active.templates.length>1&&<button type="button" onClick={()=>{patch({templates:active.templates.filter((_:any,j:number)=>j!==i)});choose(0)}}>Remove design</button>}</fieldset>})}
 {active.templates.length<12&&<button type="button" onClick={()=>patch({templates:[...active.templates,{theme:'Midnight',name:'Design '+(active.templates.length+1)}]})}>Add design</button>}
 <label><input type="checkbox" checked={active.published} onChange={e=>patch({published:e.target.checked})}/> Published during selected dates</label>
 <div className="tools"><button disabled={busy} className="gold">Save campaign</button>
 {id&&<><button type="button" onClick={()=>edit({...active,id:undefined,published:false,title:active.title+' copy'})}>Duplicate</button>
 <button type="button" onClick={()=>share(base+'/campaign/'+id)}>Share campaign</button>
 <button type="button" onClick={()=>window.confirm('Delete campaign and invalidate all its design links?')&&run(async()=>{ok(await db.from('brand_campaigns').delete().eq('id',id));set(null);select('');list.reload()},'Deleted.')}>Delete</button></>}</div>
 </form>:<><h2>{active.title}</h2><p>{active.programme} · {active.cohort_name}</p><p>Available through {active.closes}</p></>}
 {isOps&&id&&active.eligibility==='approved'&&<section><h3>Approve individual participants</h3>
 <select aria-label="Participant" value={student} onChange={e=>{assign(e.target.value);confirm(people.find(p=>p.id===e.target.value)?.full_name||'')}}><option value="">Select student</option>{people.map(p=><option value={p.id} key={p.id}>{p.full_name} · {p.email}</option>)}</select>
 <label>Confirmed name<input value={name} onChange={e=>confirm(e.target.value)}/></label>
 <button disabled={!student||busy||name.trim().length<2} onClick={()=>run(async()=>{ok(await db.from('brand_members').upsert({student,campaign:id,approved_name:name.trim()}));list.reload()})}>Approve student</button>
 {members.map(m=><p key={m.student}>{m.approved_name} <button onClick={()=>run(async()=>{ok(await db.from('brand_members').delete().eq('campaign',id).eq('student',m.student));list.reload()})}>Remove approval</button></p>)}</section>}
 </div>
 <Portrait key={id||'new'} record={{...active,holder:isOps?'Student name':person}} styleIndex={style} choose={choose} admin={isOps} reload={list.reload}/>
 </div>}
 <h2>{isOps?'Campaign participation':'My generated designs'}</h2>
 <p>{designs.length} designs {isOps?' · '+new Set(designs.map(d=>d.student)).size+' participants':''}</p>
 {preview&&<dialog open className="design-modal"><button onClick={()=>display("")}>Close preview</button><img src={preview} alt="Generated announcement"/></dialog>}
 {designs.slice(0,limit).map(d=><div className="tools studio-panel" key={d.id}>{d.holder} · {d.title} · {d.design}
 <button onClick={()=>run(async()=>display(URL.createObjectURL(ok(await bucket.download('designs/'+d.id+'.png')))),'')}>Preview</button>
 <button onClick={()=>run(async()=>save(ok(await bucket.download('designs/'+d.id+'.png')),'NairaStock.png'),'Download started.')}>Download design</button>
 <Link to={'/recognition/'+d.id}>Check record</Link></div>)}
 {limit<designs.length&&<button onClick={()=>more(limit+12)}>Show more</button>}</div></AppShell>
}

function Portrait({record,styleIndex,choose,admin,reload}:any){
 const [photo,set]=useState<ImageBitmap|null>(null),[zoom,z]=useState(1),[x,h]=useState(0),[y,v]=useState(0),[tall,size]=useState(false),[confirmed,check]=useState(false)
 const [result,show]=useState<File|null>(null),[err,error]=useState(''),canvas=useRef<HTMLCanvasElement>(null)
 const style=record.templates[styleIndex]||record.templates[0]
 const {run,status,busy}=useAction()
 const signature=JSON.stringify([record.title,record.category,record.holder,record.cohort_name,record.programme,style])
 useEffect(()=>()=>photo?.close(),[photo])
 useEffect(()=>{
 let alive=true;show(null);error('')
 const timer=setTimeout(async()=>{try{
 const temp=document.createElement('canvas')
 await draw(temp,record,style,photo,zoom,x,y,tall)
 if(!alive||!canvas.current)return
 const c=canvas.current;c.width=temp.width;c.height=temp.height;c.getContext('2d')!.drawImage(temp,0,0)
 }catch{if(alive)error('Preview unavailable. Check the artwork and try again.')}},130)
 return ()=>{alive=false;clearTimeout(timer)}
 },[signature,photo,zoom,x,y,tall])
 return <div className="studio-panel portrait"><h2>Design preview</h2>
 <div className="tools">{record.templates.map((t:any,i:number)=><button key={i} aria-pressed={styleIndex===i} onClick={()=>choose(i)}>{t.name}</button>)}</div>
 <canvas ref={canvas} aria-label="Personalized announcement preview"/>{err}
 <label>Choose portrait · JPEG or PNG<input type="file" accept="image/jpeg,image/png" onChange={e=>{const f=e.target.files?.[0];if(f)run(async()=>{if(!['image/jpeg','image/png'].includes(f.type)||f.size>10485760)throw Error('Choose a JPEG or PNG up to 10 MB.');set(await portrait(f));z(1);h(0);v(0)},'Photo loaded locally.')}}/></label>
 {photo&&<><label>Zoom<input type="range" min="1" max="4" step=".01" value={zoom} onChange={e=>z(+e.target.value)}/></label>
 <label>Horizontal position<input type="range" min="-1" max="1" step=".01" value={x} onChange={e=>h(+e.target.value)}/></label>
 <label>Vertical position<input type="range" min="-1" max="1" step=".01" value={y} onChange={e=>v(+e.target.value)}/></label></>}
 <select aria-label="Export size" value={Number(tall)} onChange={e=>size(e.target.value==='1')}><option value="0">Square · 2160 × 2160</option><option value="1">Portrait · 2160 × 2700</option></select>
 {!admin&&<><label><input type="checkbox" checked={confirmed} onChange={e=>check(e.target.checked)}/> I confirm my name is {record.holder}. Save this design for me and academy admins. Anyone with the QR link can check my name and announcement.</label>
 <button className="gold" disabled={!confirmed||busy||!photo||!!err} onClick={()=>run(async()=>{
 show(null);const d=ok(await db.rpc('brand_issue',{cid:record.id,style_name:style.name}))
 if(d.holder!==record.holder||d.title!==record.title||d.programme!==record.programme||d.cohort!==record.cohort_name)throw Error('Campaign changed. Reload before exporting.')
 const c=document.createElement('canvas');await draw(c,record,style,photo,zoom,x,y,tall,d.id)
 const file=await png(c);ok(await bucket.upload('designs/'+d.id+'.png',file,{cacheControl:'0'}));show(file);reload()
 },'Your design is ready.')}>{busy?"Saving high-resolution image…":"Generate my design"}</button>
 {result&&<div className="tools"><button onClick={()=>save(result,result.name)}>Download PNG</button><button onClick={()=>share(base,result)}>Share or save image</button></div>}</>}
 {status}</div>
}
export function Campaign({id,receipt=false}:{id:string;receipt?:boolean}){
 const page=useData(async()=>ok(await db.rpc(receipt?'brand_check':'brand_public',{ref:id})),[id,receipt])
 const c=page.data
 return <PublicLayout><section className="container section studio"><div className="portal-banner"><div><small>NAIRASTOCK ACADEMY · {receipt?'ANNOUNCEMENT RECORD':'CAMPAIGN'}</small>
 <h1 style={{color:'white'}}>{page.loading?'Loading…':page.error?'Unable to check record':c?.title||'This record is unavailable'}</h1>
 {c&&<><h2>{c.holder||c.category}</h2><p>{c.programme} · {c.cohort}</p>{!receipt?<Link className="btn btn--gold btn--md" to={'/app/studio?campaign='+id}>Open student studio</Link>:<p>Generated {new Date(c.date).toLocaleDateString()}. Compare these details with the graphic. This record is not a certificate.</p>}</>}</div></div></section></PublicLayout>
}

