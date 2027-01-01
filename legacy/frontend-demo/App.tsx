import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  BookOpen,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronRight,
  CircleUserRound,
  Clapperboard,
  GraduationCap,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Eye,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Settings2,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from "lucide-react";
import { API_BASE_URL, api } from "./api";
import PublicAcademyWebsite from "./pages/PublicWebsite";
import SiteManagement from "./features/website/SiteManagement";
import BrandLogo from "./components/BrandLogo";

type User = { id: number; name: string; email: string; role: string };

const demoAccounts = [
  ["CEO", "ceo@demo.nairastock.com"],
  ["Administrator", "admin@demo.nairastock.com"],
  ["Finance Officer", "finance@demo.nairastock.com"],
  ["Instructor", "instructor@demo.nairastock.com"],
  ["Student", "student@demo.nairastock.com"],
];

function DemoBanner() {
  return (
    <div className="demo-banner">
      <ShieldCheck size={16} />
      Demonstration environment — fictional data only. Real payments and trades are disabled.
    </div>
  );
}

function LoginModal({ close, onLogin }: { close: () => void; onLogin: (user: User) => void }) {
  const [email, setEmail] = useState("student@demo.nairastock.com");
  const [password, setPassword] = useState("Demo1234!");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true); setError("");
    try {
      const result = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      localStorage.setItem("naira_token", result.token);
      onLogin(result.user);
    } catch (e) { setError(e instanceof Error ? e.message : "Login failed"); }
    finally { setLoading(false); }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="login-modal">
        <button className="modal-close" onClick={close} aria-label="Close"><X /></button>
        <div className="login-brand"><BrandLogo /><small>DEMO PORTAL</small></div>
        <h2>Welcome back</h2><p>Choose a role or use the prefilled student account.</p>
        {error && <div className="error-message">{error}</div>}
        <form onSubmit={login}>
          <label>Email address<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required /></label>
          <label>Password<input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required /></label>
          <button className="button" disabled={loading}>{loading ? "Signing in..." : "Sign in to demo"}</button>
        </form>
        <div className="demo-account-list"><span>Quick role access</span>
          {demoAccounts.map(([role, account]) => <button key={role} onClick={() => setEmail(account)}><CircleUserRound size={16} />{role}</button>)}
        </div>
      </div>
    </div>
  );
}

function Metric({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: string | number; accent?: boolean }) {
  return <article className={accent ? "metric accent" : "metric"}><div className="metric-icon">{icon}</div><div><span>{label}</span><strong>{value}</strong></div></article>;
}

function Dashboard({ user, logout }: { user: User; logout: () => void }) {
  const [page, setPage] = useState("Overview");
  const [collapsed, setCollapsed] = useState(false);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestSequence = useRef(0);
  const executive = user.role === "CEO" || user.role === "Super Admin";
  const admin = executive || user.role === "Administrator";
  const finance = executive || user.role === "Finance Officer";
  const student = user.role === "Student";
  const canManageVideos = executive || user.role === "Administrator";

  const items = [
    ["Overview", LayoutDashboard, true],
    ["My Learning", BookOpen, student],
    ["Simulation", TrendingUp, student],
    ["Students", Users, admin],
    ["Payments", Landmark, finance],
    ["Video & Lesson Management", Clapperboard, canManageVideos],
    ["Website & Packages", Settings2, admin],
      ["Recorded Class Upload", Upload, user.role === "Instructor"],
    ["Support", MessageSquareText, true],
  ].filter(([, , visible]) => visible) as [string, React.ComponentType<{ size?: number }>, boolean][];

  useEffect(() => {
    const path = executive ? "/api/ceo/overview" : student ? "/api/student/dashboard" : "/api/auth/me";
    const requestId = ++requestSequence.current;
    let current = true;
    setLoading(true);
    setData(null);
    setError("");
    api(path)
      .then((result) => { if (current && requestSequence.current === requestId) setData(result); })
      .catch((e) => { if (current && requestSequence.current === requestId) setError(e instanceof Error ? e.message : "Unable to load workspace"); })
      .finally(() => { if (current && requestSequence.current === requestId) setLoading(false); });
    return () => { current = false; };
  }, [executive, student]);

  async function loadData(nextPage: string) {
    const requestId = ++requestSequence.current;
    setPage(nextPage); setData(null); setLoading(true); setError("");
    try {
      let nextData: any = null;
      if (nextPage === "Students") nextData = await api("/api/admin/students");
      else if (nextPage === "Payments") nextData = await api("/api/finance/payments");
      else if (nextPage === "Support") nextData = await api("/api/support/tickets");
      else if (nextPage === "Simulation") nextData = await api("/api/student/portfolio");
      else if (nextPage === "My Learning") nextData = await api("/api/student/videos");
      else if (nextPage !== "Video & Lesson Management" && nextPage !== "Website & Packages" && nextPage !== "Recorded Class Upload") {
        nextData = executive ? await api("/api/ceo/overview") : student ? await api("/api/student/dashboard") : user;
      }
      if (requestSequence.current === requestId) setData(nextData);
    } catch (e) {
      if (requestSequence.current === requestId) setError(e instanceof Error ? e.message : "Unable to load");
    } finally {
      if (requestSequence.current === requestId) setLoading(false);
    }
  }

  async function resetDemo() {
    if (!window.confirm("Reset all demonstration data to the seed state?")) return;
    try { await api("/api/demo/reset", { method: "POST" }); await loadData("Overview"); }
    catch (e) { setError(e instanceof Error ? e.message : "Reset failed"); }
  }

  return (
    <div className="dashboard-shell">
      <aside className={collapsed ? "sidebar collapsed" : "sidebar"}>
        <div className="sidebar-brand"><BrandLogo compact={collapsed} /></div>
        <nav>{items.map(([label, Icon]) => <button key={label} className={page === label ? "active" : ""} onClick={() => loadData(label)} title={label} aria-label={label}><Icon size={19} /><span>{label}</span></button>)}</nav>
        <button className="collapse-button" onClick={() => setCollapsed(!collapsed)}><Menu size={18} /><span>Collapse</span></button>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-header"><div><span className="header-kicker">DEMONSTRATION WORKSPACE</span><h1>{page}</h1></div>
          <div className="header-actions">{executive && <button className="button button-small button-outline" onClick={resetDemo}>Reset demo</button>}<div className="avatar">{user.name.split(" ").map((n) => n[0]).join("")}</div><div className="user-meta"><strong>{user.name}</strong><span>{user.role}</span></div><button className="icon-button" onClick={logout} title="Log out"><LogOut size={18} /></button></div>
        </header>
        <main className="dashboard-content">
          {loading && <div className="loading-state" role="status" aria-live="polite">Loading {page.toLowerCase()}…</div>}
          {!loading && error && <div className="error-message" role="alert">{error}</div>}
          {!loading && !error && page === "My Learning" && <LearningView data={data} />}
          {!loading && !error && page === "Overview" && executive && data && <ExecutiveOverview data={data} />}
          {!loading && !error && page === "Overview" && student && data && <StudentOverview data={data} />}
          {!loading && !error && page === "Overview" && !executive && !student && <RoleOverview role={user.role} />}
          {!loading && !error && page === "Students" && Array.isArray(data) && <StudentTable rows={data} />}
          {!loading && !error && page === "Payments" && Array.isArray(data) && <PaymentTable rows={data} />}
          {!loading && !error && page === "Support" && Array.isArray(data) && <TicketList rows={data} />}
          {!loading && !error && page === "Simulation" && data && <Simulation data={data} />}
          {!loading && !error && page === "Video & Lesson Management" && canManageVideos && <VideoManagement />}
          {!loading && !error && page === "Website & Packages" && admin && <SiteManagement />}
          {!loading && !error && page === "Recorded Class Upload" && user.role === "Instructor" && <InstructorRecordingUpload />}
        </main>
      </section>
    </div>
  );
}

function ExecutiveOverview({ data }: { data: any }) {
  return <>
    <div className="metric-grid"><Metric icon={<Users />} label="Applications" value={data.applications} accent /><Metric icon={<GraduationCap />} label="Active students" value={data.active_students} /><Metric icon={<Landmark />} label="Demo verified revenue" value={`₦${Number(data.demo_verified_revenue).toLocaleString()}`} /><Metric icon={<MessageSquareText />} label="Open support" value={data.open_support_tickets} /></div>
    <div className="dashboard-grid"><article className="panel wide-panel"><div className="panel-head"><div><span>SAVED DEMONSTRATION RECORDS</span><h3>Academy snapshot</h3></div><span className="status-pill">Current totals</span></div><p className="panel-copy">These figures are current database totals. Historical trends are not available in this demonstration.</p><div className="progress-list"><div><span>Active students</span><b>{data.active_students}</b></div><div><span>Applications</span><b>{data.applications}</b></div><div><span>Open support tickets</span><b>{data.open_support_tickets}</b></div></div></article><article className="panel"><div className="panel-head"><div><span>OPERATIONS</span><h3>Academy setup</h3></div></div><div className="progress-list"><div><span>Programmes</span><b>{data.programmes}</b></div><div><span>Cohorts</span><b>{data.cohorts}</b></div></div></article></div>
  </>;
}

function StudentOverview({ data }: { data: any }) {
  return <>
    <div className="welcome-row"><div><span>STUDENT WORKSPACE</span><h2>Keep building momentum.</h2></div><span className="cohort-chip">{data.cohort || "No cohort"}</span></div>
    <div className="metric-grid"><Metric icon={<TrendingUp />} label="Overall progress" value={`${data.progress}%`} accent /><Metric icon={<BookOpen />} label="Upcoming lessons" value={data.lessons?.length || 0} /><Metric icon={<BriefcaseBusiness />} label="Virtual cash" value={`₦${Number(data.cash_balance).toLocaleString()}`} /></div>
    <div className="dashboard-grid"><article className="panel wide-panel"><div className="panel-head"><div><span>NEXT LESSONS</span><h3>Continue learning</h3></div></div><div className="list-rows">{data.lessons?.map((lesson:any)=><div className="list-row" key={lesson.id}><div className="row-icon"><BookOpen size={18}/></div><div><strong>{lesson.title}</strong><span>{lesson.scheduled_at}</span></div><ChevronRight size={18}/></div>)}</div></article><article className="panel"><div className="panel-head"><div><span>NOTIFICATIONS</span><h3>Latest updates</h3></div></div><div className="compact-list">{data.notifications?.map((n:any)=><div key={n.id}><span className="notification-dot"/><p><strong>{n.title}</strong><small>{n.message}</small></p></div>)}</div></article></div>
  </>;
}

function RoleOverview({ role }: { role: string }) {
  return <><div className="welcome-row"><div><span>{role.toUpperCase()} WORKSPACE</span><h2>Operational tools</h2></div></div><div className="metric-grid"><Metric icon={<Users />} label="Team scope" value={role} accent /><Metric icon={<ShieldCheck />} label="Access" value="Role protected" /><Metric icon={<CheckCircle2 />} label="Demo status" value="Active" /></div><article className="panel"><div className="panel-head"><div><span>ROLE GUIDANCE</span><h3>{role} responsibilities</h3></div></div><p className="panel-copy">Use the navigation to review records allowed for this demonstration role. All data is fictional and backend permissions remain enforced.</p></article></>;
}

function StudentTable({ rows }: { rows: any[] }) {
  return <article className="panel"><div className="panel-head"><div><span>STUDENT DIRECTORY</span><h3>Demo students</h3></div></div><div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Status</th></tr></thead><tbody>{rows.map((row)=><tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.email}</td><td><span className={row.active ? "status-pill positive" : "status-pill"}>{row.active ? "Active" : "Suspended"}</span></td></tr>)}</tbody></table></div></article>;
}

function PaymentTable({ rows }: { rows: any[] }) {
  return <article className="panel"><div className="panel-head"><div><span>FINANCE CONTROL</span><h3>Demonstration payments</h3></div><span className="status-pill">No real gateway</span></div><div className="table-wrap"><table><thead><tr><th>Reference</th><th>Package</th><th>Amount</th><th>Status</th></tr></thead><tbody>{rows.map((row)=><tr key={row.id}><td><strong>{row.reference}</strong></td><td>{row.package}</td><td>₦{Number(row.amount).toLocaleString()}</td><td><span className={row.status === "Verified" ? "status-pill positive" : "status-pill"}>{row.status}</span></td></tr>)}</tbody></table></div></article>;
}

function TicketList({ rows }: { rows: any[] }) {
  return <div className="ticket-grid"><article className="panel"><div className="panel-head"><div><span>SUPPORT CENTRE</span><h3>Tickets</h3></div></div><div className="list-rows">{rows.map((row)=><div className="list-row" key={row.id}><div className="row-icon"><MessageSquareText size={18}/></div><div><strong>{row.subject}</strong><span>{row.message}</span></div><span className="status-pill">{row.status}</span></div>)}</div></article></div>;
}

function LearningView({ data }: { data: any }) {
  if (!Array.isArray(data)) {
    return <div className="error-message" role="alert">The lesson library returned an unexpected response. Please try again.</div>;
  }
  return <VideoLearning videos={data as VideoRow[]} />;
}

type VideoRow = {
  id: number; title: string; description: string; lesson_id: number; lesson_title: string;
  module_id: number | null; module_title: string; course_id: number | null; course_title: string;
  programme_id: number | null; programme_title: string; category_id: number; category: string;
  cohort_id: number | null; package_access: string; status: string; processing_status: string;
  file_size: number; original_filename: string; has_thumbnail: boolean; has_captions: boolean;
  sort_order: number; publish_at: string | null; published_at: string | null; views: number;
  unique_viewers: number; completions: number; students_started: number; completion_rate: number;
  completed?: boolean; position_seconds?: number; bookmarked?: boolean; notes?: string;
  thumbnail_url?: string | null;
};

type LessonGroup = { id: number; title: string; videos: VideoRow[] };
type ModuleGroup = { id: number; title: string; lessons: LessonGroup[] };
type CourseGroup = { id: number; title: string; modules: ModuleGroup[] };
type ProgrammeGroup = { id: number; title: string; courses: CourseGroup[] };

function groupStudentVideos(videos: VideoRow[]): ProgrammeGroup[] {
  const programmes = new Map<number, {
    id: number;
    title: string;
    courses: Map<number, {
      id: number;
      title: string;
      modules: Map<number, {
        id: number;
        title: string;
        lessons: Map<number, LessonGroup>;
      }>;
    }>;
  }>();

  for (const video of videos) {
    const programmeId = video.programme_id ?? 0;
    const courseId = video.course_id ?? 0;
    const moduleId = video.module_id ?? 0;
    let programme = programmes.get(programmeId);
    if (!programme) {
      programme = { id: programmeId, title: video.programme_title || "Unassigned programme", courses: new Map() };
      programmes.set(programme.id, programme);
    }
    let course = programme.courses.get(courseId);
    if (!course) {
      course = { id: courseId, title: video.course_title || "Unassigned course", modules: new Map() };
      programme.courses.set(course.id, course);
    }
    let module = course.modules.get(moduleId);
    if (!module) {
      module = { id: moduleId, title: video.module_title || "Unassigned module", lessons: new Map() };
      course.modules.set(module.id, module);
    }
    let lesson = module.lessons.get(video.lesson_id);
    if (!lesson) {
      lesson = { id: video.lesson_id, title: video.lesson_title, videos: [] };
      module.lessons.set(lesson.id, lesson);
    }
    lesson.videos.push(video);
  }

  return Array.from(programmes.values(), (programme) => ({
    id: programme.id,
    title: programme.title,
    courses: Array.from(programme.courses.values(), (course) => ({
      id: course.id,
      title: course.title,
      modules: Array.from(course.modules.values(), (module) => ({
        id: module.id,
        title: module.title,
        lessons: Array.from(module.lessons.values()),
      })),
    })),
  }));
}

function sendUpload(path: string, method: string, body: FormData, onProgress: (value: number) => void) {
  return new Promise<any>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${API_BASE_URL}${path}`);
    const token = localStorage.getItem("naira_token");
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror = () => reject(new Error("Upload failed. Check the connection and try again."));
    xhr.onload = () => {
      let response: any;
      try { response = JSON.parse(xhr.responseText); } catch { reject(new Error("The server returned an invalid upload response.")); return; }
      if (xhr.status < 200 || xhr.status >= 300) reject(new Error(response.detail || `Upload failed (${xhr.status})`));
      else resolve(response);
    };
    xhr.send(body);
  });
}

function InstructorRecordingUpload() {
  const [structure,setStructure]=useState<any>(null);
  const [progress,setProgress]=useState(0);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{api("/api/instructor/recording-structure").then(setStructure).catch((e)=>setError(e.message));},[]);
  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setProgress(0);setError("");setMessage("");
    const formElement=event.currentTarget;
    const form=new FormData(formElement);
    const upload=new FormData();
    ["title","description","lesson_id"].forEach((name)=>upload.append(name,String(form.get(name)||"")));
    const lesson=structure.lessons.find((row:any)=>row.id===Number(form.get("lesson_id")));
    if(!lesson){setError("Choose a lesson assigned to you.");setBusy(false);return;}
    upload.append("cohort_id",String(lesson.cohort_id));
    upload.append("category_id",String(structure.recording_category));
    upload.append("package_access","All");
    upload.append("sort_order","0");
    upload.append("status","Draft");
    upload.append("video_file",form.get("video_file") as File);
    for(const name of ["thumbnail","captions","materials"]){
      (form.getAll(name) as File[]).filter((file)=>file.size).forEach((file)=>upload.append(name,file));
    }
    try {
      await sendUpload("/api/admin/video-library/videos","POST",upload,setProgress);
      setMessage("Recording uploaded as a private draft for administrator review. It has not been published.");
      formElement.reset();
    } catch(e){setError(e instanceof Error?e.message:"Unable to upload recording");}
    finally{setBusy(false);}
  }
  return <section className="video-admin"><div className="video-heading"><div><span className="header-kicker">INSTRUCTOR WORKSPACE</span><h2>Submit a recorded class</h2><p>Only assigned cohort lessons are available. Uploads remain private drafts until an administrator reviews and publishes them.</p></div></div>{error&&<div className="error-message">{error}</div>}{message&&<div className="success-message">{message}</div>}{structure&&<form className="instructor-recording-form panel" onSubmit={(e)=>void submit(e)}><label>Recorded session video (MP4/WebM)<input name="video_file" type="file" accept=".mp4,.webm,video/mp4,video/webm" required/></label><label>Title<input name="title" required minLength={2} maxLength={255}/></label><label>Description<textarea name="description" maxLength={10000}/></label><label>Assigned lesson<select name="lesson_id" required><option value="">Select cohort lesson</option>{structure.lessons.map((lesson:any)=><option key={lesson.id} value={lesson.id}>{lesson.title} — {structure.cohorts.find((cohort:any)=>cohort.id===lesson.cohort_id)?.name}</option>)}</select></label><label>Thumbnail<input name="thumbnail" type="file" accept=".jpg,.jpeg,.png,.webp,image/*"/></label><label>Captions<input name="captions" type="file" accept=".vtt,.srt,text/vtt"/></label><label>Supporting materials<input name="materials" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" multiple/></label>{busy&&<div className="upload-progress">Uploading private draft… {progress}%<progress value={progress} max="100"/></div>}<button className="button" disabled={busy||!structure.lessons.length}>{busy?"Uploading…":"Submit recording for review"}</button>{!structure.lessons.length&&<p className="panel-copy">No assigned cohort lessons are available for recording uploads.</p>}</form>}</section>;
}

function VideoManagement() {
  const [library, setLibrary] = useState<{stats: Record<string, number>; videos: VideoRow[]; most_watched: any[]} | null>(null);
  const [structure, setStructure] = useState<any>(null);
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<VideoRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [manageStructure, setManageStructure] = useState(false);
  const [preview, setPreview] = useState<{title: string; url: string; captions_url?: string | null} | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);

  async function reload() {
    try {
      const query = new URLSearchParams();
      if (filter !== "All") query.set("status", filter);
      if (search.trim()) query.set("search", search.trim());
      const [nextLibrary, nextStructure] = await Promise.all([
        api(`/api/admin/video-library?${query.toString()}`),
        api("/api/admin/video-library/structure"),
      ]);
      setLibrary(nextLibrary);
      setStructure(nextStructure);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load video library"); }
  }

  useEffect(() => { reload(); }, [filter]);
  useEffect(() => {
    const timer = window.setTimeout(() => reload(), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  async function saveVideo(form: HTMLFormElement) {
    const fields = new FormData(form);
    const courseId = Number(fields.get("course_id"));
    const moduleId = Number(fields.get("module_id"));
    const selectedLesson = structure.lessons.find((lesson: any) => lesson.id === Number(fields.get("lesson_id")) && lesson.module_id === moduleId);
    if (!courseId || !moduleId || !selectedLesson) throw new Error("Choose a course, module and lesson that belong together.");
    const status = String(fields.get("status"));
    const selectedPublishAt = String(fields.get("publish_at") || "");
    if (status === "Scheduled" && !selectedPublishAt) throw new Error("Choose a future publication date and time.");
    setBusy(true); setProgress(0); setError(""); setMessage("");
    try {
      let saved: VideoRow;
      const mainFile = fields.get("video_file") as File;
      if (editing) {
        const patch: any = {
          title: fields.get("title"),
          description: fields.get("description"),
          lesson_id: selectedLesson.id,
          category_id: Number(fields.get("category_id")),
          cohort_id: fields.get("cohort_id") ? Number(fields.get("cohort_id")) : null,
          package_access: fields.get("package_access"),
          sort_order: Number(fields.get("sort_order")),
          status,
        };
        if (status === "Scheduled") patch.publish_at = new Date(selectedPublishAt).toISOString();
        saved = await api(`/api/admin/video-library/videos/${editing.id}`, { method: "PATCH", body: JSON.stringify(patch) });
        if (mainFile.size > 0) {
          const replacement = new FormData();
          replacement.append("video_file", mainFile);
          saved = await sendUpload(`/api/admin/video-library/videos/${editing.id}/replace`, "PUT", replacement, setProgress);
        }
        const assets = new FormData();
        const thumbnail = fields.get("thumbnail") as File;
        const captions = fields.get("captions") as File;
        const materials = fields.getAll("materials") as File[];
        if (thumbnail.size) assets.append("thumbnail", thumbnail);
        if (captions.size) assets.append("captions", captions);
        materials.filter((file) => file.size).forEach((file) => assets.append("materials", file));
        if ([...assets.values()].length) {
          saved = await sendUpload(`/api/admin/video-library/videos/${editing.id}/assets`, "POST", assets, setProgress);
        }
      } else {
        if (!mainFile.size) throw new Error("Select an MP4 or WebM video file.");
        const upload = new FormData();
        ["title", "description", "lesson_id", "category_id", "package_access", "sort_order", "status"].forEach((key) => {
          upload.append(key, String(fields.get(key) || ""));
        });
        if (fields.get("cohort_id")) upload.append("cohort_id", String(fields.get("cohort_id")));
        if (status === "Scheduled") upload.append("publish_at", new Date(selectedPublishAt).toISOString());
        upload.append("video_file", mainFile);
        for (const key of ["thumbnail", "captions", "materials"]) {
          const uploaded = fields.getAll(key) as File[];
          uploaded.filter((file) => file.size).forEach((file) => upload.append(key, file));
        }
        saved = await sendUpload("/api/admin/video-library/videos", "POST", upload, setProgress);
      }
      setMessage(`Saved “${saved.title}”.`);
      setAdding(false); setEditing(null);
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save video"); }
    finally { setBusy(false); }
  }

  async function changeStatus(video: VideoRow, status: string) {
    try {
      await api(`/api/admin/video-library/videos/${video.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      setMessage(`${video.title} is now ${status.toLowerCase()}.`);
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update video"); }
  }

  async function previewVideo(video: VideoRow) {
    try {
      const playback = await api(`/api/admin/video-library/videos/${video.id}/preview`);
      setPreview({ title: video.title, url: `${API_BASE_URL}${playback.url}` });
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to preview video"); }
  }

  async function deleteVideo(video: VideoRow) {
    if (!window.confirm(`Delete “${video.title}” and its stored media? Published videos attached to active cohort lessons must be unpublished first.`)) return;
    try {
      await api(`/api/admin/video-library/videos/${video.id}`, { method: "DELETE" });
      setMessage("Video and its stored assets were deleted.");
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to delete video"); }
  }

  return <section className="video-admin">
    <div className="video-heading"><div><span className="header-kicker">ACADEMY CONTENT</span><h2>Video &amp; Lesson Management</h2><p>Manage uploads, lessons and access from the portal. Media stays in configured local storage.</p></div><div className="video-heading-actions"><button className="button button-outline" onClick={()=>setManageStructure(true)}>Manage curriculum</button><button className="button" onClick={() => { setEditing(null); setAdding(true); }}><Plus size={17}/> Add new video</button></div></div>
    {error && <div className="error-message">{error}</div>}{message && <div className="success-message">{message}</div>}
    {library && <div className="video-stats">
      <Metric icon={<Clapperboard/>} label="Total videos" value={library.stats.total}/>
      <Metric icon={<Play/>} label="Published" value={library.stats.Published}/>
      <Metric icon={<Pencil/>} label="Drafts" value={library.stats.Draft}/>
      <Metric icon={<Upload/>} label="Processing / failed" value={`${library.stats.Processing} / ${library.stats.Failed}`}/>
      <Metric icon={<Eye/>} label="Total plays" value={library.stats.views}/>
      <Metric icon={<Users/>} label="Unique viewers" value={library.stats.unique_viewers}/>
      <Metric icon={<CheckCircle2/>} label="Completions" value={library.stats.completions}/>
      <Metric icon={<Archive/>} label="Storage used" value={`${(library.stats.storage_bytes / (1024*1024)).toFixed(1)} MB`}/>
    </div>}
    <div className="video-library-panel panel">
      <div className="video-toolbar"><div><span>CONTENT LIBRARY</span><h3>Academy videos</h3></div><div className="video-filters"><label className="search-box"><Search size={16}/><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search titles"/></label><select value={filter} onChange={(e)=>setFilter(e.target.value)}><option>All</option>{["Draft","Published","Scheduled","Unpublished","Archived"].map((state)=><option key={state}>{state}</option>)}</select></div></div>
      <div className="video-table-scroll"><table className="video-table"><thead><tr><th>Video / lesson</th><th>Programme / course</th><th>Access</th><th>Status</th><th>Engagement</th><th>Actions</th></tr></thead><tbody>
        {library?.videos.map((video)=><tr key={video.id}><td><strong>{video.title}</strong><small>{video.lesson_title} · {video.category} · {(video.file_size/(1024*1024)).toFixed(1)} MB</small></td><td><strong>{video.programme_title}</strong><small>{video.course_title} / {video.module_title}</small></td><td>{video.package_access}{video.cohort_id ? ` · cohort ${video.cohort_id}` : ""}</td><td><span className={`status-pill ${video.status==="Published"?"positive":""}`}>{video.status}</span><small>{video.processing_status}{video.published_at ? ` · ${new Date(video.published_at).toLocaleDateString()}` : ""}</small></td><td>{video.views} plays · {video.unique_viewers} viewers<small>{video.completions} complete ({video.completion_rate}%)</small></td><td><div className="video-actions"><button onClick={()=>previewVideo(video)} title="Preview"><Eye size={16}/></button><button onClick={()=>{setEditing(video);setAdding(true);}} title="Edit"><Pencil size={16}/></button>{video.status==="Published" ? <button onClick={()=>changeStatus(video,"Unpublished")} title="Unpublish"><Archive size={16}/></button> : <button onClick={()=>changeStatus(video,"Published")} title="Publish"><Play size={16}/></button>}<button className="danger" onClick={()=>deleteVideo(video)} title="Delete"><Trash2 size={16}/></button></div></td></tr>)}
        {!library?.videos.length && <tr><td colSpan={6} className="empty-table">No videos match this filter. Upload a video to start the library.</td></tr>}
      </tbody></table></div>
    </div>
    {library && library.most_watched?.length > 0 && <div className="panel most-watched"><div className="panel-head"><div><span>LEARNING ANALYTICS</span><h3>Most watched</h3></div></div>{library.most_watched.map((video:any)=><div key={video.video_id}><span>{video.title}</span><b>{video.views} plays</b></div>)}</div>}
    {(adding || editing) && structure && <VideoEditor video={editing} structure={structure} busy={busy} progress={progress} onClose={()=>{setAdding(false);setEditing(null);}} onSave={saveVideo} onStructureChanged={reload}/>}
    {manageStructure && structure && <VideoStructureManager structure={structure} onClose={()=>setManageStructure(false)} onRefresh={reload}/>}
    {preview && <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="video-preview-modal"><div className="video-toolbar"><div><span>ADMIN PREVIEW</span><h3>{preview.title}</h3></div><button className="modal-close" onClick={()=>setPreview(null)} aria-label="Close preview"><X/></button></div><video src={preview.url} controls autoPlay playsInline/><p>Preview links expire after five minutes. This preview does not publish the video.</p></div></div>}
  </section>;
}

function VideoEditor({ video, structure, busy, progress, onClose, onSave, onStructureChanged }: {video: VideoRow | null; structure: any; busy: boolean; progress: number; onClose:()=>void; onSave:(form:HTMLFormElement)=>void; onStructureChanged:()=>void}) {
  const moduleForVideo = structure.modules.find((row:any)=>row.id===video?.module_id);
  const initialCourse = moduleForVideo?.course_id || "";
  const [programmeId, setProgrammeId] = useState(String(video?.programme_id || ""));
  const [courseId, setCourseId] = useState(String(initialCourse));
  const [moduleId, setModuleId] = useState(String(video?.module_id || ""));
  const modules = structure.modules.filter((row:any)=>String(row.course_id)===courseId);
  const lessons = structure.lessons.filter((row:any)=>String(row.module_id)===moduleId);
  const cohorts = structure.cohorts.filter((row:any)=>!programmeId || String(row.programme_id)===programmeId);
  const categoryInitial = String(video?.category_id || structure.categories[0]?.id || "");
  const lessonInitial = String(video?.lesson_id || lessons[0]?.id || "");
  const [lessonId, setLessonId] = useState(lessonInitial);
  const [categoryId, setCategoryId] = useState(categoryInitial);
  const [categoryName, setCategoryName] = useState("");
  const [categoryMessage, setCategoryMessage] = useState("");
  const [thumbnailMessage, setThumbnailMessage] = useState("");

  async function addCategory() {
    try {
      const result = await api("/api/admin/video-library/categories", {method:"POST",body:JSON.stringify({name:categoryName})});
      setCategoryMessage(`Added ${result.name}.`);
      setCategoryName("");
      onStructureChanged();
    } catch(e) { setCategoryMessage(e instanceof Error ? e.message : "Unable to add category"); }
  }
  async function renameCategory() {
    try {
      const result = await api(`/api/admin/video-library/categories/${categoryId}`,{method:"PATCH",body:JSON.stringify({name:categoryName})});
      setCategoryMessage(`Renamed category to ${result.name}.`);
      setCategoryName("");
      onStructureChanged();
    } catch(e) { setCategoryMessage(e instanceof Error ? e.message : "Unable to rename category"); }
  }
  async function archiveCategory() {
    if(!window.confirm("Archive this category? Videos already assigned to it will keep their existing category."))return;
    try {
      await api(`/api/admin/video-library/categories/${categoryId}`,{method:"DELETE"});
      setCategoryMessage("Category archived.");
      onStructureChanged();
    } catch(e) { setCategoryMessage(e instanceof Error ? e.message : "Unable to archive category"); }
  }
  async function makeThumbnail(file:File) {
    setThumbnailMessage("");
    const source=URL.createObjectURL(file);
    const player=document.createElement("video");
    player.muted=true;
    player.preload="metadata";
    player.src=source;
    try {
      await new Promise<void>((resolve,reject)=>{
        player.onloadeddata=()=>resolve();
        player.onerror=()=>reject(new Error("This video format cannot be previewed for thumbnail generation in this browser."));
        player.load();
      });
      if(player.duration>1) player.currentTime=1;
      await new Promise<void>((resolve)=>{if(player.readyState>=2)resolve();else player.onseeked=()=>resolve();});
      const canvas=document.createElement("canvas");
      canvas.width=player.videoWidth;canvas.height=player.videoHeight;
      if(!canvas.width||!canvas.height)throw new Error("Video dimensions are unavailable.");
      canvas.getContext("2d")?.drawImage(player,0,0,canvas.width,canvas.height);
      const blob=await new Promise<Blob|null>((resolve)=>canvas.toBlob(resolve,"image/jpeg",0.85));
      if(blob){
        const thumbnailInput=document.querySelector<HTMLInputElement>('input[name="thumbnail"]');
        if(thumbnailInput) {
          const transfer=new DataTransfer();
          transfer.items.add(new File([blob],`${file.name.replace(/\.[^.]+$/,"")}-thumbnail.jpg`,{type:"image/jpeg"}));
          thumbnailInput.files=transfer.files;
        }
        setThumbnailMessage("Thumbnail generated from the video. Select an image to replace it.");
      }
    } catch(e) {
      setThumbnailMessage(e instanceof Error?e.message:"Automatic thumbnail generation is unavailable; upload an image instead.");
    } finally {URL.revokeObjectURL(source);player.removeAttribute("src");player.load();}
  }
  return <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="video-editor">
    <div className="video-toolbar"><div><span>{video?"VIDEO EDITOR":"NEW LESSON VIDEO"}</span><h3>{video?"Edit video":"Add new video"}</h3></div><button className="modal-close" onClick={onClose} aria-label="Close editor"><X/></button></div>
    <form onSubmit={(event)=>{event.preventDefault();void onSave(event.currentTarget);}}>
      <div className="video-form-grid">
        {!video && <label>Video file (MP4 or WebM)<input name="video_file" type="file" accept="video/mp4,video/webm,.mp4,.webm" required onChange={(e)=>{const file=e.target.files?.[0];if(file)void makeThumbnail(file);}}/></label>}
        {video && <label>Replace video file (optional)<input name="video_file" type="file" accept="video/mp4,video/webm,.mp4,.webm" onChange={(e)=>{const file=e.target.files?.[0];if(file)void makeThumbnail(file);}}/></label>}
        <label>Title<input name="title" defaultValue={video?.title||""} required minLength={2} maxLength={255}/></label>
        <label>Description<textarea name="description" defaultValue={video?.description||""} maxLength={10000}/></label>
        <label>Programme<select value={programmeId} onChange={(e)=>{setProgrammeId(e.target.value);setCourseId("");setModuleId("");setLessonId("");}} required><option value="">Select programme</option>{structure.programmes.map((row:any)=><option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
        <label>Course<select name="course_id" value={courseId} onChange={(e)=>{setCourseId(e.target.value);setModuleId("");setLessonId("");}} required><option value="">Select course</option>{structure.courses.filter((row:any)=>!programmeId||String(row.programme_id)===programmeId).map((row:any)=><option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
        <label>Module<select name="module_id" value={moduleId} onChange={(e)=>{setModuleId(e.target.value);setLessonId("");}} required><option value="">Select module</option>{modules.map((row:any)=><option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
        <label>Lesson<select name="lesson_id" value={lessonId} onChange={(e)=>setLessonId(e.target.value)} required><option value="">Select lesson</option>{lessons.map((row:any)=><option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
        <label>Video category<select name="category_id" value={categoryId} onChange={(e)=>setCategoryId(e.target.value)} required>{structure.categories.map((row:any)=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <div className="category-add"><input value={categoryName} onChange={(e)=>setCategoryName(e.target.value)} placeholder="New or replacement category name"/><button type="button" className="button button-small button-outline" onClick={addCategory}>Add</button><button type="button" className="button button-small button-outline" onClick={renameCategory} disabled={!categoryId}>Rename selected</button><button type="button" className="button button-small button-outline" onClick={archiveCategory} disabled={!categoryId}>Archive</button>{categoryMessage&&<small>{categoryMessage}</small>}</div>
        <label>Student package access<select name="package_access" defaultValue={video?.package_access||"All"}><option>All</option><option>Standard</option><option>Premium</option></select></label>
        <label>Cohort restriction<select name="cohort_id" defaultValue={video?.cohort_id||""}><option value="">All active cohorts in programme</option>{cohorts.map((row:any)=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>Publication status<select name="status" defaultValue={video?.status==="Unpublished"?"Unpublished":video?.status==="Published"?"Published":video?.status==="Scheduled"?"Scheduled":"Draft"}><option>Draft</option><option>Published</option><option>Scheduled</option><option>Unpublished</option><option>Archived</option></select></label>
        <label>Schedule publication<input name="publish_at" type="datetime-local" defaultValue={video?.publish_at?new Date(video.publish_at).toISOString().slice(0,16):""}/></label>
        <label>Lesson order<input name="sort_order" type="number" min="0" defaultValue={video?.sort_order||0}/></label>
        <label>Thumbnail image<input name="thumbnail" type="file" accept="image/png,image/jpeg,image/webp" onChange={()=>setThumbnailMessage("")}/>{thumbnailMessage&&<small>{thumbnailMessage}</small>}</label>
        <label>Captions or subtitles<input name="captions" type="file" accept=".vtt,.srt,text/vtt"/></label>
        <label className="wide-field">Supporting materials<input name="materials" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" multiple/></label>
      </div>
      {busy && <div className="upload-progress"><span>Uploading and saving media… {progress}%</span><progress value={progress} max="100"/></div>}
      <div className="video-form-actions"><button className="button button-outline" type="button" onClick={onClose} disabled={busy}>Cancel</button><button className="button" disabled={busy}>{busy?"Saving…":video?"Save video changes":"Upload video"}</button></div>
      <p className="editor-footnote">Upload limit: 500 MB. MP4/WebM are stored locally as originals; video transcoding is not enabled.</p>
    </form>
  </div></div>;
}

function VideoStructureManager({structure,onClose,onRefresh}:{structure:any;onClose:()=>void;onRefresh:()=>void}) {
  const [programmeId,setProgrammeId]=useState("");
  const [courseId,setCourseId]=useState("");
  const [moduleId,setModuleId]=useState("");
  const [cohortId,setCohortId]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const courseOptions=structure.courses.filter((row:any)=>!programmeId||String(row.programme_id)===programmeId);
  const moduleOptions=structure.modules.filter((row:any)=>String(row.course_id)===courseId);
  const selectedCourse=structure.courses.find((row:any)=>String(row.id)===courseId);
  const cohortOptions=structure.cohorts.filter((row:any)=>!selectedCourse||row.programme_id===selectedCourse.programme_id);
  async function create(kind:"courses"|"modules"|"lessons",event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();setError("");setMessage("");
    const form=new FormData(event.currentTarget);
    const values=Object.fromEntries(form.entries());
    const body:any={...values,order_index:Number(values.order_index||0)};
    if(kind==="courses")body.programme_id=Number(values.programme_id);
    if(kind==="modules")body.course_id=Number(values.course_id);
    if(kind==="lessons"){body.module_id=Number(values.module_id);body.cohort_id=Number(values.cohort_id);}
    try {
      const result=await api(`/api/admin/video-library/${kind}`,{method:"POST",body:JSON.stringify(body)});
      setMessage(`Created ${result.title}.`);event.currentTarget.reset();await onRefresh();
    } catch(e){setError(e instanceof Error?e.message:"Unable to create curriculum item");}
  }
  async function rename(kind:"courses"|"modules"|"lessons",item:any) {
    const title=window.prompt(`Update ${kind.slice(0,-1)} title`,item.title);
    if(title===null||!title.trim())return;
    try {await api(`/api/admin/video-library/${kind}/${item.id}`,{method:"PATCH",body:JSON.stringify({title:title.trim()})});await onRefresh();}
    catch(e){setError(e instanceof Error?e.message:"Unable to rename curriculum item");}
  }
  async function reorder(kind:"courses"|"modules"|"lessons",item:any,delta:number) {
    const siblings=kind==="courses"?structure.courses.filter((r:any)=>r.programme_id===item.programme_id):kind==="modules"?structure.modules.filter((r:any)=>r.course_id===item.course_id):structure.lessons.filter((r:any)=>r.module_id===item.module_id);
    siblings.sort((a:any,b:any)=>a.order_index-b.order_index||a.id-b.id);
    const index=siblings.findIndex((r:any)=>r.id===item.id);
    const adjacent=siblings[index+delta];
    if(!adjacent)return;
    try {
      await Promise.all([
        api(`/api/admin/video-library/${kind}/${item.id}`,{method:"PATCH",body:JSON.stringify({order_index:adjacent.order_index})}),
        api(`/api/admin/video-library/${kind}/${adjacent.id}`,{method:"PATCH",body:JSON.stringify({order_index:item.order_index})}),
      ]);
      await onRefresh();
    } catch(e){setError(e instanceof Error?e.message:"Unable to reorder curriculum");}
  }
  return <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="structure-manager">
    <div className="video-toolbar"><div><span>CURRICULUM SETUP</span><h3>Courses, modules &amp; lessons</h3></div><button className="modal-close" onClick={onClose} aria-label="Close curriculum manager"><X/></button></div>
    {error&&<div className="error-message">{error}</div>}{message&&<div className="success-message">{message}</div>}
    <div className="structure-create-grid">
      <form className="structure-form" onSubmit={(e)=>void create("courses",e)}><h4>New course</h4><label>Programme<select name="programme_id" required onChange={(e)=>setProgrammeId(e.target.value)}><option value="">Choose programme</option>{structure.programmes.map((r:any)=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label><label>Course title<input name="title" required minLength={2}/></label><label>Description<textarea name="description"/></label><label>Order<input name="order_index" type="number" min="0" defaultValue="0"/></label><button className="button button-small">Create course</button></form>
      <form className="structure-form" onSubmit={(e)=>void create("modules",e)}><h4>New module</h4><label>Programme<select value={programmeId} onChange={(e)=>{setProgrammeId(e.target.value);setCourseId("");}}><option value="">All programmes</option>{structure.programmes.map((r:any)=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label><label>Course<select name="course_id" required value={courseId} onChange={(e)=>setCourseId(e.target.value)}><option value="">Choose course</option>{courseOptions.map((r:any)=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label><label>Module title<input name="title" required minLength={2}/></label><label>Order<input name="order_index" type="number" min="0" defaultValue="0"/></label><button className="button button-small">Create module</button></form>
      <form className="structure-form" onSubmit={(e)=>void create("lessons",e)}><h4>New lesson</h4><label>Module<select name="module_id" required value={moduleId} onChange={(e)=>setModuleId(e.target.value)}><option value="">Choose module</option>{structure.modules.map((r:any)=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label><label>Cohort<select name="cohort_id" required value={cohortId} onChange={(e)=>setCohortId(e.target.value)}><option value="">Choose cohort</option>{cohortOptions.map((r:any)=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>Lesson title<input name="title" required minLength={2}/></label><label>Lesson description<textarea name="content"/></label><label>Order<input name="order_index" type="number" min="0" defaultValue="0"/></label><button className="button button-small">Create lesson</button></form>
    </div>
    <div className="structure-list"><h4>Existing curriculum</h4>{structure.courses.map((course:any)=><div className="structure-row" key={`c-${course.id}`}><span><b>Course</b>{course.title}</span><div><button onClick={()=>void reorder("courses",course,-1)} title="Move up">↑</button><button onClick={()=>void reorder("courses",course,1)} title="Move down">↓</button><button onClick={()=>void rename("courses",course)} title="Rename">Edit</button></div></div>)}{structure.modules.map((module:any)=><div className="structure-row nested" key={`m-${module.id}`}><span><b>Module</b>{module.title}</span><div><button onClick={()=>void reorder("modules",module,-1)} title="Move up">↑</button><button onClick={()=>void reorder("modules",module,1)} title="Move down">↓</button><button onClick={()=>void rename("modules",module)} title="Rename">Edit</button></div></div>)}{structure.lessons.map((lesson:any)=><div className="structure-row nested" key={`l-${lesson.id}`}><span><b>Lesson</b>{lesson.title}</span><div><button onClick={()=>void reorder("lessons",lesson,-1)} title="Move up">↑</button><button onClick={()=>void reorder("lessons",lesson,1)} title="Move down">↓</button><button onClick={()=>void rename("lessons",lesson)} title="Rename">Edit</button></div></div>)}</div>
  </div></div>;
}

function VideoLearning({ videos }: {videos: VideoRow[]}) {
  const [selectedId,setSelectedId]=useState<number|null>(null);
  const [detail,setDetail]=useState<any>(null);
  const [error,setError]=useState("");
  const [notes,setNotes]=useState("");
  const [speed,setSpeed]=useState("1");
  const [libraryFilter,setLibraryFilter]=useState<"all"|"in-progress"|"bookmarked"|"completed">("all");
  const videoRef=useRef<HTMLVideoElement>(null);
  const lastSavedRef=useRef(0);
  const filteredVideos=useMemo(()=>videos.filter((video)=>{
    if(libraryFilter==="in-progress")return !video.completed&&(video.position_seconds||0)>0;
    if(libraryFilter==="bookmarked")return video.bookmarked;
    if(libraryFilter==="completed")return video.completed;
    return true;
  }),[videos,libraryFilter]);
  const programmes=useMemo(()=>groupStudentVideos(filteredVideos),[filteredVideos]);
  useEffect(()=>{
    if(!selectedId){setDetail(null);return;}
    api(`/api/student/videos/${selectedId}`).then((result)=>{setDetail(result);setNotes(result.notes||"");lastSavedRef.current=0;}).catch((e)=>setError(e.message));
  },[selectedId]);
  useEffect(()=>{if(videoRef.current&&detail?.position_seconds>0)videoRef.current.currentTime=detail.position_seconds;},[detail]);
  async function saveProgress(video:HTMLVideoElement, override?:{notes?:string;bookmarked?:boolean}) {
    if(!selectedId)return;
    try {
      const result=await api(`/api/student/videos/${selectedId}/progress`,{method:"PUT",body:JSON.stringify({
        position_seconds:video.duration?video.currentTime:undefined,
        duration_seconds:Number.isFinite(video.duration)&&video.duration>0?video.duration:undefined,
        ...override,
      })});
      setDetail((prior:any)=>prior?{...prior,...result}:prior);
    } catch(e){setError(e instanceof Error?e.message:"Unable to save lesson progress");}
  }
  async function downloadMaterial(assetId:number) {
    try { const result=await api(`/api/student/videos/${selectedId}/assets/${assetId}`);window.open(`${API_BASE_URL}${result.url}`,"_blank","noopener,noreferrer"); }
    catch(e){setError(e instanceof Error?e.message:"Unable to open supporting material");}
  }
  return <section className="student-video-learning">
    <div className="welcome-row"><div><span>YOUR VIDEO LIBRARY</span><h2>Learn at your pace.</h2></div><span className="cohort-chip">{videos.filter((video)=>video.completed).length} completed</span></div>
    {error&&<div className="error-message">{error}</div>}
    {!selectedId&&<div className="learning-library-filters" role="group" aria-label="Filter lessons">
      {([["all","All lessons"],["in-progress","Continue learning"],["bookmarked","Bookmarks"],["completed","Completed"]] as const).map(([value,label])=><button type="button" key={value} className={libraryFilter===value?"active":""} aria-pressed={libraryFilter===value} onClick={()=>setLibraryFilter(value)}>{label}</button>)}
    </div>}
    {selectedId&&detail?<><button className="text-button" onClick={()=>setSelectedId(null)}>← Back to all lessons</button><div className="student-player-panel panel"><div className="student-player"><video ref={videoRef} src={`${API_BASE_URL}${detail.playback_url}`} controls playsInline onRateChange={(e)=>setSpeed(String(e.currentTarget.playbackRate))} onTimeUpdate={(e)=>{const player=e.currentTarget;if(player.currentTime-lastSavedRef.current>10){lastSavedRef.current=player.currentTime;void saveProgress(player);}}} onEnded={(e)=>void saveProgress(e.currentTarget) }>{detail.captions_url&&<track kind="captions" srcLang="en" label="English" src={`${API_BASE_URL}${detail.captions_url}`} default/>}</video></div><div className="player-controls"><span>{detail.completed?"Lesson completed":"Playback speed"}</span><select value={speed} onChange={(e)=>{setSpeed(e.target.value);if(videoRef.current)videoRef.current.playbackRate=Number(e.target.value);}}><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select><button className="button button-small button-outline" onClick={()=>videoRef.current&&void saveProgress(videoRef.current,{bookmarked:!detail.bookmarked})}>{detail.bookmarked?"★ Bookmarked":"☆ Bookmark lesson"}</button></div><div className="video-detail-copy"><span>{detail.programme_title} · {detail.course_title} · {detail.module_title}</span><h2>{detail.title}</h2><p>{detail.description||detail.lesson_content}</p><small>Resume point: {Math.floor(detail.position_seconds||0)} seconds</small></div>{detail.assets?.length>0&&<div className="materials-list"><h3>Supporting materials</h3>{detail.assets.map((asset:any)=><button key={asset.id} onClick={()=>downloadMaterial(asset.id)}>{asset.filename} · Download</button>)}</div>}<div className="video-notes"><label htmlFor="lesson-notes">Your private lesson notes</label><textarea id="lesson-notes" value={notes} onChange={(e)=>setNotes(e.target.value)} placeholder="Capture key ideas and questions…"/><button className="button button-small" onClick={()=>videoRef.current&&void saveProgress(videoRef.current,{notes})}>Save notes &amp; progress</button></div></div></>:<div className="learning-programme-list">{programmes.map((programme)=>(
      <section className="learning-programme panel" key={programme.id}>
        <header><span>PROGRAMME</span><h3>{programme.title}</h3></header>
        {programme.courses.map((course)=><section className="learning-course" key={course.id}>
          <header><span>COURSE</span><h4>{course.title}</h4></header>
          {course.modules.map((module)=><section className="learning-module" key={module.id}>
            <h5>{module.title}</h5>
            {module.lessons.map((lesson)=><section className="learning-lesson" key={lesson.id}>
              <header><h6>{lesson.title}</h6><span>{lesson.videos.length} {lesson.videos.length===1?"video":"videos"}</span></header>
              <div className="student-video-grid">{lesson.videos.map((video)=><button className="student-video-card" key={video.id} onClick={()=>{setSelectedId(video.id);setError("");}}><div className="video-card-art">{video.thumbnail_url?<img src={`${API_BASE_URL}${video.thumbnail_url}`} alt=""/>:<Play size={24}/>}<span>{video.completed?"COMPLETED":(video.position_seconds||0)>0?`RESUME · ${Math.floor(video.position_seconds||0)}s`:"LESSON VIDEO"}</span></div><div className="student-video-card-copy"><span>{video.category}</span><h3>{video.title}</h3><p>{video.description||video.lesson_title}</p><small>{video.views} plays · {video.completion_rate}% completion</small></div></button>)}</div>
            </section>)}
          </section>)}
        </section>)}
      </section>
    ))}{!filteredVideos.length&&<div className="empty-video-library panel"><BookOpen size={30}/><h3>{videos.length?"No lessons match this filter":"No published videos yet"}</h3><p>{videos.length?"Try another learning filter.":"Published lessons assigned to your active programme will appear here."}</p></div>}</div>}
  </section>;
}

function Simulation({ data }: { data: any }) {
  const [symbol, setSymbol] = useState("MTNN");
  const [quantity, setQuantity] = useState(10);
  const [message, setMessage] = useState("");
  async function order(side: "BUY"|"SELL") {
    setMessage("");
    try {
      const result = await api("/api/student/portfolio/orders", { method:"POST", body:JSON.stringify({symbol,side,quantity}) });
      setMessage(`${result.status}: ${result.quantity} ${result.symbol} at ₦${result.price}`);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Order failed"); }
  }
  return <><div className="welcome-row"><div><span>VIRTUAL MARKET LAB</span><h2>Practice without real risk.</h2></div><span className="cohort-chip">Fictional prices</span></div><div className="metric-grid"><Metric icon={<Landmark/>} label="Virtual cash" value={`₦${Number(data.cash_balance).toLocaleString()}`} accent /><Metric icon={<BriefcaseBusiness/>} label="Holdings" value={data.holdings?.length || 0}/></div><div className="dashboard-grid"><article className="panel wide-panel"><div className="panel-head"><div><span>PORTFOLIO</span><h3>Virtual holdings</h3></div></div><div className="table-wrap"><table><thead><tr><th>Symbol</th><th>Quantity</th><th>Average</th><th>Market</th></tr></thead><tbody>{data.holdings?.map((row:any)=><tr key={row.symbol}><td><strong>{row.symbol}</strong></td><td>{row.quantity}</td><td>₦{row.average_price}</td><td>₦{row.market_price}</td></tr>)}</tbody></table></div></article><article className="panel"><div className="panel-head"><div><span>DEMO ORDER</span><h3>Execute virtual trade</h3></div></div><div className="order-form"><label>Symbol<select value={symbol} onChange={(e)=>setSymbol(e.target.value)}><option>MTNN</option><option>DANGCEM</option><option>AAPL</option><option>GTCO</option><option>ZENITH</option></select></label><label>Quantity<input type="number" min="1" value={quantity} onChange={(e)=>setQuantity(Number(e.target.value))}/></label><div className="order-buttons"><button className="button" onClick={()=>order("BUY")}>Buy</button><button className="button button-outline" onClick={()=>order("SELL")}>Sell</button></div>{message && <p className="order-message">{message}</p>}</div></article></div></>;
}

export default function App() {
  const [loginOpen, setLoginOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => {
    const token = localStorage.getItem("naira_token");
    if (token) api("/api/auth/me").then(setUser).catch(() => localStorage.removeItem("naira_token"));
  }, []);
  function logout() { localStorage.removeItem("naira_token"); setUser(null); }
  return <>{user ? <><DemoBanner/><Dashboard user={user} logout={logout}/></> : <><DemoBanner/><PublicAcademyWebsite openLogin={()=>setLoginOpen(true)}/>{loginOpen && <LoginModal close={()=>setLoginOpen(false)} onLogin={(u)=>{setUser(u);setLoginOpen(false);}}/>}</>}</>;
}
