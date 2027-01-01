// The live room: a small-group video call in which each browser connects directly to the
// others, plus chat, questions and attendance. Signalling travels through the database,
// which only lets people who may join the session read or write it. No media passes
// through the academy's servers, and nothing is recorded.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Hand, Mic, MicOff, PhoneOff, Play, Send, Square, Video, VideoOff } from "lucide-react";
import { Link } from "../../lib/router";
import { friendlyError, supabase } from "../../lib/supabase";
import { routes } from "../../lib/config";
import { dateTime, duration, relative } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { useSession } from "../../lib/session";
import { AppShell } from "../../components/layout/AppShell";
import { CandleChart } from "../../components/CandleChart";
import { Avatar, Button, Input, Loading, Notice, Tabs, confirmed } from "../../components/ui";
import type { ClassSession, PricePoint } from "../../lib/types";

/** A public STUN server only tells each browser its own visible address; it relays nothing. */
const STUN = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
const SIGNAL_POLL_MS = 1500;
const CHAT_POLL_MS = 2500;
const PRESENT_EVERY_MS = 12_000;
const PRESENCE_TIMEOUT_MS = 45_000;
const HEARTBEAT_MS = 20_000;

interface SessionRow extends ClassSession { cohort_id: string }
interface Signal { id: number | string; sender_id: string; event: string; payload: { to?: string; name?: string; sdp?: string; candidate?: RTCIceCandidateInit } }
interface Message { id: string; sender_id: string; kind: string; body: string; created_at: string }
interface Question { id: string; student_id: string; body: string; status: string; created_at: string }
interface PeerView { state?:string; name: string; stream: MediaStream | null }

export default function ClassroomPage({ id, area = "student" }: { id: string; area?: "student" | "instructor" }) {
  const session = useSession();
  const me = session.profile?.id ?? "";
  const myName = session.profile?.full_name ?? "Participant";
  const [info, setInfo] = useState<SessionRow | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [joining, setJoining] = useState(true);
  const [peers, setPeers] = useState<Record<string, PeerView>>({});
  const [messages, setMessages] = useState<Message[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [handRaised, setHand] = useState(false);
  const [tab, setTab] = useState<"chat" | "questions">("chat");
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [hands,setHands]=useState<string[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [questionDraft, setQuestionDraft] = useState("");
  const localVideo = useRef<HTMLVideoElement>(null);
  const localStream = useRef<MediaStream | null>(null);
  // Lets the media buttons hand new tracks to the connections the engine created.
  const attachRef = useRef<(() => void) | null>(null);
  const isHost = Boolean(info && (info.host_instructor_id === me || session.isOps));
  usePageTitle(info?.title ?? "Live session");

  /* The session's own details, refreshed so a host starting or ending it is seen by everyone. */
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data } = await supabase.from("class_sessions").select("*").eq("id", id).maybeSingle();
      if (alive && data) setInfo(data as unknown as SessionRow);
    };
    void load();
    const timer = window.setInterval(load, 10_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [id]);

  useEffect(()=>{
    if(!isHost||info?.status!=="live")return
    let alive=true
    const refresh=async()=>{const {data}=await supabase.from("class_attendance").select("student_id").eq("session_id",id).eq("hand_raised",true);if(alive&&data)setHands(data.map(r=>r.student_id))}
    void refresh()
    const timer=setInterval(refresh,5000)
    return ()=>{alive=false;clearInterval(timer)}
  },[isHost,id,info?.status])
  const closed = info?.status==="ended" || info?.status==="cancelled";
  const mediaAllowed=useRef(false);
  /* Attendance, presence, the connections to the other people, chat and questions. */
  useEffect(() => {
    if(closed)return;
    mediaAllowed.current=true;
    let stopped = false;
    const pcs = new Map<string, RTCPeerConnection>();
    const queued = new Map<string, RTCIceCandidateInit[]>();
    const makingOffer = new Map<string, boolean>();
    const names = new Map<string, string>();
    const seen = new Map<string, number>();
    const streams = new Map<string, MediaStream | null>();
    const timers: number[] = [];
    let lastSignal = 0;


    const paint = () => {
      if (stopped) return;
      const view: Record<string, PeerView> = {};
      for (const peer of seen.keys()) view[peer] = { state:pcs.get(peer)?.connectionState,name: names.get(peer) ?? "Participant", stream: streams.get(peer) ?? null };
      setPeers(view);
    };
    const signal = async (event: string, to: string | null, payload: Record<string, unknown>) =>
      supabase.from("classroom_signals").insert({ session_id: id, sender_id: me, event, payload: { ...payload, ...(to ? { to } : {}) } });

    const attachLocal = async (pc: RTCPeerConnection) => {
      const stream = localStream.current;
      if (!stream) return;
      const [audio, video] = pc.getTransceivers();
      const mic = stream.getAudioTracks()[0];
      const camera = stream.getVideoTracks()[0];
      try {
        if (audio && mic) {
          await audio.sender.replaceTrack(mic);
          audio.direction = "sendrecv";
        }
        if (video) {
          if (camera) {
            await video.sender.replaceTrack(camera);
            video.direction = "sendrecv";
          } else {
            video.direction = "recvonly";
          }
        }
      } catch {
        /* the next change retries */
      }
    };
    attachRef.current = () => {
      for (const pc of pcs.values()) void attachLocal(pc);
    };

    const closePeer = (peer: string) => {
      pcs.get(peer)?.close();
      pcs.delete(peer);
      streams.delete(peer);
      names.delete(peer);
      seen.delete(peer);
      paint();
    };

    const ensurePeer = (peer: string): RTCPeerConnection => {
      const existing = pcs.get(peer);
      if (existing) return existing;
      const pc = new RTCPeerConnection(STUN);
      pcs.set(peer, pc);
      makingOffer.set(peer, false);
      // Ready to receive sound and picture from the start, before this browser's own
      // camera or microphone is switched on.
      pc.addTransceiver("audio", { direction: "recvonly" });
      pc.addTransceiver("video", { direction: "recvonly" });
      pc.onconnectionstatechange=paint;
      pc.ontrack = (event) => {
        // Streamless WebRTC events arrive separately for audio and video.
        const remote = streams.get(peer) ?? new MediaStream();
        for (const old of remote.getTracks()) {
          if (old.kind === event.track.kind && old !== event.track) remote.removeTrack(old);
        }
        if (!remote.getTrackById(event.track.id)) remote.addTrack(event.track);
        streams.set(peer, remote);
        paint();
      };
      pc.onicecandidate = (event) => {
        if (event.candidate) void signal("candidate", peer, { candidate: event.candidate.toJSON() });
      };
      pc.onnegotiationneeded = async () => {
        try {
          makingOffer.set(peer, true);
          await pc.setLocalDescription();
          await signal("offer", peer, { sdp: pc.localDescription?.sdp });
        } catch {
          /* the next change retries */
        } finally {
          makingOffer.set(peer, false);
        }
      };
      void attachLocal(pc);
      return pc;
    };

    // "Perfect negotiation": when both sides offer at once, the one with the later id
    // gives way and takes the other's offer.
    const handle = async (row: Signal) => {
      const from = row.sender_id;
      const payload = row.payload ?? {};
      if (row.event === "present") {
        const isNew = !seen.has(from);
        names.set(from, String(payload.name ?? "Participant"));
        seen.set(from, Date.now());
        if (isNew) {
          ensurePeer(from);
          // So the newcomer learns about us as well.
          void signal("present", null, { name: myName });
        }
        paint();
        return;
      }
      if (row.event === "bye") return closePeer(from);
      if (payload.to !== me) return;
      const pc = ensurePeer(from);
      try {
        if (row.event === "offer") {
          const polite = me > from;
          const ready = pc.signalingState === "stable" || (pc.signalingState === "have-local-offer" && polite);
          if (!ready) return; // our own offer wins; the other side will take it
          await pc.setRemoteDescription({ type: "offer", sdp: payload.sdp });
          for (const candidate of queued.get(from) ?? []) await pc.addIceCandidate(candidate).catch(() => undefined);
          queued.delete(from);
          await pc.setLocalDescription();
          await signal("answer", from, { sdp: pc.localDescription?.sdp });
        } else if (row.event === "answer") {
          await pc.setRemoteDescription({ type: "answer", sdp: payload.sdp });
          for (const candidate of queued.get(from) ?? []) await pc.addIceCandidate(candidate).catch(() => undefined);
          queued.delete(from);
        } else if (row.event === "candidate" && payload.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(payload.candidate).catch(() => undefined);
          else queued.set(from, [...(queued.get(from) ?? []), payload.candidate]);
        }
      } catch {
        /* the next negotiation recovers */
      }
    };

    const pollSignals = async () => {
      if (stopped) return;
      const { data } = await supabase.from("classroom_signals").select("id,sender_id,event,payload").eq("session_id", id).gt("id", lastSignal).order("id").limit(200);
      if (stopped) return;
      for (const row of (data ?? []) as Signal[]) {
        const cursor = Number(row.id);
        if (!(cursor > lastSignal)) continue;
        lastSignal = cursor;
        if (row.sender_id === me) continue;
        await handle(row);
      }
      const now = Date.now();
      for (const [peer, at] of seen) if (now - at > PRESENCE_TIMEOUT_MS) closePeer(peer);
      timers.push(window.setTimeout(pollSignals, SIGNAL_POLL_MS));
    };

    const pollText = async () => {
      if (stopped) return;
      const [chat, asked] = await Promise.all([
        supabase.from("session_messages").select("id,sender_id,kind,body,created_at").eq("session_id", id).order("created_at",{ascending:false}).limit(200),
        supabase.from("session_questions").select("id,student_id,body,status,created_at").eq("session_id", id).order("created_at",{ascending:false}).limit(200),
      ]);
      if (stopped) return;
      if(chat.data)setMessages((chat.data as Message[]).reverse())
      if(asked.data)setQuestions((asked.data as Question[]).reverse())
      timers.push(window.setTimeout(pollText, CHAT_POLL_MS));
    };

    (async () => {
      // Only signals sent from now on matter; old offers belong to an earlier visit.
      const latest = await supabase.from("classroom_signals").select("id").eq("session_id", id).order("id", { ascending: false }).limit(1);
      lastSignal = latest.data && latest.data[0] ? Number(latest.data[0].id) : 0;

      const join = await supabase.rpc("record_attendance", { p_session_id: id, p_action: "join" });
      if (stopped) return;
      if (join.error) {
        setFailure(friendlyError(join.error));
        setJoining(false);
        return;
      }
      setJoining(false);
      void signal("present", null, { name: myName });
      void pollSignals();
      void pollText();
      timers.push(window.setInterval(() => void signal("present", null, { name: myName }), PRESENT_EVERY_MS));
      timers.push(window.setInterval(async () => { if (!stopped) await supabase.rpc("record_attendance", { p_session_id: id, p_action: "heartbeat" }); }, HEARTBEAT_MS));
    })();

    return () => {
      stopped = true;
      mediaAllowed.current=false;
      for (const timer of timers) window.clearTimeout(timer);
      void signal("bye", null, {});
      void Promise.resolve(supabase.rpc("record_attendance", { p_session_id: id, p_action: "leave" }));
      for (const pc of pcs.values()) pc.close();
      localStream.current?.getTracks().forEach((track) => track.stop());
      localStream.current = null;
      attachRef.current = null;
    };
    // `myName` is only sent as a label; the room itself is fixed by the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, me, closed]);

  const enableMic = async () => {
    try {
      if (!localStream.current?.getAudioTracks().length) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
        if(!mediaAllowed.current){stream.getTracks().forEach(track=>track.stop());return;}
        if (localStream.current) stream.getAudioTracks().forEach((track) => localStream.current!.addTrack(track));
        else localStream.current = stream;
        attachRef.current?.();
      }
      const track = localStream.current!.getAudioTracks()[0];
      track.enabled = true;
      setMicOn(true);
      setMediaError(null);
    } catch {
      setMediaError("The microphone could not be started. Check that the browser may use it on this site.");
    }
  };
  const toggleMic = () => {
    const track = localStream.current?.getAudioTracks()[0];
    if (!track || !micOn) return void enableMic();
    track.enabled = false;
    setMicOn(false);
  };
  const [sharing,setSharing]=useState(false)
  const stopScreen=()=>{
    const screen=localStream.current?.getVideoTracks()[0]
    if(screen){screen.onended=null;screen.stop();localStream.current?.removeTrack(screen)}
    setSharing(false);setCamOn(false);attachRef.current?.()
  }
  async function shareScreen(){
   if(sharing){stopScreen();return}
   try{
    const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false})
    if(!mediaAllowed.current){stream.getTracks().forEach(t=>t.stop());return}
    const track=stream.getVideoTracks()[0]
    if(!localStream.current)localStream.current=new MediaStream()
    for(const t of localStream.current.getVideoTracks()){localStream.current.removeTrack(t);t.stop()}
    localStream.current.addTrack(track);track.onended=stopScreen
    if(localVideo.current)localVideo.current.srcObject=localStream.current
    setSharing(true);setCamOn(true);setMediaError(null);attachRef.current?.()
   }catch{setMediaError('Screen sharing was cancelled or is unavailable. Choose a tab or slide window to share.')}
  }
  const toggleCamera = async () => {
    if (camOn) {
      localStream.current?.getVideoTracks().forEach((track) => {
        track.enabled = false;
      });
      setCamOn(false);
      attachRef.current?.();
      return;
    }
    try {
      let track = localStream.current?.getVideoTracks()[0];
      if (!track) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 360 } } });
        if(!mediaAllowed.current){stream.getTracks().forEach(track=>track.stop());return;}
        track = stream.getVideoTracks()[0];
        if (localStream.current) localStream.current.addTrack(track);
        else localStream.current = stream;
      }
      track.enabled = true;
      if (localVideo.current) localVideo.current.srcObject = localStream.current;
      setCamOn(true);
      setMediaError(null);
      attachRef.current?.();
    } catch {
      setMediaError("The camera could not be started. Check that the browser may use it on this site.");
    }
  };

  const sendChat = async (event: FormEvent) => {
    event.preventDefault();
    const body = chatDraft.trim();
    if (!body) return;
    setChatDraft("");
    const { error } = await supabase.from("session_messages").insert({ session_id: id, body });
    if (error) setMediaError(friendlyError(error));
  };
  const askQuestion = async (event: FormEvent) => {
    event.preventDefault();
    const body = questionDraft.trim();
    if (body.length < 3) return;
    setQuestionDraft("");
    const { error } = await supabase.from("session_questions").insert({ session_id: id, body });
    if (error) setMediaError(friendlyError(error));
  };
  const raiseHand = async () => {
    const next = !handRaised;
    const { error } = await supabase.rpc("set_hand_raised", { p_session_id: id, p_raised: next });
    if (!error) setHand(next);
  };
  const setStatus = async (status: "live" | "ended") => {
    if (status === "ended" && !confirmed("End this session for everyone?")) return;
    const { error } = await supabase.rpc("set_session_status", { p_session_id: id, p_status: status });
    if (error) setMediaError(friendlyError(error));
    else setInfo((current) => (current ? { ...current, status } : current));
  };
  const answerQuestion = async (question: Question) => {
    const { error } = await supabase.rpc("set_question_status", { p_question_id: question.id, p_status: question.status === "answered" ? "open" : "answered" });
    if (!error) setQuestions((current) => current.map((item) => (item.id === question.id ? { ...item, status: item.status === "answered" ? "open" : "answered" } : item)));
  };

  const back = area === "student" ? { to: routes.classes, label: "Back to live classes" } : { to: "/instructor/sessions", label: "Back to sessions" };
  if(closed)return <AppShell area={area} title={info?.title??"Classroom"} back={back}>
    <Notice tone="info" title="This session has ended">The classroom is closed. Your camera and microphone have been disconnected.</Notice>
    <Link to={back.to} className="btn btn--primary btn--md">{back.label}</Link>
    {messages.length>0 && <section><h2>Class chat</h2>{messages.map(m=><p key={m.id}>{m.body}</p>)}</section>}
    {questions.length>0 && <section><h2>Questions</h2>{questions.map(q=><p key={q.id}>{q.body}</p>)}</section>}
  </AppShell>;
  const chartDatasetId = typeof info?.chart_state?.dataset_id === "string" ? (info.chart_state.dataset_id as string) : null;

  return (
    <AppShell area={area} title={info?.title ?? "Live session"} description={info ? `${dateTime(info.starts_at)} · ${duration(info.duration_minutes)}${info.room_kind === "trading" ? " · Live trading room" : ""}` : undefined} back={back}>
      {joining && !failure ? <Loading label="Joining the room…" /> : null}
      {failure ? (
        <div className="card"><div className="card__body">
          <Notice tone="warning" title="You are not in the room">{failure}</Notice>
          <p className="muted small" style={{ marginTop: 8 }}>A room opens 15 minutes before its start time. If it is full, the host has to make room before anyone else can join.</p>
          <Link to={back.to} className="btn btn--secondary" style={{ marginTop: 12 }}>{back.label}</Link>
        </div></div>
      ) : null}
      {failure ? null : (
        <div className="stack stack--lg">

          {chartDatasetId ? <SharedChart datasetId={chartDatasetId} symbol={info?.chart_symbol ?? null} /> : null}
          {mediaError ? <Notice tone="danger">{mediaError}</Notice> : null}
          <div className="room">
            <div className="stack">
              <div className="room__stage">
                <div className="tile">
                  <video style={sharing?{transform:"none",objectFit:"contain"}:undefined} ref={localVideo} muted autoPlay playsInline />
                  {!camOn ? <Avatar name={myName} size="lg" /> : null}
                  <span className="tile__name">{myName} (you){micOn ? null : " · mic off"}</span>
                </div>
                {Object.entries(peers).map(([peer, view]) => (
                  <div key={peer} className="tile">
                    <video autoPlay playsInline ref={(element) => { if (element && view.stream && element.srcObject !== view.stream) element.srcObject = view.stream; }} />
                    {view.stream ? null : <Avatar name={view.name} size="lg" />}
                    <span className="tile__name">{view.name} · {view.state||"connecting"}{hands.includes(peer)?" · Hand raised":""}</span>
                  </div>
                ))}
              </div>
              {isHost && info?.status==="live" && <div className="host-tips" aria-live="polite">
                <strong>Class is live.</strong> {!micOn && "Select Microphone off to speak. "}{!camOn && "Select Camera off to show your video. "}{(!micOn||!camOn) && "Allow access when your browser asks. "}Open the questions tab to read student questions. Leave keeps the class open. End session closes it for everyone.
              </div>}
              <div className="card card--pad-sm room__toolbar cluster cluster--between">
                <div className="cluster">
                  <Button variant={micOn ? "primary" : "secondary"} size="sm" onClick={toggleMic} icon={micOn ? <Mic size={16} aria-hidden /> : <MicOff size={16} aria-hidden />}>{micOn ? "Microphone on" : "Microphone off"}</Button>
                  {isHost&&typeof navigator.mediaDevices?.getDisplayMedia==="function"&&<Button size="sm" onClick={shareScreen}>{sharing?'Stop sharing':'Share screen or slides'}</Button>}
                  <Button disabled={sharing} variant={camOn ? "primary" : "secondary"} size="sm" onClick={toggleCamera} icon={camOn ? <Video size={16} aria-hidden /> : <VideoOff size={16} aria-hidden />}>{camOn ? "Camera on" : "Camera off"}</Button>
                  <Button variant={handRaised ? "gold" : "secondary"} size="sm" onClick={raiseHand} icon={<Hand size={16} aria-hidden />}>{handRaised ? "Hand raised" : "Raise hand"}</Button>
                </div>
                <div className="cluster">
                  {isHost && info ? (
                    info.status === "scheduled" ? <Button variant="gold" size="sm" onClick={() => setStatus("live")} icon={<Play size={16} aria-hidden />}>Start live</Button>
                      : info.status === "live" ? <Button variant="danger" size="sm" onClick={() => setStatus("ended")} icon={<Square size={16} aria-hidden />}>End session</Button> : null
                  ) : null}
                  <Link to={back.to} className="btn btn--secondary btn--sm" ><PhoneOff size={16} aria-hidden /> Leave</Link>
                </div>
              </div>
              <p className="muted small">{Object.keys(peers).length === 0 ? "You are the only one here so far. Others appear as they join." : `${Object.keys(peers).length} other ${Object.keys(peers).length === 1 ? "person" : "people"} in the room.`} Audio and video go directly between browsers, so a restrictive network can block them; the chat always works.</p>
            </div>

            <div className="room__panel">
              <Tabs
                tabs={[{ id: "chat", label: "Chat", count: messages.length }, { id: "questions", label: "Questions", count: questions.filter((item) => item.status === "open").length }]}
                active={tab}
                onChange={(next) => setTab(next as "chat" | "questions")}
              />
              {tab === "chat" ? (
                <>
                  <div className="room__messages" aria-live="polite">
                    {messages.length === 0 ? <p className="muted small">No messages yet.</p> : null}
                    {messages.map((message) => (
                      <div key={message.id} className={`message${message.sender_id === me ? " message--mine" : ""}`}>
                        <Avatar name={message.sender_id === me ? myName : peers[message.sender_id]?.name ?? "P"} size="sm" />
                        <div>
                          <div className="message__author">{message.sender_id === me ? "You" : peers[message.sender_id]?.name ?? "Participant"} · {relative(message.created_at)}</div>
                          <div className="message__body">{message.body}</div>
                          {isHost&&message.body!=="[removed by the host]"&&<button type="button" className="link-btn" onClick={async()=>{
                           if(!window.confirm("Remove this message for everyone?"))return
                           const {error}=await supabase.rpc("remove_session_message",{p_message_id:message.id})
                           if(error)setMediaError(friendlyError(error))
                           else setMessages(old=>old.map(m=>m.id===message.id?{...m,body:"[removed by the host]"}:m))
                          }}>Remove message</button>}
                        </div>
                      </div>
                    ))}
                  </div>
                  <form className="room__compose" onSubmit={sendChat}>
                    <Input value={chatDraft} onChange={(event) => setChatDraft(event.target.value)} maxLength={2000} placeholder="Write to the room…" aria-label="Message" />
                    <Button type="submit" size="sm" variant="primary" icon={<Send size={16} aria-hidden />} disabled={!chatDraft.trim()}>Send</Button>
                  </form>
                </>
              ) : (
                <>
                  <div className="room__messages">
                    {questions.length === 0 ? <p className="muted small">No questions yet. Ask one, and the host works through them.</p> : null}
                    {questions.map((question) => (
                      <div key={question.id} className="message">
                        <Avatar name={question.student_id === me ? myName : peers[question.student_id]?.name ?? "P"} size="sm" />
                        <div>
                          <div className="message__author">{question.student_id === me ? "You" : peers[question.student_id]?.name ?? "Participant"} · {relative(question.created_at)}{question.status === "answered" ? " · answered" : ""}</div>
                          <div className="message__body">{question.body}</div>
                          {isHost ? <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 6 }} onClick={() => answerQuestion(question)}>{question.status === "answered" ? "Reopen" : "Mark answered"}</button> : null}
                        </div>
                      </div>
                    ))}
                  </div>
                  <form className="room__compose" onSubmit={askQuestion}>
                    <Input value={questionDraft} onChange={(event) => setQuestionDraft(event.target.value)} maxLength={1000} placeholder="Ask a question…" aria-label="Question" />
                    <Button type="submit" size="sm" variant="primary" icon={<Send size={16} aria-hidden />} disabled={questionDraft.trim().length < 3}>Ask</Button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

/** The chart the host is sharing, drawn from the dataset it points to and labelled as that dataset is. */
function SharedChart({ datasetId, symbol }: { datasetId: string; symbol: string | null }) {
  const [dataset, setDataset] = useState<{ title: string; symbol: string; currency: string; data_type: string; as_of: string | null; source_name: string; prices: PricePoint[] } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    supabase.from("market_datasets").select("title,symbol,currency,data_type,as_of,source_name,prices").eq("id", datasetId).maybeSingle().then(({ data, error }) => {
      if (!alive) return;
      if (error) setFailure(friendlyError(error));
      else setDataset(data as typeof dataset);
    });
    return () => {
      alive = false;
    };
  }, [datasetId]);
  if (failure) return <Notice tone="danger">{failure}</Notice>;
  if (!dataset) return <Loading label="Loading the shared chart…" />;
  return (
    <div className="card chart-card">
      <div className="card__body" style={{ paddingBottom: 0 }}>
        <div className="cluster cluster--between">
          <div>
            <h2 className="card__title" style={{ fontSize: "var(--text-lg)" }}>{symbol ?? dataset.symbol} · {dataset.title}</h2>
            <p className="card__desc">Shared by the host · {dataset.data_type === "simulated" ? "simulated practice data" : `${dataset.data_type} data as of ${dataset.as_of ?? "unknown"}`} · source: {dataset.source_name || "not stated"}</p>
          </div>
        </div>
      </div>
      <div className="card__body" style={{ paddingTop: 8 }}>
        <CandleChart prices={dataset.prices} label={`${dataset.symbol} ${dataset.data_type} prices`} />
      </div>
    </div>
  );
}



