import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Save, Settings2 } from "lucide-react";
import { api } from "../../api";
import WebsiteContentEditor from "./WebsiteContentEditor";

type PackagePlan = {
  code: string;
  name: string;
  base_price: number;
  price: number;
  features: string[];
};

type AcademySite = {
  programme: {
    title: string;
    tagline: string;
    sessions_per_week: number;
    delivery: string;
  };
  packages: PackagePlan[];
  promotion: {
    is_enabled: boolean;
    is_active: boolean;
    discount_percent: number;
    partner_name: string;
    starts_at: string | null;
    ends_at: string | null;
  };
  internship_eligibility: string;
  certificate_requirement: string;
};

function toLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function toUtcIso(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value) throw new Error("Enter both promotion dates.");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid promotion date.");
  return date.toISOString();
}

export default function SiteManagement() {
  const [site, setSite] = useState<AcademySite | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function reload() {
    try {
      const result = await api("/api/admin/site");
      setSite(result as AcademySite);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load website settings");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void reload(); }, []);

  async function updatePackage(event: FormEvent<HTMLFormElement>, code: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const basePrice = Number(form.get("base_price"));
    const features = String(form.get("features") || "").split("\n").map((value) => value.trim()).filter(Boolean);
    if (!Number.isSafeInteger(basePrice) || basePrice <= 0 || !features.length) {
      setError("Enter a valid package price and at least one benefit.");
      return;
    }
    await save("/api/admin/site/packages/" + encodeURIComponent(code), {
      method: "PATCH",
      body: JSON.stringify({ base_price: basePrice, features }),
    }, "Package details saved and published to the public website.");
  }

  async function updatePromotion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await api("/api/admin/site/promotion", {
        method: "PATCH",
        body: JSON.stringify({
          discount_percent: Number(form.get("discount_percent")),
          partner_name: form.get("partner_name"),
          starts_at: toUtcIso(form.get("starts_at")),
          ends_at: toUtcIso(form.get("ends_at")),
          is_enabled: form.get("is_enabled") === "on",
        }),
      });
      setSite(result as AcademySite);
      setMessage("Promotion settings saved. Public prices update automatically within the configured dates.");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save promotion settings");
      setMessage("");
    } finally {
      setSaving(false);
    }
  }

  async function updateSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await save("/api/admin/site/settings", {
      method: "PATCH",
      body: JSON.stringify({
        tagline: form.get("tagline"),
        sessions_per_week: Number(form.get("sessions_per_week")),
        delivery_mode: form.get("delivery_mode"),
        internship_eligibility: form.get("internship_eligibility"),
        certificate_requirement: form.get("certificate_requirement"),
      }),
    }, "Programme details saved and published to the public website.");
  }

  async function save(path: string, options: RequestInit, success: string) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await api(path, options);
      setSite(result as AcademySite);
      setMessage(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save website settings");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="loading-state" role="status">Loading website content settings…</div>;
  if (!site) return <div className="error-message" role="alert">{error || "Website settings are unavailable."}</div>;

  return (
    <section className="site-management">
      <header className="site-management-heading">
        <span className="header-kicker">PUBLIC WEBSITE CONTROL</span>
        <h2>Packages and programme content</h2>
        <p>Changes are stored in the academy database and reflected on the public website. No real payments are enabled.</p>
      </header>
      {error && <div className="error-message" role="alert">{error}</div>}
      {message && <div className="success-message" role="status"><CheckCircle2 size={17} />{message}</div>}

      <div className="site-management-grid">
        <article className="panel site-editor-panel">
          <div className="panel-head"><div><span>PRICE AND BENEFITS</span><h3>Package options</h3></div><Settings2 size={19} /></div>
          <p className="panel-copy">Base prices are used outside an active promotion. Benefits are shown on the public programme page.</p>
          <div className="site-package-editors">
            {site.packages.map((plan) => (
              <form className="site-package-editor" key={plan.code} onSubmit={(event) => void updatePackage(event, plan.code)}>
                <h4>{plan.name}</h4>
                <label>Base price (NGN)<input name="base_price" type="number" min="1" step="1" defaultValue={plan.base_price} required /></label>
                <label>Benefits, one per line<textarea name="features" rows={6} maxLength={5000} defaultValue={plan.features.join("\n")} required /></label>
                <button className="button button-small" disabled={saving}><Save size={15} />Save {plan.name}</button>
              </form>
            ))}
            {site.packages.length === 0 && <p className="empty-state">No active packages are configured.</p>}
          </div>
        </article>

        <article className="panel site-editor-panel">
          <div className="panel-head"><div><span>OFFER WINDOW</span><h3>Promotion settings</h3></div><span className={site.promotion.is_active ? "status-pill positive" : "status-pill"}>{site.promotion.is_active ? "Live" : "Not live"}</span></div>
          <p className="panel-copy">Set the offer discount and dates. The public website automatically returns to base prices when the offer is disabled or expires.</p>
          <form className="site-settings-form" onSubmit={(event) => void updatePromotion(event)}>
            <label>Discount (%)<input name="discount_percent" type="number" min="0" max="90" step="1" defaultValue={site.promotion.discount_percent} required /></label>
            <label>Partner name<input name="partner_name" maxLength={255} defaultValue={site.promotion.partner_name} required /></label>
            <label>Starts (your local time)<input name="starts_at" type="datetime-local" defaultValue={toLocalInput(site.promotion.starts_at)} required /></label>
            <label>Ends (your local time)<input name="ends_at" type="datetime-local" defaultValue={toLocalInput(site.promotion.ends_at)} required /></label>
            <label className="site-checkbox"><input name="is_enabled" type="checkbox" defaultChecked={site.promotion.is_enabled} />Enable this promotion</label>
            <button className="button" disabled={saving}><Save size={16} />Save promotion</button>
          </form>
        </article>

        <article className="panel site-editor-panel site-programme-editor">
          <div className="panel-head"><div><span>PROGRAMME DETAILS</span><h3>{site.programme.title}</h3></div></div>
          <form className="site-settings-form" onSubmit={(event) => void updateSettings(event)}>
            <label>Programme tagline<input name="tagline" minLength={10} maxLength={255} defaultValue={site.programme.tagline} required /></label>
            <div className="site-settings-row">
              <label>Sessions each week<input name="sessions_per_week" type="number" min="1" max="14" defaultValue={site.programme.sessions_per_week} required /></label>
              <label>Delivery mode<input name="delivery_mode" maxLength={100} defaultValue={site.programme.delivery} required /></label>
            </div>
            <label>Internship eligibility<textarea name="internship_eligibility" rows={3} defaultValue={site.internship_eligibility} required /></label>
            <label>Certificate requirement<textarea name="certificate_requirement" rows={3} defaultValue={site.certificate_requirement} required /></label>
            <button className="button" disabled={saving}><Save size={16} />Save programme content</button>
          </form>
        </article>
      </div>
      <WebsiteContentEditor />
    </section>
  );
}
