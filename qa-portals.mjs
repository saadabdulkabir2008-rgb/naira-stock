import {createServer} from "vite";
import {startLocalStack} from "./tools/local-stack/server.mjs";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)(process.env.TEMP+"/naira-qa/node_modules/playwright-core");
const site="http://localhost:5189",stack=await startLocalStack({websiteOrigin:site});
const vite=await createServer({server:{port:5189,strictPort:true,proxy:Object.fromEntries(["/rest","/auth","/functions","/r2"].map(k=>[k,{target:stack.base}]))}});
await vite.listen();
const b=await chromium.launch({channel:"chrome",args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
const pages=[];
try{
const fs=createRequire(import.meta.url)('node:fs');
await stack.sql("delete from payments where reference='LOCAL-DEMO-0001'");
await stack.sql("update payment_settings set is_active=true");
const sql=fs.readFileSync('supabase/release/admin-payment-decisions.sql','utf8');await stack.sql(sql.split('alter policy')[0]);await stack.sql('alter policy'+sql.split('alter policy')[1]);

for(const key of ["ceo","emeka"]){
 const a=stack.accounts.find(x=>x.email.startsWith(key+"@"));
 const p=await b.newPage();pages.push(p);p.setDefaultTimeout(45000);p.setDefaultNavigationTimeout(65000);await p.route("**/*",r=>r.request().url().startsWith(site)?r.continue():r.abort());
 p.on("pageerror",e=>console.log(e.message.slice(0,100)));
 await p.goto(site+"/login");await p.locator('input[type=email]').first().fill(a.email);await p.locator('input[type=password]').first().fill(a.password);await p.locator('form button[type=submit]').first().click();
 await p.waitForURL(site+(key==="ceo"?"/admin":"/app")+"**");console.log(p.url());
}
const [h,s]=pages;
for (const p of pages){
p.on('response',r=>{if(r.status()>=400)console.log(r.status(),new URL(r.url()).pathname)});
p.on('dialog',d=>d.accept());
await p.waitForTimeout(900);
const paths=await p.locator('.side__nav a').evaluateAll(as=>as.map(a=>a.getAttribute("href")));
console.log(paths.length,'routes');
await p.setViewportSize({width:375,height:790});
await p.getByLabel('Open menu').click();await p.getByLabel('Close navigation').click();
for(const path of paths){
await p.getByLabel("Open menu").click();await p.locator('.side__nav a[href="'+path+'"]').first().click();await p.waitForTimeout(650);
const body=await p.locator('body').innerText();
if(!body||/could not be loaded|something went wrong|page not found|failed to load/i.test(body)||await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2))console.log('CHECK',path,body.slice(0,90),await p.evaluate(()=>document.documentElement.scrollWidth));
}
}
await h.goto(site+'/admin/settings');await h.getByText('Accepting transfers').waitFor();console.log('settings OK');await h.setViewportSize({width:1366,height:850});await h.screenshot({path:'qa-admin.png'});
await s.goto(site+'/app/payments');await s.waitForTimeout(900);await s.screenshot({path:'qa-student.png'});await s.getByLabel('Transfer reference',{exact:false}).fill('QA-TRANSFER-1234');await s.getByLabel('Account name you paid from',{exact:false}).fill('Emeka Local');
await s.getByText("Send payment details").click();await s.getByText("Transfer submitted",{exact:true}).waitFor();console.log("submitted");
await h.goto(site+"/finance");await h.getByText("Verify",{exact:true}).first().click();await h.waitForTimeout(900);
await s.reload();await s.getByText("Your place is confirmed",{exact:true}).waitFor();console.log('payment verified');
}catch(e){console.log(e.message.slice(0,200));for(const p of pages)console.log(p.url(),(await p.locator("body").innerText()).slice(-390));process.exitCode=1}finally{await b.close();await vite.close();process.exit(process.exitCode||0)}