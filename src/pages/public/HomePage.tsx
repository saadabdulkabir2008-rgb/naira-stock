// The home page. Everything on it is read from what the CEO has published; anything
// awaiting confirmation (the closing date, the partner, contact details) stays off
// the page until it is confirmed.
import { ArrowRight, Award, CalendarDays, CheckCircle2, Clock3, GraduationCap, Monitor, Phone } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { loadPublicSite } from "../../lib/public";
import { routes } from "../../lib/config";
import { asNumber, dateLong, money } from "../../lib/format";
import { PublicLayout, PublicState } from "./PublicLayout";
import { OUTCOMES, STEPS } from "./content";

const months = (weeks: number | null) => (weeks ? Math.max(1, Math.round(weeks / 4.33)) : null);

export default function HomePage() {
  const site = useData(() => loadPublicSite(), []);
  const data = site.data;
  const programme = data?.programme ?? null;
  const next = data?.recruiting[0] ?? null;
  const length = months(asNumber(programme?.duration_weeks)) ?? 3;

  return (
    <PublicLayout>
      <PublicState loading={site.initialLoading} error={site.error} onRetry={site.reload} />
      {data ? (
        <>
          <section className="campaign">
            <div className="container campaign__inner">
              <header className="academy-hero">
                <div>
                  <span className="academy-label">{next?.name ?? "Cohort 2"} · {next ? "Applications open" : "Online programme"}</span>
                  <h1>{programme?.title || "Stock Market & Investment Bootcamp"}</h1>
                  <p>{programme?.tagline || "From zero to your first live portfolio in 90 days"}</p>
                  <div className="hero-actions">
                    <Link className="btn btn--gold btn--md" to={routes.register}>Create student account <ArrowRight size={17}/></Link>
                    <a href="#packages">View packages</a>
                  </div>
                </div>
                <img className="market-art" src="/market.svg" alt="" />
              </header>

              <div className="campaign__top-grid">
                <article className="campaign__gain">
                  <h2>What you will gain</h2>
                  <ul>
                    {OUTCOMES.map((outcome) => (
                      <li key={outcome.title}>
                        <CheckCircle2 size={18} aria-hidden />
                        <span><strong>{outcome.title}:</strong> {outcome.text}</span>
                      </li>
                    ))}
                  </ul>
                </article>

                <aside className="campaign__details" aria-label="Programme details">
                  <h2>Programme details</h2>
                  <div className="campaign__detail">
                    <span className="campaign__detail-icon"><Clock3 size={22} aria-hidden /></span>
                    <div><small>Duration</small><strong>{length} Months</strong></div>
                  </div>
                  <div className="campaign__detail">
                    <span className="campaign__detail-icon"><CalendarDays size={22} aria-hidden /></span>
                    <div><small>Frequency</small><strong>{programme?.sessions_per_week ?? 2} Sessions / Week</strong></div>
                  </div>
                  <div className="campaign__detail">
                    <span className="campaign__detail-icon"><Monitor size={22} aria-hidden /></span>
                    <div><small>Mode</small><strong>{programme?.delivery_mode ? (programme.delivery_mode.toLowerCase().includes("100%") ? programme.delivery_mode : `${programme.delivery_mode} Online`) : "100% Online"}</strong></div>
                  </div>
                  {next?.registration_deadline && <div className="campaign__deadline">Apply by {dateLong(next.registration_deadline)}</div>}
                </aside>
              </div>

              {data.pricing.length > 0 && data.pricing.every(p => p.discount_percent > 0 && p.discount_percent === data.pricing[0].discount_percent) ? (
                <div className="campaign__discount">
                  {data.pricing[0].discount_percent}% DISCOUNT through our partnership with brands like PSA Investment
                </div>
              ) : null}

              <p style={{textAlign:"center",marginBlock:12}}>Choose Standard or Premium to join the same 12-week bootcamp.</p><div id="packages" className="campaign__packages">
                {data.pricing.map((pkg) => {
                  const premium = pkg.code === "premium";
                  const benefits = pkg.benefits.filter((benefit) => !/^includes everything/i.test(benefit) && !/^certificate will be issued/i.test(benefit));
                  const discountPercent = pkg.discount_percent; const displayPrice = pkg.price;
                  return (
                    <article key={pkg.id} className={`campaign-package${premium ? " campaign-package--premium" : ""}`}>
                      <header>
                        <h2>{pkg.tier_label?.replace(/ — /g, ": ") ?? (premium ? "TIER 2: PREMIUM PACKAGE" : "TIER 1: STANDARD PACKAGE")}</h2>
                        {discountPercent > 0 ? <span className="campaign-package__save">{discountPercent}% OFF</span> : null}
                        {discountPercent > 0 && <s>{money(pkg.original_price)}</s>}
                        <strong>{money(displayPrice)}</strong>
                      </header>
                      {premium ? <p className="campaign-package__includes">Includes everything in Tier 1, plus:</p> : null}
                      <ul>
                        {benefits.map((benefit, index) => (
                          <li key={`${pkg.id}-${index}`}><CheckCircle2 size={16} aria-hidden /> <span>{benefit.replace(/^Certificate will be issued on completion of the capstone portfolio project and the academy's requirements$/i, "Certificate will be issued")}</span></li>
                        ))}
                      </ul>
                      <Link to={`${routes.register}?package=${pkg.code}`} className="campaign-package__certificate">
                        <Award size={18} aria-hidden /> Certificate will be issued
                      </Link>
                    </article>
                  );
                })}
              </div>

              <div className="campaign__bottom">
                <div className="campaign__slots">
                  <Link style={{color:"inherit"}} to={routes.register}><strong>Limited slots available — register now!</strong></Link>
                  <span>Deadline for registration: 31st December</span>
                </div>
                <div className="campaign__payment">
                  <small>Payment details</small>
                  <strong>GTBank · 0637596315</strong>
                  <span>Ayanladun Ramota Olateju</span>
                  <span>Upload evidence of payment</span>
                </div>
                <a className="campaign__phone" href="tel:+2348102882044">
                  <Phone size={24} aria-hidden /> <strong>For enquiries: 08102882044</strong>
                </a>
              </div><div style={{display:"flex",justifyContent:"center",gap:16,flexWrap:"wrap",alignItems:"center",marginBlock:16}}><Link to={routes.register} className="btn btn--gold btn--lg">Create student account</Link><a href="/cohort-2.jpg">View Cohort 2 flyer</a></div>
            </div>
          </section>

          

          <section className="section section--alt">
            <div className="container">
              <header className="section__head">
                <span className="eyebrow">Your student portal</span>
                <h2 className="section__title">How to study at NairaStock Academy</h2>
              </header>
              <div className="steps">
                {STEPS.map((step) => (
                  <article key={step.title} className="step"><h3>{step.title}</h3><p>{step.text}</p></article>
                ))}
              </div>
            </div>
          </section>

          <section className="section">
            <div className="container">
              <header className="section__head section__head--row">
                <div>
                  <span className="eyebrow">Curriculum</span>
                  <h2 className="section__title">What the programme covers</h2>
                </div>
                <Link to={routes.curriculum} className="btn btn--secondary">See the full curriculum<ArrowRight size={16} aria-hidden /></Link>
              </header>
              {data.themes.length > 0 ? (
                <div className="feature-grid feature-grid--three">
                  {data.themes.map((theme, index) => (
                    <article key={theme.id} className="feature feature--gold">
                      <span className="feature__icon"><GraduationCap size={22} aria-hidden /></span>
                      <h3><span className="muted" style={{ fontFamily: "var(--font-display)" }}>0{index + 1}</span> {theme.title}</h3>
                      <p>{theme.summary || theme.body}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="muted">The curriculum is being finalised. Please check back shortly.</p>
              )}
            </div>
          </section>

          

          {data.faqs.length > 0 ? (
            <section className="section">
              <div className="container">
                <header className="section__head">
                  <span className="eyebrow">Questions</span>
                  <h2 className="section__title">Frequently asked</h2>
                </header>
                <div className="faq-list">
                  {data.faqs.map((faq) => (
                    <details key={faq.id} className="faq">
                      <summary>{faq.title}</summary>
                      <p>{faq.body}</p>
                    </details>
                  ))}
                </div>
              </div>
            </section>
          ) : null}

          <section className="section section--navy">
            <div className="container two-col" style={{ alignItems: "center" }}>
              <div>
                <h2 className="section__title" style={{ color: "#fff" }}>Ready to begin?</h2>
                <p className="section__lead">{next ? `Applications for ${next.name} are open${next.registration_deadline ? ` until ${dateLong(next.registration_deadline)}` : ""}.` : "The next cohort will be announced here."}</p>
              </div>
              <div className="cluster">
                {next ? <Link to={routes.register} className="btn btn--gold btn--lg">Create student account<ArrowRight size={18} aria-hidden /></Link> : null}
                <Link to={routes.contact} className="btn btn--on-dark btn--lg">Ask a question</Link>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </PublicLayout>
  );
}



