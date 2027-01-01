import type { ReactNode } from "react";
import { Check, ArrowRight } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { loadContact } from "../../lib/public";
import { homeFor, useSession } from "../../lib/session";
import { money } from "../../lib/format";
import { routes } from "../../lib/config";
import type { PackagePricing, Promotion } from "../../lib/types";
import { Loading, Notice, Badge } from "../../components/ui";
import { PublicPage } from "../../components/layout/PublicSite";

/** Every public page shares the same frame; the footer copy comes from what is published. */
export function PublicLayout({ children }: { children: ReactNode }) {
  const session = useSession();
  const contact = useData(() => loadContact(), []);
  // "My portal" leads each person to their own area: students to the portal, staff to theirs.
  const signedIn = session.status === "authenticated" && session.profile !== null;
  const portalTo = signedIn ? homeFor(session.role) : routes.login;
  return (
    <PublicPage signedIn={signedIn} portalTo={portalTo} contact={contact.data}>
      {contact.error ? <div className="container"><Notice tone="warning" title="Some page content could not be loaded.">{contact.error}</Notice></div> : null}
      {children}
    </PublicPage>
  );
}

/** Shown while a public page's content is loading, or if it could not be fetched. */
export function PublicState({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  if (loading) return <Loading className="loading--page" label="Loading…" />;
  if (error) {
    return (
      <div className="container section--tight">
        <Notice tone="danger" title="This page's content could not be loaded.">
          {error} <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>Try again</button>
        </Notice>
      </div>
    );
  }
  return null;
}

/** The two packages, at today's prices, as the CEO has set them. */
export function PricingCards({ pricing, promotion, cta }: { pricing: PackagePricing[]; promotion: Promotion | null; cta?: (code: string) => ReactNode }) {
  return (
    <div className="price-grid">
      {pricing.map((pkg) => {
        const discounted = pkg.discount_percent > 0 && pkg.price < pkg.original_price;
        return (
          <article key={pkg.id} className={`price-card${pkg.code === "premium" ? " price-card--featured" : ""}`} aria-label={`${pkg.name} package`}>
            <div className="cluster cluster--between">
              <span className="price-card__tier">{pkg.tier_label ?? pkg.name}</span>
              {pkg.code === "premium" ? <Badge tone="gold">Most guided</Badge> : null}
            </div>
            <h3 className="price-card__name">{pkg.name}</h3>
            <div className="price-card__price">
              <strong>{money(pkg.price)}</strong>
              {discounted ? <s>{money(pkg.original_price)}</s> : null}
              {discounted ? <Badge tone="green" className="price-card__save">{pkg.discount_percent}% off</Badge> : null}
            </div>
            <ul className="price-card__list">
              {pkg.benefits.map((benefit, index) => (
                <li key={index} className={index === 0 && pkg.includes_code && /:$/i.test(benefit) ? "is-heading" : undefined}>
                  {index === 0 && pkg.includes_code && /:$/i.test(benefit) ? benefit : <><Check size={16} aria-hidden /> <span>{benefit}</span></>}
                </li>
              ))}
            </ul>
            {cta ? cta(pkg.code) : <Link to={`${routes.register}?package=${pkg.code}`} className="btn btn--primary btn--lg btn--block">Choose {pkg.name}<ArrowRight size={18} aria-hidden /></Link>}
            <p className="price-card__note">
              One payment for the whole programme, by bank transfer.{pkg.code === "premium" ? " Premium includes everything in Standard." : ""}
            </p>
          </article>
        );
      })}
      {pricing.length === 0 ? <p className="muted">Packages and prices are being updated. Please check back shortly.</p> : null}
    </div>
  );
}

/** The running offer, as a single line. The partner name appears only once the CEO confirms it. */
export function OfferLine({ promotion }: { promotion: Promotion | null }) {
  if (!promotion) return null;
  return (
    <div className="promo-banner" role="status">
      <div className="container">
        <strong>{promotion.discount_percent}% off</strong>
        <span>{promotion.name}{promotion.description ? ` — ${promotion.description}` : ""}</span>
        {promotion.partner_name ? <span> · In partnership with {promotion.partner_name}</span> : null}
      </div>
    </div>
  );
}
