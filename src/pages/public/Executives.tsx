import {useState} from "react";
import {Share2, Image as Poster} from "lucide-react";
import "./executives.css";

// Portrait centres and diameters in the supplied 960 × 1280 announcement.
const members: [string,string,number,number,number][] = [
  ["Mr. Fawwaz Muhammad Noibi","Founder & Lead Instructor",195,426,154],
  ["John Dukup Bwotang","Co-Founder",480,426,154],
  ["Salami Abdullahi","Head of Research & Market Analyst",765,426,154],
  ["Musa Daniel","Secretary General",163,719,121],
  ["Edeh Abigail Chidera","Head of Training & Operations",374,719,121],
  ["Ayanladun Ramota Olateju","Head of Finance",586,719,121],
  ["Umar Aliyu Ja’afar","Head of Sponsorship & Partnership",798,719,121],
  ["Rabiu Kaosara Oluwaseun","Head of Content Creation",163,980,121],
  ["Zainab Abubakar","Head of Program",374,980,121],
  ["Festus Isaac Chima","Head of Graphics Design",586,980,121],
  ["Mariam Hassan","Head of Media & Publicity",798,980,121]
];
const poster="/brand/executive-team.jpg";

export default function Executives(){
  const [message,setMessage]=useState("");
  async function share(){
    const url=location.origin+"/about#executives";
    try{
      if(navigator.share) await navigator.share({title:"Meet the NairaStock Academy Executive Team",url});
      else {await navigator.clipboard.writeText(url);setMessage("Team link copied.");}
    }catch(error){
      if(!(error instanceof DOMException && error.name==="AbortError"))setMessage("Copy this link to share it — "+url);
    }
  }
  return <section id="executives" className="section executives" aria-labelledby="executives-title">
    <div className="container">
      <header className="section__head">
        <span className="eyebrow">NairaStock Academy</span>
        <h2 id="executives-title" className="section__title">Meet the NairaStock Academy Executive Team</h2>
        <p>We are pleased to introduce the executive team of NairaStock Academy, a dedicated group of young leaders committed to building financial literacy and preparing the next generation for the stock and capital markets.</p>
        <p>Each member brings passion, discipline and a shared vision to make financial education accessible, practical and impactful. We look forward to the growth, learning and opportunities ahead under this team.</p>
      </header>
      <ul className="executive-roster">
        {members.map(([name,role,x,y,d])=><li key={name}>
          <div className="executive-photo" aria-hidden="true" style={{
            backgroundImage:"url("+poster+")",backgroundSize:96000/d+"% auto",
            backgroundPosition:(x-d/2)*100/(960-d)+"% "+(y-d/2)*100/(1280-d)+"%"
          }}/>
          <h3>{name}</h3><p>{role}</p>
        </li>)}
      </ul>
      <div className="executive-footer">
        <h3>Together, we are Building the Future of Financial Literacy.</h3>
        <p>Follow us and stay connected</p><p>LinkedIn · NairaStock Academy<br/>Instagram · NairaStock Academy</p>
        <p>Please share with friends and colleagues who want to learn about the stock market. 💙</p>
        <div className="cluster">
          <a className="btn btn--secondary" href={poster} target="_blank" rel="noopener noreferrer"><Poster size={17}/>View team poster</a>
          <button type="button" className="btn btn--primary" onClick={share}><Share2 size={17}/>Share this page</button>
        </div>
        <div role="status">{message}</div>
      </div>
    </div>
  </section>;
}
