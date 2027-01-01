import {LessonFiles} from "../../components/LessonFiles";
// One lesson: its video (a short-lived private link, never a public file), its text,
// and the student's own progress. Video files stay in private storage; the browser is
// given a link that expires.
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { Check, RefreshCw } from "lucide-react";
import { Link } from "../../lib/router";
import { useData } from "../../lib/data";
import { callFunction, friendlyError, supabase } from "../../lib/supabase";
import { routes } from "../../lib/config";
import { duration, fileSize, playbackTime } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { Button, Loading, Notice, useToast } from "../../components/ui";
import type { Lesson, OutlineRow, Video } from "../../lib/types";
import { NotEnrolled, useStudent } from "./shared";

interface LessonData {
  outline: OutlineRow | null;
  lesson: Lesson | null;
  videos: Video[];
  completed: boolean;
}

export default function LessonPage({ id }: { id: string }) {
  const student = useStudent();
  const s = student.data;
  const lesson = useData(() => loadLesson(id), [id]);
  usePageTitle(lesson.data?.outline?.lesson_title ?? "Lesson");
  const premiumLocked = Boolean(s && lesson.data?.outline?.is_premium_only && !s.features.premium_content);

  return (
    <AppShell area="student" title={lesson.data?.outline?.lesson_title ?? "Lesson"} back={{ to: routes.curriculumApp, label: "Back to the curriculum" }} description={lesson.data?.outline ? `${lesson.data.outline.course_title} · ${lesson.data.outline.module_title}` : undefined}>
      {student.initialLoading || lesson.initialLoading ? <Loading label="Loading the lesson…" /> : null}
      {lesson.error ? <Notice tone="danger" title="This lesson could not be loaded">{lesson.error}</Notice> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {s && lesson.data && premiumLocked ? <NotEnrolled student={s} feature="premium_content" /> : null}
      {s && lesson.data && !premiumLocked && !lesson.data.lesson ? <Notice tone="warning" title="This lesson is not available">It may not be published yet. Check back shortly.</Notice> : null}
      {lesson.data?.lesson ? <LessonBody data={lesson.data} onCompleted={() => lesson.reload()} /> : null}
    </AppShell>
  );
}

async function loadLesson(id: string): Promise<LessonData> {
  const [outline, lesson, videos, progress] = await Promise.all([
    supabase.from("curriculum_outline").select("*").eq("lesson_id", id).maybeSingle(),
    supabase.from("lessons").select("id,module_id,title,summary,body,lesson_kind,order_index,duration_minutes,is_premium_only,is_published").eq("id", id).maybeSingle(),
    supabase.from("videos").select("id,lesson_id,title,description,original_filename,content_type,file_size,duration_seconds,sort_order,status,processing_status,publish_at").eq("lesson_id", id),
    supabase.from("lesson_progress").select("is_completed").eq("lesson_id", id).maybeSingle(),
  ]);
  const failure = outline.error ?? lesson.error ?? videos.error ?? progress.error;
  if (failure) throw failure;
  const now = Date.now();
  return {
    outline: (outline.data as OutlineRow | null) ?? null,
    lesson: (lesson.data as Lesson | null) ?? null,
    // Published, or scheduled and due; and finished processing.
    videos: (videos.data as Video[]).filter((video) => video.processing_status === "ready" && (video.status === "published" || (video.status === "scheduled" && video.publish_at !== null && new Date(video.publish_at).getTime() <= now))).sort((a, b) => a.sort_order - b.sort_order),
    completed: Boolean((progress.data as { is_completed: boolean } | null)?.is_completed),
  };
}

function LessonBody({ data, onCompleted }: { data: LessonData; onCompleted: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const lesson = data.lesson!;

  const markComplete = async () => {
    setBusy(true);
    setFailure(null);
    try {
      // The student is taken from the signed-in session; the database only accepts a mark
      // on a lesson this student may view.
      const { error } = await supabase.from("lesson_progress").upsert({ lesson_id: lesson.id, is_completed: true, completed_at: new Date().toISOString() }, { onConflict: "student_id,lesson_id" });
      if (error) throw error;
      toast("Lesson marked as complete.");
      onCompleted();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack stack--lg">
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      {data.videos.map((video) => <LessonVideo key={video.id} video={video} />)}

      {lesson.body ? <div className="card"><div className="card__body prose" style={{ maxWidth: "none", whiteSpace:"pre-wrap",overflowWrap:"anywhere" }}>{lesson.body.split(/\n{2,}/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div></div> : null}
      <LessonFiles key={lesson.id} id={lesson.id} empty={!data.videos.length&&!lesson.body}/>

      <div className="cluster cluster--between">
        <span className="muted small">{lesson.duration_minutes ? `About ${duration(lesson.duration_minutes)}` : ""}</span>
        {data.completed ? (
          <Badge><Check size={14} aria-hidden /> Completed</Badge>
        ) : (
          <Button onClick={markComplete} loading={busy} icon={<Check size={16} aria-hidden />}>Mark as complete</Button>
        )}
      </div>
      <p className="small"><Link to={routes.curriculumApp}>Back to the curriculum</Link></p>
    </div>
  );
}

function Badge({ children }: { children: ReactNode }) {
  return <span className="badge badge--green">{children}</span>;
}

interface Playback { video_id: string; playback: { url: string; content_type: string; expires_at: string } }

/** The video player. It asks for a fresh private link, resumes where the student stopped and saves progress. */
function LessonVideo({ video }: { video: Video }) {
  const [playback, setPlayback] = useState<Playback["playback"] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [finished, setFinished] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastSaved = useRef(0);

  useEffect(() => {
    let alive = true;
    setFailure(null);
    (async () => {
      try {
        const [link, saved] = await Promise.all([
          callFunction<Playback>("video-playback", { video_id: video.id }),
          supabase.from("video_progress").select("position_seconds,duration_seconds,completed").eq("video_id", video.id).maybeSingle(),
        ]);
        if (!alive) return;
        setPlayback(link.playback);
        const row = saved.data as { position_seconds: string | number; completed: boolean } | null;
        if (row) {
          setFinished(row.completed);
          const seconds = Number(row.position_seconds);
          if (!row.completed && seconds > 5 && videoRef.current) videoRef.current.currentTime = seconds;
        }
      } catch (cause) {
        if (alive) setFailure(friendlyError(cause));
      }
    })();
    return () => {
      alive = false;
    };
  }, [video.id, attempt]);

  const save = async (atSeconds: number, totalSeconds: number, done: boolean) => {
    const now = Date.now();
    if (!done && now - lastSaved.current < 10_000) return;
    lastSaved.current = now;
    const position_seconds = Math.round(atSeconds);
    const duration_seconds = Math.round(totalSeconds);
    // An update, or an insert if this is the first time: both are limited to the student's own rows.
    const updated = await supabase.from("video_progress").update({ position_seconds, duration_seconds, completed: done, last_viewed_at: new Date().toISOString() }).eq("video_id", video.id).select("video_id");
    if (!updated.error && updated.data && updated.data.length === 0) {
      await supabase.from("video_progress").insert({ video_id: video.id, position_seconds, duration_seconds, completed: done, last_viewed_at: new Date().toISOString() });
    }
  };

  const onTime = (event: SyntheticEvent<HTMLVideoElement>) => {
    const element = event.currentTarget;
    const ratio = element.duration ? element.currentTime / element.duration : 0;
    setPosition(element.currentTime);
    if (ratio >= 0.9 && !finished) {
      setFinished(true);
      void save(element.currentTime, element.duration, true);
    } else {
      void save(element.currentTime, element.duration, false);
    }
  };

  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <div className="video-shell">
        {failure ? (
          <div style={{ textAlign: "center", padding: 24 }}>
            <p style={{ marginBottom: 12 }}>{failure}</p>
            <Button variant="secondary" size="sm" onClick={() => setAttempt((value) => value + 1)} icon={<RefreshCw size={14} aria-hidden />}>Try again</Button>
          </div>
        ) : playback ? (
          <video key={attempt} ref={videoRef} src={playback.url} controls preload="metadata" onTimeUpdate={onTime} onEnded={(event) => { setFinished(true); void save(event.currentTarget.currentTime, event.currentTarget.duration, true); }} onError={() => { setPlayback(null); setFailure("The video link has expired or the file could not be loaded."); }}>
            Your browser cannot play this video.
          </video>
        ) : (
          <Loading label="Preparing the video…" />
        )}
      </div>
      <div className="card__body cluster cluster--between">
        <div>
          <h2 className="card__title">{video.title}</h2>
          {video.description ? <p className="card__desc">{video.description}</p> : null}
        </div>
        <span className="muted small">{[video.duration_seconds ? playbackTime(video.duration_seconds) : null, finished ? "Watched" : null, video.file_size ? fileSize(video.file_size) : null].filter(Boolean).join(" · ")}{position && !finished ? ` · at ${playbackTime(position)}` : ""}</span>
      </div>
    </div>
  );
}
