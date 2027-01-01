import {Gallery} from "../../components/Archive";
import Executives from "./Executives";
// About the academy. Only what the CEO has published appears here: the page makes
// no claims about achievements, partners, accreditations or people that are not on record.
import {BookOpen, Globe2, Video, Users, Award} from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { loadContact, loadProgrammes, loadWebsiteContent } from "../../lib/public";
import { ACADEMY_NAME, routes } from "../../lib/config";
import { History } from "./History";
import { isHistory } from "../../lib/academyHistory";
import { PublicLayout, PublicState } from "./PublicLayout";

const ACTIVITIES = [
  {icon:BookOpen,title:"Structured Stock Trading Programs",text:"We run cohort-based online training programs (including our flagship 12-week Cohort 2 track with Standard and Premium learning tiers) designed to take beginners from market fundamentals to confident trade execution."},
  {icon:Globe2,title:"Dual-Market Education",text:"Our curriculum covers both local and global equities—teaching learners how to research, analyze, and invest in companies listed on the Nigerian Exchange (NGX) and major U.S. stock exchanges."},
  {icon:Video,title:"Practical Labs & Live Sessions",text:"We go beyond slides with interactive virtual classes, real-time market breakdowns, risk management workshops, and guest speaker sessions featuring active analysts and finance practitioners."},
  {icon:Users,title:"Community & Mentorship",text:"Every learner joins a supportive community of peers across multiple universities, backed by dedicated facilitators, accountability check-ins, and ongoing guidance."},
  {icon:Award,title:"Certification & Growth",text:"Active participants who complete our training receive completion certificates and access to continuous learning resources as they build their investment journey."},
];

export default function AboutPage() {
  const page = useData(() => Promise.all([loadContact(), loadProgrammes(), loadWebsiteContent("about_note"), loadWebsiteContent("instructor")]), []);
  const [contact, programmes, notes, people] = page.data ?? [null, [], [], []];
  const programme = programmes[0] ?? null;
  const name = contact?.academy_name || ACADEMY_NAME;

  return (
    <PublicLayout>
      <PublicState loading={page.initialLoading} error={page.error} onRetry={page.reload} />
      <section className="hero hero--slim">
        <div className="container">
          <span className="eyebrow">About us</span>
          <h1>{name}</h1>
          <p className="hero__lead">Empowering the Next Generation of Smart Investors.</p>
        </div>
      </section>

      {page.error ? null : (
        <>

          <section className="section section--tight">
            <div className="container two-col">
              <div className="prose">
                <h2>About Us</h2>
                <p>NairaStock Academy is a financial literacy and stock trading education initiative dedicated to bridging the gap between academic theory and real-world investing. Launched in May 2026, our mission is to equip students and young professionals with the practical knowledge, analytical skills, and confidence needed to navigate both the Nigerian Exchange (NGX) and the U.S. stock market.</p>
                <p>We believe financial independence shouldn’t be reserved for finance professionals or institutional traders. Through structured training, mentorship, and hands-on learning, we break down complex market concepts into clear, actionable frameworks that anyone can apply.</p>
                {notes.filter(item=>!isHistory(item.category)).map((item) => (
                  <section key={item.id}><h3>{item.title}</h3><p>{item.body}</p></section>
                ))}
                <p>
                  <Link to={routes.programme}>Read about the programme</Link> or <Link to={routes.curriculum}>see the curriculum</Link>.
                </p>
              </div>
              <aside className="stack">
                <div className="cohort-card">
                  <h3>Cohort 2 at a glance</h3>
                  {programme ? (
                    <dl className="key-values">
                      <div className="key-values__row"><dt>Programme</dt><dd>{programme.title}</dd></div>
                      <div className="key-values__row"><dt>Length</dt><dd>{programme.duration_weeks ? `${Math.max(1, Math.round(programme.duration_weeks / 4.33))} months` : "To be announced"}</dd></div>
                      <div className="key-values__row"><dt>Live sessions</dt><dd>{programme.sessions_per_week ?? 2} each week</dd></div>
                      <div className="key-values__row"><dt>Delivery</dt><dd>{programme.delivery_mode ?? "Online"}</dd></div>
                    </dl>
                  ) : <p className="muted small">Programme details will be published shortly.</p>}
                  <Link to={routes.programme} className="btn btn--secondary btn--block">About the bootcamp</Link>
                </div>
                <div className="cohort-card">
                  <h3>Our Vision</h3>
                  <p>To build a financially literate generation across Nigeria and beyond—turning curious students and beginners into disciplined, informed, and long-term investors.</p>
                </div>
              </aside>
            </div>
          </section>

          <section className="section section--alt">
            <div className="container">
              <header className="section__head">
                <h2 className="section__title">What We Do</h2>
              </header>
              <div className="feature-grid">
                {ACTIVITIES.map((standard) => (
                  <article key={standard.title} className="feature">
                    <span className="feature__icon"><standard.icon size={22} aria-hidden /></span>
                    <h3>{standard.title}</h3>
                    <p>{standard.text}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <section className="section">
            <div className="container two-col">
              <div className="prose">
                <span className="eyebrow">Cohort 2</span>
                <h2>What learners will achieve</h2>
                <p>The next bootcamp builds on the first cohort’s foundation and takes beginners from market fundamentals to a first live portfolio in 90 days.</p>
              </div>
              <div className="cohort-card">
                <ul className="check-list">
                  <li><strong>NGX &amp; US stock mastery</strong> — research and analyse Nigerian and global equities.</li>
                  <li><strong>Live portfolio setup</strong> — open a brokerage account and execute real trades with guidance.</li>
                  <li><strong>Practical market analysis</strong> — apply fundamental and technical analysis, risk management and charting.</li>
                  <li><strong>Internship and career access</strong> — top graduates may qualify for research analyst mentorship.</li>
                  <li><strong>Verifiable completion certificate</strong> — awarded after the capstone portfolio is completed.</li>
                </ul>
                <Link to={routes.programme} className="btn btn--secondary btn--block">See the Cohort 2 programme</Link>
              </div>
            </div>
          </section>

          <Executives/>
          {!page.initialLoading && <History items={notes}/>}
          {people.length > 0 ? (
            <section className="section">
              <div className="container">
                <header className="section__head">
                  <span className="eyebrow">People</span>
                  <h2 className="section__title">Who teaches the programme</h2>
                </header>
                <div className="team-grid">
                  {people.map((person) => (
                    <article key={person.id} className="team-card">
                      {person.category ? <span className="eyebrow">{person.category}</span> : null}
                      <h3 style={{ marginTop: person.category ? 12 : 0 }}>{person.title}</h3>
                      {person.summary ? <p>{person.summary}</p> : null}
                      {person.body && person.body !== person.summary ? <p>{person.body}</p> : null}
                    </article>
                  ))}
                </div>
              </div>
            </section>
          ) : null}



          <section className="section section--navy section--tight">
            <div className="container two-col" style={{ alignItems: "center" }}>
              <div>
                <h2 className="section__title" style={{ color: "#fff" }}>Explore Cohort 2</h2>
                <p className="section__lead">See the packages, or ask us anything.</p>
              </div>
              <div className="cluster">
                <Link to={routes.packages} className="btn btn--gold btn--lg">Packages & prices</Link>
                <Link to={routes.contact} className="btn btn--on-dark btn--lg">Contact us</Link>
              </div>
            </div>
          </section>
        </>
      )}
    <div className="container section"><Gallery/></div></PublicLayout>
  );
}


