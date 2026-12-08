'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallDTO, CallMedia, RtcSignal, StreamEvent } from '@/lib/types';
import { api } from './util';

/*
 * Browser side of calls: one RTCPeerConnection per other person (full mesh).
 * - Whoever joins sends an offer to everyone already in the call; they answer.
 * - Every connection carries one audio and one video slot from the start, so turning the
 *   camera on/off or sharing the screen just swaps the track (no renegotiation).
 * - mic/cam/screen state is sent over the same signalling channel so tiles show the right thing.
 */

export type MediaState = { mic: boolean; cam: boolean; screen: boolean };
export type PeerView = { key: string; userId: string; stream: MediaStream; state: MediaState; connection: RTCPeerConnectionState };
export type ActiveCall = {
  id: string;
  channelId: string;
  media: CallMedia;
  joinedAt: number;
  local: MediaStream; // what we show in our own tile (camera or screen)
  me: MediaState;
  peers: PeerView[];
  micAvailable: boolean;
};

type Peer = {
  key: string;
  userId: string;
  tabId: string;
  pc: RTCPeerConnection;
  stream: MediaStream;
  state: MediaState;
  pendingIce: RTCIceCandidateInit[];
  makingOffer: boolean;
};

const newTabId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

export function useCall(meId: string, opts: { onNotice: (text: string, err?: boolean) => void }) {
  const [call, setCall] = useState<ActiveCall | null>(null);
  const [joining, setJoining] = useState(false);
  const tabId = useRef(newTabId());
  const cur = useRef<{ id: string; channelId: string; media: CallMedia; joinedAt: number; ice: RTCIceServer[] } | null>(null);
  const peers = useRef(new Map<string, Peer>());
  const mic = useRef<MediaStreamTrack | null>(null);
  const cam = useRef<MediaStreamTrack | null>(null);
  const screen = useRef<MediaStreamTrack | null>(null);
  const me = useRef<MediaState>({ mic: false, cam: false, screen: false });
  const heartbeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const notice = useRef(opts.onNotice);
  notice.current = opts.onNotice;

  /* ---------- render snapshot ---------- */
  const render = useCallback(() => {
    const c = cur.current;
    if (!c) return setCall(null);
    const shown = screen.current ?? cam.current;
    setCall({
      id: c.id,
      channelId: c.channelId,
      media: c.media,
      joinedAt: c.joinedAt,
      local: new MediaStream(shown ? [shown] : []),
      me: { ...me.current },
      micAvailable: !!mic.current,
      peers: [...peers.current.values()].map(p => ({ key: p.key, userId: p.userId, stream: p.stream, state: p.state, connection: p.pc.connectionState })),
    });
  }, []);

  /* ---------- signalling ---------- */
  const signal = useCallback((p: Pick<Peer, 'userId' | 'tabId'>, s: RtcSignal) => {
    const c = cur.current;
    if (!c) return;
    void api(`/api/calls/${c.id}/signal`, { method: 'POST', json: { fromTab: tabId.current, toUser: p.userId, toTab: p.tabId, signal: s } }).catch(() => {});
  }, []);

  const sendState = useCallback((p?: Peer) => {
    const s: RtcSignal = { kind: 'state', ...me.current };
    if (p) signal(p, s);
    else for (const x of peers.current.values()) signal(x, s);
  }, [signal]);

  const videoTrack = () => screen.current ?? cam.current;
  const senderFor = (pc: RTCPeerConnection, kind: 'audio' | 'video') => pc.getTransceivers().find(t => t.receiver.track?.kind === kind)?.sender;

  const closePeer = useCallback((key: string) => {
    const p = peers.current.get(key);
    if (!p) return;
    p.pc.onicecandidate = p.pc.ontrack = p.pc.onconnectionstatechange = null;
    p.pc.close();
    peers.current.delete(key);
  }, []);

  const createPeer = useCallback((userId: string, peerTab: string, initiator: boolean) => {
    const c = cur.current!;
    const key = `${userId}:${peerTab}`;
    // Someone rejoining from a new tab replaces their old connection.
    for (const p of peers.current.values()) if (p.userId === userId && p.key !== key) closePeer(p.key);
    const pc = new RTCPeerConnection({ iceServers: c.ice });
    const peer: Peer = { key, userId, tabId: peerTab, pc, stream: new MediaStream(), state: { mic: true, cam: false, screen: false }, pendingIce: [], makingOffer: false };
    peers.current.set(key, peer);

    pc.onicecandidate = e => { if (e.candidate) signal(peer, { kind: 'ice', candidate: e.candidate.toJSON() }); };
    pc.ontrack = e => {
      if (!peer.stream.getTracks().includes(e.track)) peer.stream.addTrack(e.track);
      render();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && initiator) {
        pc.restartIce();
        void offer(peer, true);
      }
      render();
    };

    if (initiator) {
      const local = new MediaStream([mic.current, videoTrack()].filter((t): t is MediaStreamTrack => !!t));
      pc.addTransceiver(mic.current ?? 'audio', { direction: 'sendrecv', streams: [local] });
      pc.addTransceiver(videoTrack() ?? 'video', { direction: 'sendrecv', streams: [local] });
      void offer(peer);
    }
    render();
    return peer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closePeer, render, signal]);

  const offer = async (peer: Peer, iceRestart = false) => {
    try {
      peer.makingOffer = true;
      const o = await peer.pc.createOffer({ iceRestart });
      await peer.pc.setLocalDescription(o);
      signal(peer, { kind: 'offer', sdp: peer.pc.localDescription!.sdp });
    } catch {
      /* connection closed meanwhile */
    } finally {
      peer.makingOffer = false;
    }
  };

  const flushIce = async (p: Peer) => {
    for (const c of p.pendingIce.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
  };

  const onSignal = useCallback(async (e: Extract<StreamEvent, { type: 'rtc' }>) => {
    const c = cur.current;
    if (!c || e.callId !== c.id || e.toTab !== tabId.current) return;
    const key = `${e.fromUser}:${e.fromTab}`;
    const s = e.signal;
    let p = peers.current.get(key);

    if (s.kind === 'offer') {
      if (!p) p = createPeer(e.fromUser, e.fromTab, false);
      // Both sides offered at once: the "polite" side (lower id) backs off and takes the other offer.
      const collision = p.makingOffer || p.pc.signalingState !== 'stable';
      const polite = `${meId}:${tabId.current}` < key;
      if (collision && !polite) return;
      await p.pc.setRemoteDescription({ type: 'offer', sdp: s.sdp });
      for (const t of p.pc.getTransceivers()) {
        const kind = t.receiver.track?.kind;
        if (kind !== 'audio' && kind !== 'video') continue;
        t.direction = 'sendrecv';
        await t.sender.replaceTrack(kind === 'audio' ? mic.current : videoTrack()).catch(() => {});
      }
      await p.pc.setLocalDescription(await p.pc.createAnswer());
      signal(p, { kind: 'answer', sdp: p.pc.localDescription!.sdp });
      await flushIce(p);
      sendState(p);
      render();
      return;
    }
    if (!p) return;
    if (s.kind === 'answer') {
      if (p.pc.signalingState !== 'have-local-offer') return;
      await p.pc.setRemoteDescription({ type: 'answer', sdp: s.sdp });
      await flushIce(p);
      sendState(p);
    } else if (s.kind === 'ice') {
      if (p.pc.remoteDescription) await p.pc.addIceCandidate(s.candidate).catch(() => {});
      else p.pendingIce.push(s.candidate);
    } else if (s.kind === 'state') {
      p.state = { mic: s.mic, cam: s.cam, screen: s.screen };
      render();
    }
  }, [createPeer, meId, render, sendState, signal]);

  /* ---------- teardown ---------- */
  const cleanup = useCallback(() => {
    for (const k of [...peers.current.keys()]) closePeer(k);
    for (const t of [mic.current, cam.current, screen.current]) t?.stop();
    mic.current = cam.current = screen.current = null;
    me.current = { mic: false, cam: false, screen: false };
    if (heartbeat.current) clearInterval(heartbeat.current);
    heartbeat.current = null;
    cur.current = null;
    setCall(null);
  }, [closePeer]);

  const leave = useCallback(async () => {
    const c = cur.current;
    if (!c) return;
    cleanup();
    await api(`/api/calls/${c.id}/leave`, { method: 'POST', json: { tabId: tabId.current } }).catch(() => {});
  }, [cleanup]);

  /* ---------- joining ---------- */
  const join = useCallback(async (target: Pick<CallDTO, 'id' | 'channelId' | 'media'>) => {
    if (cur.current?.id === target.id || joining) return;
    if (cur.current) await leave();
    setJoining(true);
    try {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: target.media === 'video' ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false });
      } catch {
        if (target.media === 'video') {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
          notice.current(stream ? 'Camera unavailable — joined with audio only' : 'Microphone and camera unavailable — you can listen in', true);
        } else notice.current('Microphone unavailable — you can listen in', true);
      }
      mic.current = stream?.getAudioTracks()[0] ?? null;
      cam.current = stream?.getVideoTracks()[0] ?? null;
      me.current = { mic: !!mic.current, cam: !!cam.current, screen: false };

      const res = await api<{ call: CallDTO; peers: { userId: string; tabId: string }[]; iceServers: RTCIceServer[] }>(`/api/calls/${target.id}/join`, {
        method: 'POST',
        json: { tabId: tabId.current },
      });
      cur.current = { id: target.id, channelId: target.channelId, media: target.media, joinedAt: Date.now(), ice: res.iceServers };
      for (const p of res.peers) createPeer(p.userId, p.tabId, true);
      heartbeat.current = setInterval(() => {
        const c = cur.current;
        if (!c) return;
        api<{ inCall: boolean }>(`/api/calls/${c.id}/heartbeat`, { method: 'POST', json: { tabId: tabId.current } })
          .then(r => { if (!r.inCall && cur.current?.id === c.id) { cleanup(); notice.current('You were disconnected from the call', true); } })
          .catch(() => {});
      }, 15_000);
      render();
    } catch (e) {
      for (const t of [mic.current, cam.current]) t?.stop();
      mic.current = cam.current = null;
      cur.current = null;
      notice.current((e as Error).message || 'Couldn’t join the call', true);
    } finally {
      setJoining(false);
    }
  }, [cleanup, createPeer, joining, leave, render]);

  const start = useCallback(async (channelId: string, media: CallMedia) => {
    try {
      const { call: c, existing } = await api<{ call: CallDTO; existing: boolean }>(`/api/channels/${channelId}/calls`, { method: 'POST', json: { media } });
      if (existing) notice.current('A call is already going on here — joining it');
      await join(c);
    } catch (e) {
      notice.current((e as Error).message, true);
    }
  }, [join]);

  /* ---------- controls ---------- */
  const replaceVideo = useCallback(async () => {
    const t = videoTrack();
    for (const p of peers.current.values()) await senderFor(p.pc, 'video')?.replaceTrack(t).catch(() => {});
  }, []);

  const toggleMic = useCallback(() => {
    if (!mic.current) return notice.current('No microphone available', true);
    mic.current.enabled = !mic.current.enabled;
    me.current.mic = mic.current.enabled;
    sendState();
    render();
  }, [render, sendState]);

  const toggleCam = useCallback(async () => {
    if (cam.current) {
      cam.current.stop();
      cam.current = null;
      me.current.cam = false;
    } else {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
        cam.current = s.getVideoTracks()[0];
        me.current.cam = true;
      } catch {
        return notice.current('Camera unavailable — check your browser permissions', true);
      }
    }
    if (!screen.current) await replaceVideo();
    sendState();
    render();
  }, [render, replaceVideo, sendState]);

  const stopScreen = useCallback(async () => {
    screen.current?.stop();
    screen.current = null;
    me.current.screen = false;
    await replaceVideo();
    sendState();
    render();
  }, [render, replaceVideo, sendState]);

  const toggleScreen = useCallback(async () => {
    if (screen.current) return stopScreen();
    if (!navigator.mediaDevices?.getDisplayMedia) return notice.current('Screen sharing isn’t supported in this browser', true);
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screen.current = s.getVideoTracks()[0];
      screen.current.onended = () => { if (screen.current) void stopScreen(); };
      me.current.screen = true;
      await replaceVideo();
      sendState();
      render();
    } catch {
      /* picker cancelled */
    }
  }, [render, replaceVideo, sendState, stopScreen]);

  /* ---------- call events from the stream ---------- */
  const onCallEvent = useCallback((e: Extract<StreamEvent, { type: 'call' }>) => {
    const c = cur.current;
    if (!c || e.callId !== c.id) return;
    if (e.action === 'end') {
      cleanup();
      notice.current('Call ended');
    } else if (e.action === 'leave') {
      for (const p of [...peers.current.values()]) if (p.userId === e.userId && (!e.tabId || p.tabId === e.tabId)) closePeer(p.key);
      render();
    } else if (e.action === 'join' && e.userId === meId && e.tabId !== tabId.current) {
      cleanup();
      notice.current('You joined this call from another tab');
    }
  }, [cleanup, closePeer, meId, render]);

  // Tell the server when the tab closes, so others see you leave right away.
  useEffect(() => {
    const bye = () => {
      const c = cur.current;
      if (c) navigator.sendBeacon(`/api/calls/${c.id}/leave`, new Blob([JSON.stringify({ tabId: tabId.current })], { type: 'application/json' }));
    };
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, []);
  useEffect(() => () => cleanup(), [cleanup]);

  return { call, joining, start, join, leave, toggleMic, toggleCam, toggleScreen, onSignal, onCallEvent, tabId: tabId.current };
}
