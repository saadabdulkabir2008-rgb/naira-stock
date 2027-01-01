import {useState} from 'react'
import {AppShell} from './layout/AppShell'
import {useData} from '../lib/data'
import {supabase as db} from '../lib/supabase'
import {Link} from '../lib/router'
import {useAction,ok,useStudents} from './studioShared'
import {groupBars,ohlc,indicators,sizing,type Bar} from '../lib/labMath'
import {useStudent,NotEnrolled} from '../pages/student/shared'
const fmt=(v:number|null)=>v!==null&&Number.isFinite(v)?v.toLocaleString('en',{maximumFractionDigits:2}):'—'
function Chart({set,values:v,dataset:d}:any){
 const bars=groupBars(d.prices,v.frame||'Daily'),ind=indicators(bars)
 if(!bars.length)return <p>No prices for this dataset.</p>
 const count=Math.min(+v.zoom||40,bars.length),max=bars.length-count,offset=Math.min(+v.offset||0,max),start=max-offset
 const slice=bars.slice(start,start+count), candles=slice.every(ohlc),latest=ind[start+count-1]
 const extras=[+v.support,+v.resistance].filter(n=>n>0&&isFinite(n))
 const prices=slice.flatMap((b,i)=>[b.low??b.close,b.high??b.close,ind[start+i].sma??b.close]).concat(extras)
 const hi=Math.max(...prices),lo=Math.min(...prices),step=650/count,X=(i:number)=>65+step*(i+.5),Y=(n:number)=>25+(hi-n)*230/(hi-lo||1)
 const line=(values:(number|null)[],color:string)=> <polyline fill="none" stroke={color} strokeWidth="3" points={values.map((n,i)=>n===null?'':X(i)+','+Y(n)).join(' ')}/>
 const returns=slice.slice(1).map((b,i)=>b.close/slice[i].close-1)
 const avg=returns.reduce((a,b)=>a+b,0)/returns.length
 const vol=Math.sqrt(returns.reduce((a,b)=>a+(b-avg)**2,0)/(returns.length-1))
 return <section>
 <strong>{d.symbol} · {d.currency} · {d.data_type} · {d.as_of}</strong>
 <small>{d.source_name} · {d.description}</small>
 <div className="tools"><label>Timeframe<select value={v.frame||'Daily'} onChange={e=>set({frame:e.target.value,offset:0})}>{['Daily','Weekly','Monthly'].slice(d.interval==='monthly'?2:d.interval==='weekly'?1:0).map(t=><option key={t}>{t}</option>)}</select></label>
 <label>Chart type<select value={candles?v.type||'Candlesticks':'Line'} onChange={e=>set({type:e.target.value})}><option>Line</option>{candles&&<option>Candlesticks</option>}</select></label></div>
 {!candles&&<small>Closing prices only. Candles need open, high, low and close.</small>}
 <svg viewBox="0 0 750 300" role="img" aria-label={d.symbol+' price chart'} style={{background:'#0b2146',width:'100%',borderRadius:14}}>
 {[0,.25,.5,.75,1].map(f=><g key={f}><path d={'M65 '+(25+230*f)+'h650'} stroke="#344968"/><text y={30+230*f} x="6" fill="white" fontSize="14">{fmt(hi-f*(hi-lo))}</text></g>)}
 {candles&&v.type!=='Line'?slice.map((b,i)=><g key={i} stroke={b.close>=b.open!?'#44dfbb':'#ff8189'}><line x1={X(i)} x2={X(i)} y1={Y(b.low!)} y2={Y(b.high!)}/><line x1={X(i)} x2={X(i)} y1={Y(b.open!)} y2={Y(b.close)+.2} strokeWidth={Math.min(24,step*.65)}/><title>{b.date+' · '+[b.open,b.high,b.low,b.close].join(' / ')}</title></g>):line(slice.map(b=>b.close),'#71ceff')}
 {line(slice.map((_,i)=>ind[start+i].sma),'#ffc749')}
 {['support','resistance'].map(k=>+v[k]>0&&<g key={k}><line x1={65} x2={715} y1={Y(+v[k])} y2={Y(+v[k])} stroke="white" strokeDasharray="8 5"/><text x="75" y={Y(+v[k])-4} fill="white">{k}</text></g>)}
 <text x="65" y="285" fill="white">{slice[0].date}</text><text x="715" y="285" textAnchor="end" fill="white">{slice.at(-1)?.date}</text></svg>
 <div className="tools"><label>Zoom · {count} bars<input type="range" min={Math.min(5,bars.length)} max={bars.length} value={count} disabled={bars.length<=5} onChange={e=>set({zoom:+e.target.value})}/></label><label>History · {offset} bars back<input type="range" min={0} max={max} value={offset} disabled={!max} onChange={e=>set({offset:+e.target.value})}/></label></div>
 <strong>Close {fmt(slice.at(-1)!.close)} · SMA 10 {fmt(latest.sma)} · RSI 14 {fmt(latest.rsi)}</strong>
 <small>Gold shows the last ten closes averaged at each point. RSI compares smoothed gains and losses over 14 periods. A dash means insufficient history. Volatility of visible period returns {returns.length>1?fmt(vol*100)+'%':'—'}.</small>
 </section>
}
const tables:any={research:'research_reports',chart:'chart_exercises',risk:'risk_plans',portfolio:'portfolios'}
const kinds:any={research:'Fundamental research',chart:'Chart analysis',risk:'Risk plan',portfolio:'Portfolio review'}
const fields:any={research:{company:'Company profile and business model',source:'Source, year and currency',income:'Income statement and earnings changes',balance:'Balance sheet and financial health',flow:'Cash flow and investment needs',peer:'Peer comparison and valuation assumptions'},chart:{trend:'Trend and evidence',levels:'Why these support and resistance levels?'},risk:{allocation:'Allocation and diversification across holdings',losses:'Loss limits and capital preservation',journal:'Trade journal, emotions and next decision',scenario:'What happens if the price gaps below your stop?'}}
function Inputs({v,set,kind}:any){
 const nums=kind==='research'?{sales:'Revenue',prior:'Prior revenue',profit:'Net income',assets:'Current assets',liabilities:'Current liabilities',price:'Share price',eps:'Earnings per share'}:kind==='risk'?{capital:'Practice capital',percent:'Loss budget (%)',entry:'Entry price',stop:'Stop price',target:'Target price'}:{support:'Support',resistance:'Resistance'}
 const size=sizing(+v.capital,+v.percent,+v.entry,+v.stop,+v.target)
 return <>
 <div className="tools">{Object.entries(nums).map(([k,l])=><label key={k}>{l}<input type="number" step="any" value={v[k]??''} onChange={e=>set({[k]:e.target.value})}/></label>)}</div>
 {kind==='risk'&&<p>{size?'Whole units '+size.units+' · Allocation '+fmt(size.weight)+'% · Planned loss '+fmt(size.loss)+' · Reward per unit of risk '+fmt(size.reward):'Enter positive amounts with stop below entry, target above entry and a budget no higher than 100%.'} This long-position exercise excludes fees and slippage. Actual losses can exceed the budget. For education only.</p>}
 {kind==='research'&&<p>Revenue growth {+v.prior>0&&v.sales?fmt((v.sales/v.prior-1)*100)+'%':'—'} · Net margin {+v.sales>0&&v.profit?fmt(v.profit/v.sales*100)+'%':'—'} · Current ratio {+v.liabilities>0&&v.assets?fmt(v.assets/v.liabilities):'—'} · P/E {+v.eps>0&&v.price?fmt(v.price/v.eps):'—'}</p>}
 {Object.entries(fields[kind]).map(([k,l])=><label key={k}>{String(l)}<textarea rows={2} maxLength={5000} value={v[k]||''} onChange={e=>set({[k]:e.target.value})}/></label>)}
 </>
}
export function StudentLabs(){
 const s=useStudent()
 return <AppShell area="student" title="Analysis workspaces" description="Save research, study charts and submit your work for review.">{s.error|| (s.initialLoading?'Loading…':s.data?.enrolment?<Labs cohort={s.data.cohort?.id}/>:s.data?<NotEnrolled student={s.data}/>:null)}</AppShell>
}
export function ReviewLabs(){return <AppShell area="admin" title="Review analysis" description="Open a submission to give feedback or return it for revision."><Labs admin/></AppShell>}
function Labs({admin=false,cohort}:{admin?:boolean;cohort?:string}){
 const [kind,pick]=useState('research'),[v,change]=useState<any>({}),[id,edit]=useState(''),[feedback,note]=useState(''),people=useStudents(admin)
 const {run,busy,status}=useAction()
 const set=(p:any)=>change({...v,...p})
 const page=useData(async()=>{const [datasets,...items]=await Promise.all([db.from('market_datasets').select('*').eq('is_published',true),...Object.values(tables).map(t=>db.from(String(t)).select('*').order('created_at',{ascending:false}))])
 return {datasets:ok(datasets),rows:items.flatMap((it,i)=>ok(it).map((r:any)=>({...r,kind:Object.keys(tables)[i],status:r.review_status||r.status,title:r.title||r.name,feedback:r.feedback||r.reviewer_feedback})))}
 },[])
 const rows=page.data?.rows||[],datasets=page.data?.datasets||[]
 const row=rows.find((r:any)=>r.id===id)
 const d=datasets.find((x:any)=>x.id===v.dataset)
 const reset=(k:string)=>{pick(k);edit('');change({});note('')}
 function open(r:any){pick(r.kind);edit(r.id);note('');change({...r.sections,...r.chart_config,...r.plan,title:r.title,market:r.market||r.sections?.market||r.chart_config?.market||r.plan?.market,symbol:r.symbol||r.sections?.symbol||r.plan?.symbol,dataset:r.dataset_id||r.plan?.dataset,notes:r.analysis_notes||r.sections?.notes||r.plan?.notes});window.scrollTo(0,0)}
 async function persist(send:boolean){
 const {title,dataset,...fields}=v
 if(!title?.trim()||title.trim().length<3)throw Error('Enter a title of three or more characters.')
 if(send&&!v.notes?.trim())throw Error('Write your analysis notes before submitting.')
 if(kind==='chart'&&!d)throw Error('Choose a price series.')
 if(kind==='research'&&!v.symbol?.trim())throw Error('Enter the company symbol.')
 const patch:Record<string,unknown>=kind==='research'?{title,symbol:v.symbol.trim().toUpperCase(),market:v.market||'NGX',sections:fields,dataset_id:dataset||null}:kind==='chart'?{title,dataset_id:dataset,chart_config:fields,analysis_notes:v.notes||''}:{title,cohort_id:cohort,plan:v}
 const table=db.from(tables[kind])
 const item=ok(await (id?table.update(patch).eq('id',id):table.insert(patch)).select('id').single())
 edit(item.id);page.reload()
 if(send){ok(await db.rpc('submit_learning_work',{p_kind:kind,p_work_id:item.id}));page.reload()}
 reset(kind)
 }
 function review(approved:boolean){run(async()=>{if(!feedback.trim())throw Error('Enter feedback first.')
 ok(await db.rpc('review_learning_work',{p_kind:kind,p_work_id:id,p_feedback:feedback.trim(),p_approved:approved}));reset(kind);page.reload()},'Feedback sent.')}
 const visible=rows.filter((r:any)=>r.kind===kind&&(!admin||r.status==='submitted'))
 const locked=admin||(row&&row.status!=='draft')
 return <div className="studio">{status}{page.initialLoading?'Loading…':page.error}
 <div className="tools">{Object.keys(kinds).map(k=><button key={k} aria-pressed={kind===k} onClick={()=>reset(k)}>{kinds[k]}{admin?' ('+rows.filter((r:any)=>r.status==='submitted'&&r.kind===k).length+')':''}</button>)}</div>
 {(!admin||row)&&kind!=='portfolio'&&<div className="studio-panel">
 <h2>{admin?'Review submission':id?'Saved work':'New analysis'}</h2>
 <fieldset disabled={locked||busy}>
 <label>Workspace title<input required maxLength={160} value={v.title||''} onChange={e=>set({title:e.target.value})}/></label>
 <div className="tools"><label>Market<select value={v.market||'NGX'} onChange={e=>set({market:e.target.value,symbol:'',dataset:''})}><option>NGX</option><option>US</option></select></label>
 <label>Price series<select value={v.dataset||''} onChange={e=>set({dataset:e.target.value,symbol:datasets.find((a:any)=>a.id===e.target.value)?.symbol||'',offset:0})}><option value="">Choose a series</option>{datasets.filter((a:any)=>a.market===(v.market||'NGX')).map((a:any)=><option key={a.id} value={a.id}>{a.symbol} · {a.data_type} · {a.as_of}</option>)}</select></label>
 {kind==='research'&&<label>Instrument symbol<input maxLength={30} value={v.symbol||''} onChange={e=>set({symbol:e.target.value,dataset:''})}/></label>}</div>
 <p>{v.market==='US'?'US exercise · Identify the listing exchange and ticker. Compare annual and quarterly filings and check currency, share count and reporting period.':'NGX exercise · Find the issuer’s trading symbol and annual report. Check whether the accounts use naira, thousands or millions before comparing two periods.'}</p>
 {d&&<Chart dataset={d} values={v} set={set}/>}
 <Inputs kind={kind} v={v} set={set}/>
 <label>Analysis notes<textarea rows={4} maxLength={20000} value={v.notes||''} onChange={e=>set({notes:e.target.value})}/></label>
 </fieldset>
 {!locked&&<div className="tools"><button disabled={busy} onClick={()=>run(()=>persist(false),'Draft saved.')}>Save draft</button><button disabled={busy} className="gold" onClick={()=>run(()=>persist(true),'Submitted for review.')}>Submit for review</button></div>}
 {id&&<button onClick={()=>reset(kind)}>Close work</button>}</div>}
 {kind==='portfolio'&&!admin&&<Link to="/app/portfolio">Open your practice portfolio</Link>}
 {admin&&row&&<section className="studio-panel">{kind==='portfolio'&&<Holdings id={id}/>}<label>Reviewer feedback<textarea value={feedback} onChange={e=>note(e.target.value)}/></label><div className="tools"><button disabled={busy} onClick={()=>review(true)}>Approve review</button><button disabled={busy} onClick={()=>review(false)}>Return for revision</button></div></section>}
 <h2>{admin?'Awaiting review':'Your work'}</h2>
 {!visible.length&&!page.loading&&<p>No entries in this section yet.</p>}
 {visible.map((r:any)=><div className="studio-panel" key={r.id}><strong>{r.title} · {r.status.replaceAll('_',' ')}</strong>
 {admin&&<p>{people.find(p=>p.id===r.student_id)?.full_name||'Student'}</p>}
 {r.feedback&&<p>Feedback · {r.feedback}</p>}
 {kind==='portfolio'&&!admin?<><p>{r.description} · {r.base_currency}</p>{r.review_status==='not_submitted'&&<button disabled={busy} onClick={()=>run(async()=>{ok(await db.rpc('submit_learning_work',{p_kind:'portfolio',p_work_id:r.id}));page.reload()},'Submitted for review.')}>Submit portfolio</button>}</>:<button onClick={()=>open(r)}>{admin?'Read submission':r.status==='draft'?'Edit draft':'View work'}</button>}</div>)}
 </div>
}
function Holdings({id}:{id:string}){
 const p=useData(async()=>ok(await db.from('portfolio_holdings').select('*').eq('portfolio_id',id)),[id])
 return <div>{p.error||(!p.data?.length?'No holdings yet.':p.data.map((r:any)=><p key={r.id}>{r.symbol} · {r.quantity} units · {r.currency} {r.average_price} · {r.rationale}</p>))}</div>
}

