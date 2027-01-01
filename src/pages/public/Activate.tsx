import {useState,type FormEvent} from "react";
import {Button,Field,Input,Notice} from "../../components/ui";
import {supabase} from "../../lib/supabase";
import {FUNCTIONS,SUPABASE_ANON_KEY,routes} from "../../lib/config";

export default function Activate({initial,temporary,owner,cancel}:{initial:string;temporary:string;owner:boolean;cancel:()=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const email=owner?String(form.get("email")).trim().toLowerCase():initial;
    const password=String(form.get("password"));
    if(owner&&(email===initial||email!==String(form.get("emailAgain")).trim().toLowerCase()))return setError("Enter your own email twice. It must differ from the temporary address.");
    if(password!==form.get("confirm")||password===temporary)return setError("Enter a different password and repeat it exactly.");
    setError("");setBusy(true);
    try{
      const res=await fetch(FUNCTIONS+"/activate-account",{method:"POST",headers:{"Content-Type":"application/json",apikey:SUPABASE_ANON_KEY},
        body:JSON.stringify({initial,temporary,email,password,name:form.get("name")})});
      if(!res.ok)throw Error((await res.json()).message||"Could not activate the account.");
      const { error: signInError } = await supabase.auth.signInWithPassword({email,password});
      if(signInError)throw Error("Your account was created, but automatic sign-in did not complete. Return to the sign-in page and use your new email and password.");

      location.replace(routes.login);
    }catch(e){setError(e instanceof Error?e.message:"Could not complete setup.");}
    finally{setBusy(false)}
  }
  return <div className="auth-card"><h1>{owner?"Set up your main admin account":"Choose your password"}</h1>
    <p>Complete this step before opening the dashboard. The temporary password will stop working.</p>
    <form className="stack" onSubmit={submit}>
      {error&&<Notice tone="danger">{error}</Notice>}
      {owner&&<>
        <Field label="Your full name"><Input name="name" required minLength={2} maxLength={120}/></Field>
        <Field label="Your own email"><Input type="email" name="email" required autoComplete="off"/></Field>
        <Field label="Repeat your email"><Input type="email" name="emailAgain" required autoComplete="off"/></Field>
      </>}
      <Field label="New password" hint="Use 12–72 characters with uppercase, lowercase and a number."><Input type="password" name="password" required minLength={12} maxLength={72} autoComplete="new-password"/></Field>
      <Field label="Repeat new password"><Input type="password" name="confirm" required autoComplete="new-password"/></Field>
      <Button type="submit" loading={busy}>Save and sign in</Button>
      <button type="button" className="link-btn" disabled={busy} onClick={cancel}>Back to sign in</button>
    </form></div>;
}

