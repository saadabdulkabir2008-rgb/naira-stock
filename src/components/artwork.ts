import QR from 'qrcode'
import {base,bucket,ok,portrait} from './studioShared'
const palettes:any={Midnight:['#06163c','#1f51bd','#ffd270','#ffffff'],Jade:['#052f31','#087168','#b5edcb','#ffffff'],Ivory:['#fffaf0','#f1d998','#975019','#0b2150']}
export const themes=Object.keys(palettes)
export async function draw(c:HTMLCanvasElement,record:any,style:any,photo:ImageBitmap|null,zoom:number,x:number,y:number,tall:boolean,ref?:string){
 const W=2160,H=tall?2700:2160
 c.width=W;c.height=H
 const g=c.getContext('2d')!,[dark,light,gold,white]=palettes[style.theme],cx=style.theme==='Jade'?1470:1080,cy=H*.39,r=H*.215
 const grad=g.createLinearGradient(0,0,W,H);grad.addColorStop(0,dark);grad.addColorStop(.52,light);grad.addColorStop(1,dark);g.fillStyle=grad;g.fillRect(0,0,W,H)
 if(style.art){const bg=await portrait(ok(await bucket.download(style.art)));g.globalAlpha=.22;g.drawImage(bg,0,0,W,H);g.globalAlpha=1;bg.close()}
 g.strokeStyle=gold;g.lineWidth=4;g.strokeRect(60,60,W-120,H-120)
 g.save();g.globalAlpha=.19
 for(let i=0;i<22;i++){g.beginPath();g.arc(cx,cy,r+40+i*32,0,Math.PI*2);g.stroke()}
 for(let i=0;i<18;i++){let top=H*.49+Math.sin(i*.9)*120-i*16;g.fillStyle=gold;g.fillRect(110+i*112,top,48,160);g.fillRect(132+i*112,top-68,4,300)}
 g.restore()
 function line(t:string,Y:number,size:number,color=white,weight=700,X=1080,max=1810){g.fillStyle=color;g.textAlign='center';g.font=weight+' '+size+'px Arial';g.fillText(t,X,Y,max)}
 line('N A I R A S T O C K     /     A C A D E M Y',183,57,gold)
 line(record.category.toUpperCase(),285,46)
 g.save();g.beginPath()
 if(style.theme==='Ivory')g.roundRect(cx-r,cy-r,r*2,r*2,[r,r,34,34]);else g.arc(cx,cy,r,0,Math.PI*2)
 g.lineWidth=26;g.strokeStyle=gold;g.stroke();g.clip();g.fillStyle=dark;g.fillRect(0,0,W,H)
 if(photo){let k=Math.max(2*r/photo.width,2*r/photo.height)*zoom,w=photo.width*k,h=photo.height*k;g.drawImage(photo,cx-w/2+x*(w/2-r),cy-h/2+y*(h/2-r),w,h)}
 else line('Your portrait',cy,62,white,600,cx)
 g.restore()
 if(style.theme==='Jade'){line('NSA',cy,178,gold,900,465,540);line(record.cohort_name,cy+100,62,white,600,465,570)}
 line(record.title,H*.684,87,gold)
 line(record.holder,H*.765,143)
 line(record.programme,H*.825,56,white,500)
 line(record.cohort_name,H*.89,52,gold)
 if(ref){const qr=document.createElement('canvas');await QR.toCanvas(qr,base+'/recognition/'+ref,{width:228,margin:2});g.drawImage(qr,1830,H-340,216,216);line('Scan to check this announcement',H*.942,35,white,400)}
 else line('P R E V I E W',H*.945,42,white)
}
