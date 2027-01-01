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

for(const p of pages){
await p.waitForTimeout(850);
for(const width of [1366,375]){
await p.setViewportSize({width,height:830});
if(width===375)await p.getByLabel('Open menu').click();
let search=p.getByLabel('Search portal menu');await search.fill('cert');
console.log(p.url(),width,await p.locator('.side__nav a').count(),await p.evaluate(()=>document.documentElement.scrollWidth));
await search.fill('');
}}
const pg=await b.newPage();for(let path of ['/','/login','/register','/about']){
await pg.goto(site+path);await pg.waitForTimeout(1100);
for(let width of [1366,375]){
await pg.setViewportSize({width,height:830});await pg.waitForTimeout(500);
console.log(path,width,await pg.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector('h1')?.innerText]));
if(width===1366&&['/','/login'].includes(path))await pg.screenshot({path:'layout'+(path==='/'?'home':'login')+'.jpg',quality:65});
}}
}finally{await b.close();await vite.close();await stack.close?.()}
