import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, FilePlus2, Save, Trash2 } from "lucide-react";
import { api } from "../../api";

type ContentKind = "curriculum" | "article" | "faq" | "instructor";
type WebsiteItem = {
  id: number;
  kind: ContentKind;
  title: string;
  category: string;
  summary: string;
  body: string;
  sort_order: number;
  is_published: boolean;
};

const kindLabels: Record<ContentKind, string> = {
  curriculum: "Curriculum theme",
  article: "Educational article",
  faq: "FAQ",
  instructor: "Instructor profile",
};

export default function WebsiteContentEditor() {
  const [items, setItems] = useState<WebsiteItem[]>([]);
  const [filter, setFilter] = useState<"all" | ContentKind>("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function reload(): Promise<boolean> {
    try {
      const result = await api("/api/admin/site/content");
      const allItems = Object.entries(result as Record<string, WebsiteItem[]>)
        .flatMap(([key, rows]) => {
          const kind: ContentKind = key === "articles"
            ? "article"
            : key === "faqs"
              ? "faq"
              : key === "instructors"
                ? "instructor"
                : "curriculum";
          return rows.map((row) => ({ ...row, kind }));
        });
      setItems(allItems);
      setError("");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load website content");
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void reload(); }, []);

  async function createContent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    await perform(async () => {
      await api("/api/admin/site/content", {
        method: "POST",
        body: JSON.stringify({
          kind: form.get("kind"),
          title: form.get("title"),
          category: form.get("category"),
          summary: form.get("summary"),
          body: form.get("body"),
          sort_order: Number(form.get("sort_order")),
          is_published: form.get("is_published") === "on",
        }),
      });
      formElement.reset();
      if (!(await reload())) throw new Error("Content was created, but the list could not be refreshed.");
    }, "Content created.");
  }

  async function updateContent(event: FormEvent<HTMLFormElement>, item: WebsiteItem) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await perform(async () => {
      await api(`/api/admin/site/content/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: form.get("title"),
          category: form.get("category"),
          summary: form.get("summary"),
          body: form.get("body"),
          sort_order: Number(form.get("sort_order")),
          is_published: form.get("is_published") === "on",
        }),
      });
      if (!(await reload())) throw new Error("Content was saved, but the list could not be refreshed.");
    }, "Content saved.");
  }

  async function deleteContent(item: WebsiteItem) {
    if (!window.confirm(`Delete “${item.title}” from the website? This cannot be undone.`)) return;
    await perform(async () => {
      await api(`/api/admin/site/content/${item.id}`, { method: "DELETE" });
      if (!(await reload())) throw new Error("Content was deleted, but the list could not be refreshed.");
    }, "Content deleted.");
  }

  async function perform(operation: () => Promise<void>, success: string) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await operation();
      setMessage(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save website content");
    } finally {
      setSaving(false);
    }
  }

  const visibleItems = items.filter((item) => filter === "all" || item.kind === filter);

  return (
    <section className="website-content-editor">
      <header className="website-content-header">
        <div>
          <span className="header-kicker">PUBLIC CONTENT LIBRARY</span>
          <h3>Curriculum, articles, FAQs and instructors</h3>
          <p>New content starts as a draft. Instructor profiles are never invented or published automatically.</p>
        </div>
        <label>Filter content
          <select value={filter} onChange={(event) => setFilter(event.target.value as "all" | ContentKind)}>
            <option value="all">All content</option>
            {Object.entries(kindLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </select>
        </label>
      </header>
      {error && <div className="error-message" role="alert">{error}</div>}
      {message && <div className="success-message" role="status"><CheckCircle2 size={17} />{message}</div>}

      <form className="panel website-content-form" onSubmit={(event) => void createContent(event)}>
        <div className="panel-head"><div><span>CREATE CONTENT</span><h4>Add a website item</h4></div><FilePlus2 size={19} /></div>
        <div className="website-content-fields">
          <label>Content type<select name="kind" required>{Object.entries(kindLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</select></label>
          <label>Title<input name="title" minLength={2} maxLength={255} required /></label>
          <label>Category or role<input name="category" maxLength={100} /></label>
          <label>Short summary<input name="summary" maxLength={2000} /></label>
          <label className="website-content-body">Body or answer<textarea name="body" minLength={2} maxLength={10000} rows={4} required /></label>
          <label>Display order<input name="sort_order" type="number" min="0" max="10000" defaultValue="0" /></label>
          <label className="site-checkbox"><input name="is_published" type="checkbox" />Publish immediately</label>
        </div>
        <button className="button button-small" disabled={saving}><FilePlus2 size={15} />Create item</button>
      </form>

      <div className="website-content-list">
        {loading && <div className="loading-state" role="status">Loading saved content…</div>}
        {!loading && visibleItems.map((item) => (
          <form className="panel website-content-item" key={item.id} onSubmit={(event) => void updateContent(event, item)}>
            <div className="website-content-item-heading">
              <div><span className="status-pill">{kindLabels[item.kind]}</span><h4>{item.title}</h4></div>
              <span className={item.is_published ? "status-pill positive" : "status-pill"}>{item.is_published ? "Published" : "Draft"}</span>
            </div>
            <div className="website-content-fields">
              <label>Title<input name="title" defaultValue={item.title} minLength={2} maxLength={255} required /></label>
              <label>Category or role<input name="category" defaultValue={item.category} maxLength={100} /></label>
              <label>Short summary<input name="summary" defaultValue={item.summary} maxLength={2000} /></label>
              <label className="website-content-body">Body or answer<textarea name="body" defaultValue={item.body} minLength={2} maxLength={10000} rows={4} required /></label>
              <label>Display order<input name="sort_order" type="number" min="0" max="10000" defaultValue={item.sort_order} /></label>
              <label className="site-checkbox"><input name="is_published" type="checkbox" defaultChecked={item.is_published} />Published on public website</label>
            </div>
            <div className="website-content-actions">
              <button className="button button-small" disabled={saving}><Save size={15} />Save item</button>
              <button className="button button-small button-outline" type="button" disabled={saving} onClick={() => void deleteContent(item)}><Trash2 size={15} />Delete</button>
            </div>
          </form>
        ))}
        {!loading && visibleItems.length === 0 && <div className="empty-state panel">No content matches this filter.</div>}
      </div>
    </section>
  );
}
