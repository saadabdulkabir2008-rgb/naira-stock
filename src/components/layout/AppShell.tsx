import {admin as instructions} from "../adminGuide";
// The frame around every signed-in area: a menu built from the person's role, a top
// bar with notifications, and the page content.
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, LogOut, Menu, X } from "lucide-react";
import BrandLogo from "../BrandLogo";
import { Link, navigate, useRouter } from "../../lib/router";
import { homeFor, useSession } from "../../lib/session";
import { supabase } from "../../lib/supabase";
import { ACADEMY_NAME, routes } from "../../lib/config";
import { PORTAL_NAV, AREA_TITLES, ROLE_LABEL, STUDENT_NAV, type NavItem } from "../../lib/navigation";
import { relative } from "../../lib/format";
import type { Notification } from "../../lib/types";
import { Avatar, PageHeader } from "../ui";

type Area = keyof typeof AREA_TITLES;



/** The bell: unread notifications, refreshed every half minute while signed in. */
export function NotificationsBell() {
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const unread = items.filter((item) => !item.is_read).length;

  const load = async () => {
    const { data } = await supabase.from("notifications").select("id,title,body,kind,link,is_read,created_at").order("created_at", { ascending: false }).limit(25);
    if (data) setItems(data as Notification[]);
  };
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onAway = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onAway);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onAway);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openItem = async (item: Notification) => {
    await supabase.from("notifications").update({ is_read: true }).eq("id", item.id);
    setOpen(false);
    load();
    if (item.link) navigate(item.link);
  };
  const markAll = async () => {
    await supabase.from("notifications").update({ is_read: true }).eq("is_read", false);
    load();
  };

  return (
    <div className="bell" ref={wrap} style={{ position: "relative" }}>
      <button type="button" className="icon-btn" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Bell size={19} />
        {unread > 0 ? <span className="bell__dot" aria-hidden /> : null}
      </button>
      {open ? (
        <div className="popover">
          <div className="popover__head">
            <span>Notifications</span>
            {unread > 0 ? <button type="button" className="btn btn--ghost btn--sm" onClick={markAll}>Mark all read</button> : null}
          </div>
          <div className="popover__list">
            {items.length === 0 ? <p className="muted small" style={{ padding: 16 }}>No notifications yet.</p> : null}
            {items.map((item) => (
              <button key={item.id} type="button" className="list-row" style={{ width: "100%", textAlign: "left", background: item.is_read ? "#fff" : "var(--color-blue-100)", border: 0, borderBottom: "1px solid var(--border)", padding: "12px 16px" }} onClick={() => openItem(item)}>
                <div className="list-row__main">
                  <div className="list-row__title" style={{ whiteSpace: "normal" }}>{item.title}</div>
                  <div className="list-row__meta">{item.body}</div>
                  <div className="list-row__meta">{relative(item.created_at)}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface AppShellProps {
  area: Area;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
  children: ReactNode;
}

export function AppShell({ area, title, description, actions, back, children }: AppShellProps) {
  const session = useSession();
  const { path, query } = useRouter();
  const [open, setOpen] = useState(false);
  const role = session.role;
  useEffect(()=>{setQuery("");setOpen(false)},[path]);

  const [menuQuery, setQuery] = useState("");
  const help=area!=="student" && instructions.find(([url])=>url===path && (url!=="/admin/settings" || session.isCeo));
  const items = (area==="student"?STUDENT_NAV:PORTAL_NAV).filter((item) => !item.roles || (role !== null && item.roles.includes(role)));
  const groups: Array<[string, NavItem[]]> = [];
  for (const item of items) {
    if (!(item.group+" "+item.label).toLowerCase().includes(menuQuery.trim().toLowerCase())) continue;
    const last = groups[groups.length - 1];
    if (last && last[0] === item.group) last[1].push(item);
    else groups.push([item.group, [item]]);
  }
  const here = `${path}${query.toString() ? `?${query.toString()}` : ""}`;
  const isActive = (to: string) => {
    if(to===routes.classes&&query.get("kind")==="trading")return false;
    const [pathname] = to.split("?");
    return to.includes("?") ? here === to : [routes.app, routes.admin, routes.finance, routes.instructor].includes(pathname as any) ? path === pathname : path === pathname || path.startsWith(`${pathname}/`);
  };

  useEffect(() => {
    setOpen(false);
  }, [path]);


  useEffect(()=>{
    if(!open)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false)};
    window.addEventListener("keydown",onKey);
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    return ()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",onKey)};
  },[open]);
  const fullName = session.profile?.full_name ?? "";

  return (
    <div className={`shell${open ? " shell--open" : ""}`}>
      {open&&<button type="button" className="menu-shade" aria-label="Dismiss menu" onClick={()=>setOpen(false)}/>}<aside className="shell__side" aria-label="Menu"><button className="menu-dismiss" aria-label="Close navigation" onClick={()=>setOpen(false)}><X size={18}/></button>
        <Link to={homeFor(role)} className="side__brand">
          <BrandLogo compact />
          <span className="brand-text">
            <strong>{ACADEMY_NAME}</strong>
            <span>{AREA_TITLES[area]}</span>
          </span>
        </Link>
        <input type="search" className="portal-search" aria-label="Search portal menu" placeholder="Search menu…" value={menuQuery}
          onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Escape" && menuQuery){e.stopPropagation();setQuery("")}}}/>
        <nav className="side__nav">
          {!groups.length && <p className="menu-empty">No matching pages. Try another word.</p>}
          {groups.map(([group, groupItems]) => (
            <Fragment key={group}>
              <div className="side__group">{group}</div>
              {groupItems.map((item) => (
                <Link key={item.to} to={item.to} className={`side__link${isActive(item.to) ? " is-active" : ""}`} aria-current={isActive(item.to) ? "page" : undefined} onClick={() => {setOpen(false);setQuery("")}}>
                  <item.icon size={17} aria-hidden />
                  <span>{item.label}</span>
                </Link>
              ))}
            </Fragment>
          ))}
          
        </nav>
        <div className="side__user">
          <Avatar name={fullName} url={session.profile?.avatar_url} />
          <div className="grow" style={{ minWidth: 0 }}>
            <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fullName}</strong>
            <span>{role ? ROLE_LABEL[role] : ""}</span>
          </div>
          <button type="button" className="icon-btn" style={{ color: "rgba(255,255,255,.75)" }} aria-label="Sign out" title="Sign out" onClick={() => session.signOut()}>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="shell__main">
        <header className="shell__top">
          <button type="button" className="icon-btn menu-btn" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu size={20} /></button>
          {open ? <button type="button" className="icon-btn" aria-label="Close menu" onClick={() => setOpen(false)} style={{ display: "none" }}><X size={20} /></button> : null}
          {area==="student" ? <span className="shell__title">{AREA_TITLES[area]}</span> : <Link className="dashboard-home" to="/admin">Dashboard</Link>}
          <div className="shell__actions">
            <Link to={area==="student"?"/app/guide":"/admin/guide"} className="guide-button">Guide</Link><NotificationsBell />
            <Link to={routes.home} className="btn btn--ghost btn--sm">Website</Link>
          </div>
        </header>
        <main className="shell__content" id="main">
          <PageHeader title={title} description={description} actions={actions} back={back} />
          {help && <details key={path} className="task-help">
            <summary>How to {help[1].toLowerCase()}</summary>
            <ol>{help[2].split(/(?<=\.)\s+/).map(step=><li key={step}>{step}</li>)}</ol>
            <Link to="/admin/guide">See all instructions</Link>
          </details>}
          {children}
        </main>
      </div>
    </div>
  );
}
