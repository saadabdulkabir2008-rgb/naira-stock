import {randomBytes,createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
const [email,output]=process.argv.slice(2);
if(!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]+$/.test(email)||!output) throw Error("Specify the temporary email and private output location.");
const password="NS-"+randomBytes(18).toString("base64url");
const digest=createHash("sha256").update(password).digest("hex");
const sql=readFileSync("supabase/release/shared-login.sql","utf8")+"\n"+readFileSync("supabase/release/deferred-activation.sql","utf8").replace(/^begin;\s*$/m,"").replace(/^commit;\s*$/m,"")+"\n"+readFileSync("supabase/release/student-signup.sql","utf8");
const setup=`begin;
${sql}
do $$ begin
 if exists(select from public.profiles where role='ceo') then raise exception 'Already activated'; end if;
 update academy_private.invites set proof=decode('${digest}','hex'),expires=now()+interval '7 days'
 where requested='ceo' and email='${email}' and claimed is null;
 if not found then raise exception 'No pending main admin'; end if;
end $$;
notify pgrst,'reload schema';
commit;`;
writeFileSync(output,["NairaStock Academy | First sign-in","https://nairastock-academy.pages.dev/login",email,password,"Use once within seven days. Enter your own email and a different password. Never share your permanent password."].join("\r\n"),{flag:"wx",mode:0o600});
for(const [file,content] of [["shared-login",setup],["activate-account",readFileSync("supabase/functions/activate-account/index.ts","utf8")]]){
 writeFileSync(".tmp-review/"+file+".html",'<meta charset="utf-8"><pre>'+content.replaceAll("&","&amp;").replaceAll("<","&lt;")+"</pre>");
}


