Deno.serve(async req=>{
 const headers={"Access-Control-Allow-Origin":"https://nairastock-academy.pages.dev","Access-Control-Allow-Headers":"apikey,content-type","Access-Control-Allow-Methods":"OPTIONS,POST","Cache-Control":"no-store"};
 const reply=(status:number)=>Response.json({ok:status===201},{status,headers});
 if(req.method==="OPTIONS") return new Response(null,{headers});
 if(req.method!=="POST")return reply(405);
 try{
 const body=await req.json();
 if(Object.keys(body).some(k=>!["email","password","full_name"].includes(k))) return reply(400);
 const email=body.email.trim().toLowerCase(), full_name=body.full_name.trim(),password=body.password;
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254||full_name.length<2||full_name.length>100||typeof password!=="string"||password.length<12||new TextEncoder().encode(password).length>72||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password))return reply(400);
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const post=(path:string,data:unknown)=>fetch(Deno.env.get("SUPABASE_URL")+path,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(data)});
 const limit=await post("/rest/v1/rpc/student_signup_allowed",{bucket_key:req.headers.get("cf-connecting-ip")||req.headers.get("x-forwarded-for")?.split(",")[0]||"unknown"});
 if(!limit.ok)return reply(503);
 if(await limit.json()!==true)return reply(429);
 const result=await post("/auth/v1/admin/users",{email,password,email_confirm:true,app_metadata:{academy_registration:"public_student"},user_metadata:{full_name}});
 return reply(result.ok?201:409);
 }catch{return reply(400)}
});
