'use client';
import { useEffect, useRef, useState } from 'react';
import type { CallDTO, ChannelDTO, MessageDTO } from '@/lib/types';
import { Expand, Mic, MicOff, Phone, PhoneOff, Screen, Shrink, Video, VideoOff } from './Icons';
import type { ActiveCall, MediaState } from './useCall';
import { Avatar, convLabel, displayName, pad, type Lookup } from './util';

const fmtDur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
};
const fmtLength = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};

/* ---------- speaking indicator (one shared AudioContext) ---------- */
let audioCtx: AudioContext | null = null;
function useSpeaking(stream: MediaStream | null, enabled: boolean) {
  const [speaking, setSpeaking] = useState(false);
  const track = stream?.getAudioTracks()[0];
  useEffect(() => {
    if (!track || !enabled) { setSpeaking(false); return; }
    try {
      audioCtx ??= new AudioContext();
      const src = audioCtx.createMediaStreamSource(new MediaStream([track]));
      const an = audioCtx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      let on = false;
      const t = setInterval(() => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) ** 2;
        const loud = Math.sqrt(sum / buf.length) > 6;
        if (loud !== on) { on = loud; setSpeaking(loud); }
      }, 150);
      return () => { clearInterval(t); src.disconnect(); };
    } catch {
      return;
    }
  }, [track, enabled]);
  return speaking;
}

function Tile({ userId, stream, state, L, self, connecting }: { userId: string; stream: MediaStream; state: MediaState; L: Lookup; self?: boolean; connecting?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const showVideo = state.cam || state.screen;
  const speaking = useSpeaking(stream, state.mic && !connecting);
  const videoTrack = stream.getVideoTracks()[0];
  useEffect(() => {
    if (video.current) video.current.srcObject = showVideo && videoTrack ? new MediaStream([videoTrack]) : null;
  }, [showVideo, videoTrack]);
  useEffect(() => {
    if (audio.current && !self) audio.current.srcObject = stream;
  }, [stream, self]);
  const u = L.users.get(userId);
  return (
    <div className={`tile${speaking ? ' speaking' : ''}${state.screen ? ' screen' : ''}`}>
      <video ref={video} autoPlay playsInline muted className={showVideo ? '' : 'hidden'} style={self && !state.screen ? { transform: 'scaleX(-1)' } : undefined} />
      {!showVideo && <div className="tile-av"><Avatar user={u} size="lg" me={false} /></div>}
      {!self && <audio ref={audio} autoPlay />}
      <div className="tile-name">
        {!state.mic && <MicOff size={12} />}
        <span>{self ? 'You' : u?.first ?? 'Someone'}{state.screen ? ' · sharing screen' : ''}</span>
        {connecting && <span className="faint">· connecting…</span>}
      </div>
    </div>
  );
}

/** The call window: a small dock in the corner, or full screen when expanded. */
export function CallDock({ call, ch, L, onLeave, onMic, onCam, onScreen, onOpenChat }: {
  call: ActiveCall;
  ch?: ChannelDTO;
  L: Lookup;
  onLeave: () => void;
  onMic: () => void;
  onCam: () => void;
  onScreen: () => void;
  onOpenChat: () => void;
}) {
  const [big, setBig] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const count = call.peers.length + 1;
  const tiles = [
    <Tile key="me" userId={L.me} stream={call.local} state={call.me} L={L} self />,
    ...call.peers.map(p => <Tile key={p.key} userId={p.userId} stream={p.stream} state={p.state} L={L} connecting={p.connection !== 'connected'} />),
  ];
  return (
    <section className={`call-dock${big ? ' big' : ''}`} aria-label="Call">
      <div className="call-top">
        <span className="live-dot" />
        <button className="call-where" onClick={onOpenChat} title="Open this chat">{ch ? convLabel(ch, L) : 'Call'}</button>
        <span className="faint">{fmtDur(now - call.joinedAt)} · {count} {count === 1 ? 'person' : 'people'}</span>
        <button className="ib xs" onClick={() => setBig(b => !b)} aria-label={big ? 'Shrink call' : 'Expand call'} title={big ? 'Shrink' : 'Expand'}>{big ? <Shrink /> : <Expand />}</button>
      </div>
      <div className={`tiles n${Math.min(tiles.length, 6)}`}>{tiles}</div>
      {call.peers.length === 0 && <div className="call-wait">Waiting for others to join…</div>}
      <div className="call-controls">
        <button className={`cbtn${call.me.mic ? '' : ' off'}`} onClick={onMic} aria-pressed={!call.me.mic} aria-label={call.me.mic ? 'Mute' : 'Unmute'} title={call.me.mic ? 'Mute' : 'Unmute'} disabled={!call.micAvailable}>{call.me.mic ? <Mic size={18} /> : <MicOff />}</button>
        <button className={`cbtn${call.me.cam ? '' : ' off'}`} onClick={onCam} aria-pressed={call.me.cam} aria-label={call.me.cam ? 'Turn camera off' : 'Turn camera on'} title={call.me.cam ? 'Camera off' : 'Camera on'}>{call.me.cam ? <Video size={18} /> : <VideoOff />}</button>
        <button className={`cbtn${call.me.screen ? ' on' : ''}`} onClick={onScreen} aria-pressed={call.me.screen} aria-label={call.me.screen ? 'Stop sharing' : 'Share screen'} title={call.me.screen ? 'Stop sharing' : 'Share screen'}><Screen /></button>
        <button className="cbtn leave" onClick={onLeave} aria-label="Leave call" title="Leave call"><PhoneOff /></button>
      </div>
    </section>
  );
}

/** Shown when someone calls you in a DM or group. */
export function IncomingCall({ call, ch, L, onJoin, onDismiss }: { call: CallDTO; ch?: ChannelDTO; L: Lookup; onJoin: () => void; onDismiss: () => void }) {
  const caller = L.users.get(call.startedById);
  useEffect(() => {
    // A soft two-tone ring, for up to 30 seconds.
    let stop = false;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      const ring = (at: number) => {
        for (const [f, d] of [[880, 0], [660, 0.18]] as const) {
          const o = ctx!.createOscillator();
          const g = ctx!.createGain();
          o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, at + d);
          g.gain.exponentialRampToValueAtTime(0.08, at + d + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, at + d + 0.16);
          o.connect(g).connect(ctx!.destination);
          o.start(at + d);
          o.stop(at + d + 0.18);
        }
      };
      let i = 0;
      const tick = () => {
        if (stop || i++ > 10 || !ctx) return;
        ring(ctx.currentTime);
        setTimeout(tick, 2800);
      };
      tick();
    } catch {}
    const t = setTimeout(onDismiss, 30_000);
    return () => { stop = true; clearTimeout(t); void ctx?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.id]);
  return (
    <div className="incoming" role="alertdialog" aria-label="Incoming call">
      <Avatar user={caller} size="lg" />
      <div className="who">
        <strong>{caller?.name ?? 'Someone'}</strong>
        <span>is starting a{call.media === 'video' ? ' video' : 'n audio'} call{ch && ch.kind !== 'dm' ? ` in ${convLabel(ch, L)}` : ''}</span>
      </div>
      <button className="btn" onClick={onDismiss}>Not now</button>
      <button className="btn primary" onClick={onJoin}>{call.media === 'video' ? <Video /> : <Phone />} Join</button>
    </div>
  );
}

/** The chat message that announces a call: live with a Join button, or a summary once it's over. */
export function CallCard({ m, live, inThisCall, L, onJoin }: { m: MessageDTO; live?: CallDTO; inThisCall: boolean; L: Lookup; onJoin: (c: CallDTO) => void }) {
  const info = m.meta.call!;
  const I = info.media === 'video' ? Video : Phone;
  const kind = info.media === 'video' ? 'Video call' : 'Audio call';
  if (live) {
    return (
      <div className="callcard live">
        <span className="cc-ic"><I size={18} /></span>
        <div className="info">
          <div className="t">{kind} <span className="live-pill">Live</span></div>
          <div className="s">
            {live.participants.length ? (
              <span className="stack">{live.participants.slice(0, 5).map(u => <Avatar key={u} user={L.users.get(u)} size="xs" />)}</span>
            ) : null}
            {live.participants.length ? `${live.participants.length} in the call` : 'Starting…'}
          </div>
        </div>
        {inThisCall ? <span className="chip mini ok">You’re in this call</span> : <button className="btn primary small" onClick={() => onJoin(live)}>Join</button>}
      </div>
    );
  }
  const who = info.participants ?? [];
  return (
    <div className="callcard">
      <span className="cc-ic"><I size={18} /></span>
      <div className="info">
        <div className="t">{kind} ended</div>
        <div className="s">
          {info.endedAt ? fmtLength(info.endedAt - m.createdAt) : ''}
          {who.length ? ` · ${who.map(u => displayName(u, L)).join(', ')}` : ' · nobody joined'}
        </div>
      </div>
    </div>
  );
}

/** Header buttons: start an audio or video call, or join the one going on. */
export function CallButtons({ live, inCall, joining, onStart, onJoin }: { live?: CallDTO; inCall: boolean; joining: boolean; onStart: (media: 'audio' | 'video') => void; onJoin: (c: CallDTO) => void }) {
  if (live) {
    if (inCall) return <span className="chip ok"><span className="live-dot" /> In call</span>;
    return <button className="btn join" onClick={() => onJoin(live)} disabled={joining}><span className="live-dot" />{joining ? 'Joining…' : `Join call · ${live.participants.length}`}</button>;
  }
  return (
    <>
      <button className="ib sm bordered" onClick={() => onStart('audio')} disabled={joining} aria-label="Start audio call" title="Start audio call"><Phone /></button>
      <button className="ib sm bordered" onClick={() => onStart('video')} disabled={joining} aria-label="Start video call" title="Start video call"><Video /></button>
    </>
  );
}
