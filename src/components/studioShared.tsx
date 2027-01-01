import {useEffect,useState} from 'react'
import {supabase as db} from '../lib/supabase'
import {Link} from '../lib/router'
import QR from 'qrcode'
export const bucket=db.storage.from('academy-studio')
export function ok(r:any){if(r.error)throw Error(r.error.message);return r.data}
export const base=location.origin
export const verify=(n:string)=>'/verify?number='+encodeURIComponent(n)
export function Code({url}:{url:string}){
 const [src,set]=useState('')
 useEffect(()=>{QR.toDataURL(base+url,{width:192,margin:2}).then(set)},[url])
 return <div className="codes">{src&&<a download="verification.png" href={src}><img src={src} width="104" alt="Download verification QR code"/></a>}<Link to={url}>Verify online</Link><button onClick={()=>share(base+url)}>Share link</button></div>
}
export async function share(url:string,file?:File){
 try{if(navigator.share&&(!file||navigator.canShare?.({files:[file]})))await navigator.share(file?{files:[file]}:{url})
 else if(file)save(file,file.name)
 else {await navigator.clipboard.writeText(url);alert("Link copied.")}}catch(e:any){if(e.name!=='AbortError')prompt('Copy this link',url)}
}
export function save(b:Blob,name:string){const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
export function useAction(){
 const [msg,set]=useState(''),[busy,lock]=useState(false)
 async function run(job:()=>Promise<any>,success='Saved.'){if(busy)return;lock(true);set('');try{await job();set(success)}catch(e:any){set('Could not complete this action. '+e.message)}finally{lock(false)}}
 return {run,busy,status:<div role="status" className="studio-status">{busy?'Working…':msg}</div>}
}
export async function upload(f:File,path:string){
 if(!f||!f.size||f.size>20971520)throw Error('Choose a file up to 20 MB.')
 const h=Array.from(new Uint8Array(await f.slice(0,5).arrayBuffer())).join('.')
 const ext=h.startsWith('255.216.255.')?'jpg':h==='137.80.78.71.13'?'png':h==='37.80.68.70.45'&&path==='originals'?'pdf':''
 if(!ext||f.type!==({jpg:'image/jpeg',png:'image/png',pdf:'application/pdf'} as any)[ext])throw Error('Invalid file format.')
 const key=path+'/'+crypto.randomUUID()+'.'+ext
 if(ext!=='pdf'){const bmp=await createImageBitmap(f);bmp.close()}
 ok(await bucket.upload(key,f,{cacheControl:'0'}));return key
}
export async function portrait(file:Blob){const img=await createImageBitmap(file);if(img.width*img.height>42000000){img.close();throw Error('Please choose a smaller photo.')}return img}
export const png=(c:HTMLCanvasElement)=>new Promise<File>((resolve,reject)=>c.toBlob(b=>b?resolve(new File([b],'NairaStock.png',{type:'image/png'})):reject(Error('Export failed'))))
export function useStudents(enabled:boolean){
 const [people,set]=useState<any[]>([])
 useEffect(()=>{if(enabled)db.from('profiles').select('id,full_name,email').eq('role','student').eq('is_active',true).order('full_name').then(({data})=>set(data||[]))},[enabled])
 return people
}

