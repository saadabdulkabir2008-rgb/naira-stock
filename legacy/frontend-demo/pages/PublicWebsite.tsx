import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Globe2,
  GraduationCap,
  Menu,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { api } from "../api";
import BrandLogo from "../components/BrandLogo";

type Programme = {
  id: number;
  title: string;
  description: string;
  duration: string;
  delivery: string;
};

type Internship = {
  id: number;
  title: string;
  organisation: string;
  description: string;
  status: string;
};

type AcademySite = {
  programme: Programme & {
    tagline: string;
    sessions_per_week: number;
  };
  packages: Array<{
    code: string;
    name: string;
    base_price: number;
    price: number;
    features: string[];
  }>;
  promotion: {
    is_active: boolean;
    discount_percent: number;
    partner_name: string;
    starts_at: string | null;
    ends_at: string | null;
  };
  internship_eligibility: string;
  certificate_requirement: string;
};

type WebsiteItem = {
  id: number;
  title: string;
  category: string;
  summary: string;
  body: string;
  sort_order: number;
  is_published: boolean;
};

type PublicContent = {
  curriculum: WebsiteItem[];
  articles: WebsiteItem[];
  faqs: WebsiteItem[];
  instructors: WebsiteItem[];
};

const curriculumIcons = [Globe2, BookOpen, BarChart3, ShieldCheck];

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString("en-NG")}`;
}

function PublicNav({ openLogin }: { openLogin: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <header className="public-nav">
      <a className="brand" href="#top" aria-label="NairaStock Academy home">
        <BrandLogo />
      </a>
      <button className="menu-button" aria-label={open ? "Close navigation" : "Open navigation"} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <X /> : <Menu />}
      </button>
      <nav className={open ? "nav-links open" : "nav-links"} aria-label="Main navigation">
        <a href="#programmes" onClick={() => setOpen(false)}>Programmes</a>
        <a href="#curriculum" onClick={() => setOpen(false)}>Curriculum</a>
        <a href="#academy" onClick={() => setOpen(false)}>The academy</a>
        <a href="#insights" onClick={() => setOpen(false)}>Insights</a>
        <a href="#faqs" onClick={() => setOpen(false)}>FAQs</a>
        <button className="button button-small button-outline" onClick={openLogin}>Demo Login</button>
      </nav>
    </header>
  );
}

export default function PublicWebsite({ openLogin }: { openLogin: () => void }) {
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [academySite, setAcademySite] = useState<AcademySite | null>(null);
  const [academySiteLoading, setAcademySiteLoading] = useState(true);
  const [academySiteError, setAcademySiteError] = useState("");
  const [content, setContent] = useState<PublicContent | null>(null);
  const [contentLoading, setContentLoading] = useState(true);
  const [contentError, setContentError] = useState("");
  const [programmesLoading, setProgrammesLoading] = useState(true);
  const [programmesError, setProgrammesError] = useState("");
  const [internships, setInternships] = useState<Internship[]>([]);
  const [internshipsLoading, setInternshipsLoading] = useState(true);
  const [internshipsError, setInternshipsError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    api("/api/programmes")
      .then((rows) => {
        if (!Array.isArray(rows)) throw new Error("The programme service returned an unexpected response.");
        if (current) setProgrammes(rows);
      })
      .catch((e) => { if (current) setProgrammesError(e instanceof Error ? e.message : "Unable to load programmes"); })
      .finally(() => { if (current) setProgrammesLoading(false); });
    api("/api/internships")
      .then((rows) => {
        if (!Array.isArray(rows)) throw new Error("The opportunities service returned an unexpected response.");
        if (current) setInternships(rows);
      })
      .catch((e) => { if (current) setInternshipsError(e instanceof Error ? e.message : "Unable to load opportunities"); })
      .finally(() => { if (current) setInternshipsLoading(false); });
    api("/api/public/academy")
      .then((data) => {
        if (!data?.programme || !Array.isArray(data.packages) || !data.promotion) {
          throw new Error("The academy website service returned an unexpected response.");
        }
        if (current) setAcademySite(data as AcademySite);
      })
      .catch((e) => { if (current) setAcademySiteError(e instanceof Error ? e.message : "Unable to load academy details"); })
      .finally(() => { if (current) setAcademySiteLoading(false); });
    api("/api/public/content")
      .then((data) => {
        if (!Array.isArray(data?.curriculum) || !Array.isArray(data?.articles) || !Array.isArray(data?.faqs) || !Array.isArray(data?.instructors)) {
          throw new Error("The website content service returned an unexpected response.");
        }
        if (current) setContent(data as PublicContent);
      })
      .catch((e) => { if (current) setContentError(e instanceof Error ? e.message : "Unable to load website content"); })
      .finally(() => { if (current) setContentLoading(false); });
    return () => { current = false; };
  }, []);

  function applicationForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    api("/api/applications", {
      method: "POST",
      body: JSON.stringify({
        full_name: form.get("name"),
        email: form.get("email"),
        phone: form.get("phone"),
        programme_id: Number(form.get("programme")),
        package: form.get("package"),
      }),
    })
      .then(() => { setSubmitted(true); setError(""); formElement.reset(); })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to submit the demonstration application"));
  }

  return (
    <>
      <PublicNav openLogin={openLogin} />
      <main id="top">
        {academySite?.promotion.is_active && <div className="campaign-banner">
          <span>{academySite.promotion.discount_percent}% programme offer</span>
          <span>In partnership with {academySite.promotion.partner_name}</span>
          {academySite.promotion.ends_at && <span>Ends {new Date(academySite.promotion.ends_at).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span>}
        </div>}
        <section className="hero">
          <div className="hero-content">
            <span className="eyebrow gold">Stock Market &amp; Investment Bootcamp</span>
            <h1>Understand the market.<br /><em>Invest with a method.</em></h1>
            <p>{academySite?.programme.tagline || "Practical education in Nigerian and global markets, company analysis, charting, portfolio concepts and risk management."}</p>
            <div className="hero-actions">
              <a className="button" href="#programmes">Explore programmes <ArrowRight size={18} /></a>
              <a className="text-link" href="#curriculum">See what you will learn <ChevronRight size={17} /></a>
            </div>
            <div className="hero-proof">
              <span><Globe2 size={17} /> Nigerian and global markets</span>
              <span><TrendingUp size={17} /> {academySite?.programme.duration || "3 months"}</span>
              <span><ShieldCheck size={17} /> Risk before speculation</span>
            </div>
          </div>
          <div className="hero-visual" aria-label="NairaStock learning framework">
            <div className="framework-panel">
              <div className="framework-heading">
                <span className="framework-icon"><GraduationCap size={22} /></span>
                <span><small>THE NAIRSTOCK APPROACH</small><strong>Learn with a process</strong></span>
              </div>
              <ol className="framework-steps">
                <li><span>01</span><div><strong>Understand</strong><small>Markets, businesses and instruments</small></div></li>
                <li><span>02</span><div><strong>Analyse</strong><small>Evidence, price structure and context</small></div></li>
                <li><span>03</span><div><strong>Manage risk</strong><small>Plan before taking a position</small></div></li>
                <li><span>04</span><div><strong>Reflect</strong><small>Review decisions and keep learning</small></div></li>
              </ol>
              <p><ShieldCheck size={16} /> Education, not promises of returns.</p>
            </div>
          </div>
        </section>

        <div className="trust-strip" aria-label="Areas of study">
          <span>FINANCIAL FOUNDATIONS</span><i />
          <span>FUNDAMENTAL ANALYSIS</span><i />
          <span>TECHNICAL ANALYSIS</span><i />
          <span>RISK MANAGEMENT</span>
        </div>

        <section className="section" id="programmes">
          <div className="section-heading">
            <div><span className="eyebrow gold">Programmes</span><h2>Choose a learning pathway.</h2></div>
            <p>{academySiteLoading
              ? "Programme duration, schedule and package details are loaded from academy records."
              : academySite
                ? `${academySite.programme.duration} of practical stock-market education, delivered ${academySite.programme.delivery.toLowerCase()} with ${academySite.programme.sessions_per_week} ${academySite.programme.sessions_per_week === 1 ? "session" : "sessions"} each week.`
                : "Programme duration, schedule and package details are currently unavailable."}</p>
          </div>
          {programmesError && <div className="error-message" role="alert">{programmesError}</div>}
          {programmesLoading && <div className="loading-state" role="status" aria-live="polite">Loading programmes…</div>}
          {!programmesLoading && !programmesError && programmes.length === 0 && <div className="empty-state panel">No programmes are currently available.</div>}
          {!programmesLoading && !programmesError && programmes.length > 0 && <div className="programme-grid">
            {programmes.map((programme) => (
              <article className="programme-card" key={programme.id}>
                <div className="programme-icon"><BookOpen /></div>
                <span className="status-pill">{programme.delivery}</span>
                <h3>{programme.title}</h3>
                <p>{programme.description}</p>
                <div className="programme-meta"><span><b>Duration</b>{programme.duration}</span><span><b>Format</b>{programme.delivery}</span></div>
                <a href="#register" className="card-link">Apply for this programme <ChevronRight size={16} /></a>
              </article>
            ))}
          </div>}
        </section>

        <section className="curriculum-section" id="curriculum">
          <div className="curriculum-intro">
            <span className="eyebrow gold">Curriculum themes</span>
            <h2>Build understanding before taking action.</h2>
            <p>Learn to ask better questions about markets and investments. The precise modules depend on the programme and cohort.</p>
            <a className="card-link" href="#register">Find your programme <ArrowRight size={16} /></a>
          </div>
          <div className="curriculum-list">
            {contentLoading && <div className="loading-state" role="status">Loading curriculum…</div>}
            {contentError && <div className="error-message" role="alert">{contentError}</div>}
            {content?.curriculum.map((item, index) => {
              const Icon = curriculumIcons[index] || BookOpen;
              return <article key={item.id}>
                <span className="curriculum-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="curriculum-icon"><Icon size={20} /></span>
                <div><h3>{item.title}</h3><p>{item.summary || item.body}</p></div>
              </article>;
            })}
            {!contentLoading && !contentError && content?.curriculum.length === 0 && <p className="empty-state">Curriculum themes will appear when published.</p>}
          </div>
        </section>

        <section className="package-section">
          <div>
            <span className="eyebrow gold">Packages</span>
            <h2>Choose the support that fits.</h2>
            <p>Compare the published Standard and Premium programme options. Prices and package benefits are loaded from academy records.</p>
            {academySite?.promotion.is_active && <p className="campaign-detail">{academySite.promotion.discount_percent}% off during the current offer. The offer ends on {academySite.promotion.ends_at ? new Date(academySite.promotion.ends_at).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "the configured end date"}.</p>}
            {academySiteLoading && <div className="loading-state" role="status">Loading package options…</div>}
            {academySiteError && <div className="error-message" role="alert">{academySiteError}</div>}
          </div>
          <div className="package-cards" aria-label="Programme packages">
            {academySite?.packages.map((plan) => (
              <article className={`package-card ${plan.code === "premium" ? "package-card-featured" : ""}`} key={plan.code}>
                <div className="package-card-title">
                  <div><span className="eyebrow gold">{plan.name === "Premium" ? "More personal support" : "A strong foundation"}</span><h3>{plan.name}</h3></div>
                  {plan.code === "premium" && <span className="package-recommended">MENTORSHIP</span>}
                </div>
                <div className="package-price">
                  {academySite.promotion.is_active && <del>{formatNaira(plan.base_price)}</del>}
                  <strong>{formatNaira(plan.price)}</strong>
                  <span>for the full programme</span>
                </div>
                <ul>{plan.features.map((feature) => <li key={feature}><CheckCircle2 size={17} />{feature}</li>)}</ul>
                <a className="button button-outline" href="#register" onClick={() => {
                  const select = document.querySelector<HTMLSelectElement>('select[name="package"]');
                  if (select) select.value = plan.name;
                }}>Apply for {plan.name} <ArrowRight size={16} /></a>
              </article>
            ))}
            {!academySiteLoading && !academySiteError && academySite?.packages.length === 0 && <div className="empty-state panel">No packages are currently published.</div>}
          </div>
          <p className="package-demo-note">Package benefits describe the academy programme. This demonstration does not host live classes or accept payments.</p>
        </section>

        <section className="academy-section" id="academy">
          <div className="academy-copy">
            <span className="eyebrow gold">The academy</span>
            <h2>Knowledge before speculation.</h2>
            <p>{academySite?.programme.description || "Our learning approach connects financial foundations, market analysis and disciplined decision-making. It is designed to help learners understand both the opportunities and the risks involved."}</p>
            <ul>
              <li><CheckCircle2 size={18} /> Structured learning, not stock tips</li>
              <li><CheckCircle2 size={18} /> Nigerian and international market context</li>
              <li><CheckCircle2 size={18} /> Practice in a fictional portfolio environment</li>
              {academySite?.certificate_requirement && <li><CheckCircle2 size={18} /> {academySite.certificate_requirement}</li>}
            </ul>
          </div>
          <aside className="academy-note">
            <span className="academy-note-icon"><Users size={22} /></span>
            <span className="eyebrow">Learning support</span>
            <h3>{content?.instructors.length ? "Meet the instructors" : "Instructor profiles"}</h3>
            {contentLoading && <p>Loading published instructor profiles…</p>}
            {content?.instructors.map((instructor) => <div className="instructor-profile" key={instructor.id}>
              <strong>{instructor.title}</strong>
              {instructor.category && <small>{instructor.category}</small>}
              <p>{instructor.body}</p>
            </div>)}
            {!contentLoading && !contentError && content?.instructors.length === 0 && <p>Instructor profiles will appear here when published. Confirm current availability with the academy.</p>}
            {contentError && <div className="error-message" role="alert">{contentError}</div>}
            <p className="instructor-eligibility">{academySite?.internship_eligibility || "Internship placement is not guaranteed."} The integrated live classroom is not available in this demonstration.</p>
            <a href="#faqs">Read common questions <ChevronRight size={16} /></a>
          </aside>
        </section>

        <section className="opportunities-section">
          <div className="section-heading">
            <div><span className="eyebrow gold">Career pathways</span><h2>Explore internship opportunities.</h2></div>
            <p>Research analyst internship opportunities may be available to qualifying graduates. Placement is competitive, subject to eligibility and not guaranteed; current openings appear below when published.</p>
          </div>
          {internshipsError && <div className="error-message" role="alert">{internshipsError}</div>}
          {internshipsLoading && <div className="loading-state" role="status" aria-live="polite">Loading opportunities…</div>}
          <div className="opportunity-list">
            {internships.map((opportunity) => (
              <article key={opportunity.id}>
                <span className="opportunity-icon"><GraduationCap size={20} /></span>
                <div><small>DEMONSTRATION OPPORTUNITY · {opportunity.organisation}</small><h3>{opportunity.title}</h3><p>{opportunity.description}</p></div>
                <span className="status-pill">{opportunity.status}</span>
              </article>
            ))}
            {!internshipsLoading && !internshipsError && internships.length === 0 && <div className="empty-state panel">No opportunities are currently listed.</div>}
          </div>
        </section>

        <section className="insights-section" id="insights">
          <div className="section-heading">
            <div><span className="eyebrow gold">Learning notes</span><h2>Principles worth practising.</h2></div>
            <p>Short educational notes for curious learners—not personal investment advice.</p>
          </div>
          <div className="insights-grid">
            {contentLoading && <div className="loading-state" role="status">Loading articles…</div>}
            {contentError && <div className="error-message" role="alert">{contentError}</div>}
            {content?.articles.map((article) => (
              <details className="insight-item" key={article.id}>
                <summary><span>{article.category}</span><strong>{article.title}</strong><small>Read note <ArrowRight size={14} /></small></summary>
                <p>{article.body}</p>
              </details>
            ))}
            {!contentLoading && !contentError && content?.articles.length === 0 && <div className="empty-state">No educational notes have been published yet.</div>}
          </div>
        </section>

        <section className="faq-section" id="faqs">
          <div className="faq-heading">
            <span className="faq-icon"><CircleHelp size={22} /></span>
            <span className="eyebrow gold">FAQs</span>
            <h2>Clear answers for your next step.</h2>
            <p>This is a demonstration platform. Confirm current programme terms directly with the academy.</p>
          </div>
          <div className="faq-list">
            {contentLoading && <div className="loading-state" role="status">Loading FAQs…</div>}
            {contentError && <div className="error-message" role="alert">{contentError}</div>}
            {content?.faqs.map((faq) => <details key={faq.id}><summary>{faq.title}<ChevronRight size={18} /></summary><p>{faq.body}</p></details>)}
            {!contentLoading && !contentError && content?.faqs.length === 0 && <div className="empty-state">FAQs will appear here when published.</div>}
          </div>
        </section>

        <section className="registration" id="register">
          <div className="registration-copy">
            <span className="eyebrow gold">Demonstration application</span>
            <h2>Take the next step.</h2>
            <p>This form creates a clearly labelled fictional application. It does not create an enrolment or process admission or payment.</p>
            <div className="registration-note"><ShieldCheck size={18} /><span><b>Demo protection</b>Use fictional details only.</span></div>
          </div>
          <form className="application-form" onSubmit={applicationForm}>
            {submitted && <div className="success-message" role="status"><CheckCircle2 /> Your demo application was submitted.</div>}
            {error && <div className="error-message" role="alert">{error}</div>}
            <label>Full name<input name="name" required placeholder="Demo Student" /></label>
            <label>Email address<input name="email" type="email" required placeholder="student@example.demo" /></label>
            <label>Phone number<input name="phone" required placeholder="+234 000 000 0000" /></label>
            <div className="form-row">
              <label>Programme<select name="programme" defaultValue="" required disabled={programmesLoading || programmes.length === 0}><option value="" disabled>Select a programme</option>{programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.title}</option>)}</select></label>
              <label>Package<select name="package" required>{academySite?.packages.map((plan) => <option key={plan.code}>{plan.name}</option>) || <><option>Standard</option><option>Premium</option></>}</select></label>
            </div>
            <button className="button" type="submit" disabled={programmesLoading || programmes.length === 0}>Submit demonstration application <ChevronRight size={18} /></button>
          </form>
        </section>
      </main>
      <footer>
        <div className="brand footer-brand"><BrandLogo /></div>
        <p>Demonstration platform — not an official production academy system. No real payments, trades or live classes.</p>
      </footer>
    </>
  );
}
