// The two packages and how payment works, in full.
import { ShieldCheck } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { loadPublicSite } from "../../lib/public";
import { routes } from "../../lib/config";
import { dateLong, money } from "../../lib/format";
import { Notice } from "../../components/ui";
import { OfferLine, PricingCards, PublicLayout, PublicState } from "./PublicLayout";
import { PAYMENT_STEPS, SAFETY_LINE } from "./content";

export default function PackagesPage() {
  const site = useData(() => loadPublicSite(), []);
  const data = site.data;

  return (
    <PublicLayout>
      <PublicState loading={site.initialLoading} error={site.error} onRetry={site.reload} />
      {data ? (
        <>
          {data.promotion ? <OfferLine promotion={data.promotion} /> : null}
          <section className="hero hero--slim">
            <div className="container">
              <span className="eyebrow">Packages & prices</span>
              <h1>Two ways to join the bootcamp</h1>
              <p className="hero__lead">
                Both packages cover the full programme: live classes twice a week, learning materials, the student community and the path to your certificate. Premium adds one-to-one mentorship, interactive live trading sessions and personalised support.
              </p>
              <Link to={routes.register} className="btn btn--gold btn--lg">Apply now</Link>
            </div>
          </section>

          <section className="section section--tight">
            <div className="container">
              <PricingCards pricing={data.pricing} promotion={data.promotion} />
              {data.promotion ? (
                <p className="muted small center" style={{ marginTop: 16 }}>
                  Offer: {data.promotion.discount_percent}% off the packages shown with a reduced price, until {dateLong(data.promotion.ends_at)}.
                </p>
              ) : null}
            </div>
          </section>

          <section className="section">
            <div className="container">
              <header className="section__head">
                <span className="eyebrow">In detail</span>
                <h2 className="section__title">What each package includes</h2>
                <p className="section__lead">The lists below are the packages exactly as the academy offers them today.</p>
              </header>
              <div className="grid grid--2">
                {data.pricing.map((pkg) => (
                  <article key={pkg.id} className={`card${pkg.code === "premium" ? " card--accent" : ""}`}>
                    <div className="card__body">
                      <span className="eyebrow">{pkg.tier_label ?? `Tier ${pkg.order_index}`}</span>
                      <h3 style={{ fontSize: "var(--text-2xl)", margin: "12px 0 4px" }}>{pkg.name}</h3>
                      <p className="muted" style={{ marginBottom: 8 }}>
                        <strong style={{ color: "var(--navy)", fontSize: "var(--text-lg)" }}>{money(pkg.price)}</strong>
                        {pkg.discount_percent > 0 && pkg.price < pkg.original_price ? <s className="muted" style={{ marginLeft: 8 }}>{money(pkg.original_price)}</s> : null}
                        <span className="muted small"> for the whole programme</span>
                      </p>
                      <ul className="check-list">
                        {pkg.benefits.map((benefit, index) => (
                          index === 0 && pkg.includes_code && /:$/.test(benefit)
                            ? <li key={index} className="is-heading">{benefit}</li>
                            : <li key={index}><ShieldCheck size={16} aria-hidden /> <span>{benefit}</span></li>
                        ))}
                      </ul>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <section className="section section--alt">
            <div className="container">
              <header className="section__head">
                <span className="eyebrow">Paying by bank transfer</span>
                <h2 className="section__title">How payment works</h2>
                <p className="section__lead">We confirm every payment against the academy's own bank statement. A place is secured only when that is done.</p>
              </header>
              <div className="steps">
                {PAYMENT_STEPS.map((step) => (
                  <article key={step.title} className="step"><h3>{step.title}</h3><p>{step.text}</p></article>
                ))}
              </div>
              <div style={{ maxWidth: 860, marginTop: "var(--space-6)" }}>
                <Notice tone="info" title="Keep yourself safe">{SAFETY_LINE}</Notice>
              </div>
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

          <section className="section section--navy section--tight">
            <div className="container two-col" style={{ alignItems: "center" }}>
              <div>
                <h2 className="section__title" style={{ color: "#fff" }}>Ready to apply?</h2>
                <p className="section__lead">Choose your package in the application form. You can pay once your application is in.</p>
              </div>
              <div className="cluster">
                <Link to={routes.register} className="btn btn--gold btn--lg">Apply now</Link>
                <Link to={routes.contact} className="btn btn--on-dark btn--lg">Ask a question</Link>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </PublicLayout>
  );
}
