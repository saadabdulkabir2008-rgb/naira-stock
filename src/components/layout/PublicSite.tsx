// The frame around the public website: header, footer, and the honesty line.
import { useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import BrandLogo from "../BrandLogo";
import { Link, useRouter } from "../../lib/router";
import { ACADEMY_NAME, routes } from "../../lib/config";
import type { AcademyContact } from "../../lib/types";

const NAV = [
  { to: routes.programme, label: "Programme" },
  { to: routes.packages, label: "Packages" },
  { to: routes.curriculum, label: "Curriculum" },
  { to: routes.about, label: "About" },
  { to: routes.contact, label: "Contact" },
];

export function PublicHeader({ signedIn = false, portalTo = routes.login }: { signedIn?: boolean; portalTo?: string }) {
  const { path } = useRouter();
  const [open, setOpen] = useState(false);
  const isActive = (to: string) => (to === routes.home ? path === "/" : path === to || path.startsWith(`${to}/`));
  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <Link to={routes.home} className="brand-link" aria-label={`${ACADEMY_NAME} home`}>
          <BrandLogo />
        </Link>
        <button type="button" className="icon-btn icon-btn--bordered menu-btn" aria-expanded={open} aria-controls="site-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((value) => !value)}>
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
        <div id="site-menu" className={`site-menu${open ? " is-open" : ""}`}>
          <nav className="site-nav" aria-label="Main">
            {NAV.map((item) => (
              <Link key={item.to} to={item.to} className={isActive(item.to) ? "is-active" : ""} onClick={() => setOpen(false)}>{item.label}</Link>
            ))}
          </nav>
          <div className="site-actions">
            <Link to={portalTo} className="btn btn--secondary btn--md" onClick={() => setOpen(false)}>{signedIn ? "My portal" : "Sign in"}</Link>
            {signedIn ? null : <Link to={routes.register} className="btn btn--gold btn--md" onClick={() => setOpen(false)}>Create account</Link>}
          </div>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter({ contact }: { contact: AcademyContact | null }) {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="site-footer__grid">
          <div>
            <Link to={routes.home} className="brand-link" style={{ marginBottom: 16 }}>
              <BrandLogo compact />
            </Link>
            <p className="site-footer__about">{contact?.about_text || `${ACADEMY_NAME} teaches the Stock Market & Investment Bootcamp: a three-month, fully online programme.`}</p>
          </div>
          <div>
            <h4>Programme</h4>
            <Link to={routes.programme}>About the bootcamp</Link>
            <Link to={routes.curriculum}>Curriculum</Link>
            <Link to={routes.packages}>Packages & pricing</Link>
            <Link to={routes.register}>Create student account</Link>
          </div>
          <div>
            <h4>Contact</h4>
            {contact?.enquiry_phone ? <a href={`tel:${contact.enquiry_phone.replace(/\s+/g, "")}`}>{contact.enquiry_phone}</a> : null}
            {contact?.enquiry_email ? <a href={`mailto:${contact.enquiry_email}`}>{contact.enquiry_email}</a> : null}
            <Link to={routes.contact}>Contact form</Link>
            <Link to={routes.verify}>Verify a certificate</Link>
            <Link to={routes.login}>Student sign in</Link>
          </div>
        </div>
        <div className="site-footer__legal">
          <span>© {new Date().getFullYear()} {ACADEMY_NAME}. Education only: nothing here is investment advice, and no outcome is guaranteed.</span>
          <span>Prices are in Nigerian naira (₦) unless stated otherwise.</span>
        </div>
      </div>
    </footer>
  );
}

export function PublicPage({ signedIn, portalTo, contact, children }: { signedIn: boolean; portalTo?: string; contact: AcademyContact | null; children: ReactNode }) {
  return (
    <div className="site">
      <PublicHeader signedIn={signedIn} portalTo={portalTo} />
      <main className="site-main">{children}</main>
      <PublicFooter contact={contact} />
    </div>
  );
}

