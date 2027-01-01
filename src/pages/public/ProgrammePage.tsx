import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { loadPublicSite, loadWebsiteContent } from "../../lib/public";
import { routes } from "../../lib/config";
import { asNumber, dateLong, money, plural } from "../../lib/format";
import { Badge } from "../../components/ui";
import { OfferLine, PublicLayout, PublicState } from "./PublicLayout";
import { OUTCOMES } from "./content";

const months = (weeks: number | null) => (weeks ? Math.max(1, Math.round(weeks / 4.33)) : 3);
const STATUS: Record<string, { label: string; tone: "green" | "gold" | "neutral" }> = {
  recruiting: { label: "Open for applications", tone: "green" },
  in_progress: { label: "Under way", tone: "gold" },
  completed: { label: "Finished", tone: "neutral" },
};

export default function ProgrammePage() {
  const site = useData(() => loadPublicSite(), []);
  const extra = useData(() => Promise.all([loadWebsiteContent("programme_detail"), loadWebsiteContent("admission"), loadWebsiteContent("requirement"), loadWebsiteContent("capstone_info")]), []);
  const data = site.data;
  const programme = data?.programme ?? null;
  const [details, admissions, requirements, capstone] = extra.data ?? [[], [], [], []];
  const next = data?.recruiting[0] ?? null;

  return (
    <PublicLayout>
      <PublicState loading={site.initialLoading} error={site.error} onRetry={site.reload} />
      {data ? (
        <>
          {data.promotion ? <OfferLine promotion={data.promotion} /> : null}
          <section className="hero hero--slim">
            <div className="container">
              <span className="eyebrow">The programme</span>
              <h1 style={{ margin: "12px 0 8px" }}>{programme?.title ?? "Stock Market & Investment Bootcamp"}</h1>
              {programme?.tagline ? <p className="hero__lead" style={{ fontFamily: "var(--font-display)", fontSize: "1.35rem", color: "#fff" }}>{programme.tagline}</p> : null}
              <div className="hero__actions">
                {next ? <Link to={routes.register} className="btn btn--gold btn--lg">Apply for {next.name}</Link> : null}
                <Link to={routes.packages} className="btn btn--on-dark btn--lg">Packages & prices</Link>
              </div>
            </div>
          </section>

          <section className="section">
            <div className="container two-col">
              <div className="prose">
                <h2>About the programme</h2>
                <p>{programme?.description}</p>
                <p>
                  It runs for {months(asNumber(programme?.duration_weeks))} months with {programme?.sessions_per_week ?? 2} live sessions each week, {programme?.delivery_mode?.toLowerCase() ?? "online"}. The programme is {programme?.duration_weeks ? `${programme.duration_weeks} weeks` : "twelve weeks"} long.
                </p>
                {details.map((item) => (
                  <section key={item.id}><h3>{item.title}</h3><p>{item.body}</p></section>
                ))}

                <h2>What you will achieve</h2>
                <ul>{OUTCOMES.map((outcome) => <li key={outcome.title}><strong>{outcome.title}.</strong> {outcome.text}</li>)}</ul>

                {data.themes.length > 0 ? (
                  <>
                    <h2>How it is structured</h2>
                    <p>{data.themes.length} learning blocks take you from the basics to a portfolio of your own:</p>
                    <ol>{data.themes.map((theme) => <li key={theme.id}><strong>{theme.title}.</strong> {theme.summary}</li>)}</ol>
                    <p><Link to={routes.curriculum}>See lesson by lesson</Link></p>
                  </>
                ) : null}

                <h2>Assessment and the capstone</h2>
                <p>{programme?.capstone_requirements}</p>
                {capstone.map((item) => <p key={item.id}>{item.body}</p>)}

                <h2>Who it is for</h2>
                <p>{programme?.requirements}</p>
                {requirements.map((item) => <p key={item.id}>{item.body}</p>)}

                <h2>How to join</h2>
                <p>{programme?.admission_info}</p>
                {admissions.map((item) => <p key={item.id}>{item.body}</p>)}
                <p><Link to={routes.packages}>Compare the two packages</Link> or <Link to={routes.contact}>ask a question</Link>.</p>
              </div>

              <aside className="stack">
                {data.cohorts.length === 0 ? (
                  <div className="cohort-card"><h3>Cohorts</h3><p className="muted small">Dates for the next cohort will be announced here.</p></div>
                ) : (
                  data.cohorts.map((cohort) => {
                    const state = STATUS[cohort.status] ?? { label: cohort.status, tone: "neutral" as const };
                    return (
                      <div key={cohort.id} className="cohort-card">
                        <div className="cluster cluster--between"><h3>{cohort.name}</h3><Badge tone={state.tone}>{state.label}</Badge></div>
                        <dl className="apply-card__meta" style={{ margin: 0 }}>
                          <dt>Starts</dt><dd>{cohort.start_date ? dateLong(cohort.start_date) : "To be announced"}</dd>
                          <dt>Ends</dt><dd>{cohort.end_date ? dateLong(cohort.end_date) : "To be announced"}</dd>
                          <dt>Applications close</dt><dd>{cohort.registration_deadline ? dateLong(cohort.registration_deadline) : "To be announced"}</dd>
                          <dt>Places</dt><dd>{cohort.capacity ? (cohort.seats_remaining === null ? "Limited" : `${plural(cohort.seats_remaining, "place")} left`) : "Open"}</dd>
                        </dl>
                        {cohort.status === "recruiting" ? <Link to={routes.register} className="btn btn--primary btn--block">Apply now</Link> : <p className="muted small">Applications for this cohort are closed.</p>}
                      </div>
                    );
                  })
                )}
                <div className="cohort-card">
                  <h3>At a glance</h3>
                  {data.pricing.map((pkg) => (
                    <div key={pkg.id} className="cluster cluster--between">
                      <span>{pkg.name}</span>
                      <span><strong>{money(pkg.price)}</strong>{pkg.discount_percent > 0 && pkg.price < pkg.original_price ? <s className="muted" style={{ marginLeft: 6 }}>{money(pkg.original_price)}</s> : null}</span>
                    </div>
                  ))}
                  <Link to={routes.packages} className="btn btn--secondary btn--block">Package details</Link>
                </div>
              </aside>
            </div>
          </section>
        </>
      ) : null}
    </PublicLayout>
  );
}
