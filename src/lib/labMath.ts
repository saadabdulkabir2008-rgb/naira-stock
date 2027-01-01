export type Bar={date:string;open?:number;high?:number;low?:number;close:number}
export const ohlc=(b:Bar)=>[b.open,b.high,b.low,b.close].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)&&b.low!<=Math.min(b.open!,b.close)&&b.high!>=Math.max(b.open!,b.close)
export function historyRows(raw:string,date:string,price:number){
 if(!raw.trim())return [{date,close:price}]
 const rows:Bar[]=[]
 for(const line of raw.trim().split(/\r?\n/)){
 const [day,...p]=line.split(',').map(x=>x.trim())
 if(day.toLowerCase()==='date'&&!rows.length)continue
 const [open,high,low,close]=p.map(Number),b={date:day,open,high,low,close}
 if(p.length!==4||!ohlc(b)||!/^\d{4}-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||day<=(rows.at(-1)?.date||''))throw Error('Use ascending dates and valid OHLC values. Check '+day)
 rows.push(b)
 }
 if(rows.length<2||rows.length>1500||rows.at(-1)?.date!==date||rows.at(-1)?.close!==price)throw Error('Enter 2–1500 rows ending on the as-of date and closing price.')
 return rows
}
export function groupBars(data:Bar[],frame:string){
 if(frame==='Daily')return data
 const map=new Map<string,Bar>()
 for(const bar of data){
 const d=new Date(bar.date+'T00:00:00Z')
 d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7)
 const k=frame==='Weekly'?d.toISOString().slice(0,10):bar.date.slice(0,7),a=map.get(k)
 map.set(k,!a?{...bar}:ohlc(a)&&ohlc(bar)?{date:a.date,open:a.open,high:Math.max(a.high!,bar.high!),low:Math.min(a.low!,bar.low!),close:bar.close}:{date:a.date,close:bar.close})
 }
 return [...map.values()]
}
export function indicators(data:Bar[]){
 let gains=0,losses=0
 return data.map((b,i)=>{
 const delta=i?b.close-data[i-1].close:0
 gains=(i>14?gains*13/14:gains)+Math.max(0,delta)/14
 losses=(i>14?losses*13/14:losses)+Math.max(0,-delta)/14
 return {sma:i<9?null:data.slice(i-9,i+1).reduce((v,x)=>v+x.close,0)/10,rsi:i<14?null:gains+losses?100*gains/(gains+losses):50}
 })
}
export function sizing(capital:number,percent:number,entry:number,stop:number,target:number){
 if(![capital,percent,entry,stop,target].every(x=>Number.isFinite(x)&&x>0)||percent>100||stop>=entry||entry>=target)return null
 const units=Math.floor(Math.min(capital/entry,(capital*percent/100)/(entry-stop)))
 return {units,loss:units*(entry-stop),weight:100*units*entry/capital,reward:(target-entry)/(entry-stop)}
}
