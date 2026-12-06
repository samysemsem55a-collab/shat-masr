import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Mic, 
  MicOff, 
  Video, 
  VideoOff, 
  Hand, 
  Crown, 
  LogOut, 
  Radio, 
  ChevronDown, 
  ChevronUp, 
  VolumeX, 
  UserPlus, 
  Check, 
  X as XIcon,
  Shield,
  Users,
  Wifi
} from 'lucide-react';
import { SpeakerSeat, User, Room } from '../types/chat';
import { sounds } from '../utils/soundEffects';
import { getDefaultAvatarForGender, isLegacyDicebearAvatar } from '../data/seedData';
import { realtimeSocket } from '../services/realtimeSocket';
import { toast } from '../utils/appToast';

interface VoiceStageProps {
  room: Room;
  currentUser: User;
  activeUsersCount?: number;
  onUpdateSpeakers: (newSpeakers: SpeakerSeat[]) => void;
  onSendSystemMessage: (content: string) => void;
  onOpenOnlineUsers: () => void;
  onOpenUserProfile: (user: User) => void;
  onKickFromRoom?: (userId: string, userName: string) => void;
  onCloseVoiceRoom?: () => void;
}

export const VoiceStage: React.FC<VoiceStageProps> = ({
  room,
  currentUser,
  activeUsersCount,
  onUpdateSpeakers,
  onSendSystemMessage,
  onOpenOnlineUsers,
  onOpenUserProfile,
  onKickFromRoom,
  onCloseVoiceRoom,
}) => {
  const [speakers, setSpeakers] = useState<SpeakerSeat[]>(room.speakers || []);
  const [isMicOn, setIsMicOn] = useState<boolean>(true);
  const [isVideoOn, setIsVideoOn] = useState<boolean>(false);
  const [handRaised, setHandRaised] = useState<boolean>(false);
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [isVoiceChatActive, setIsVoiceChatActive] = useState<boolean>(room.isVoiceActive !== false);
  const [isLiveBroadcasting, setIsLiveBroadcasting] = useState<boolean>(room.isLiveBroadcasting !== false);
  const [speakingMap, setSpeakingMap] = useState<Record<string, boolean>>({});
  const [isHostControlsOpen, setIsHostControlsOpen] = useState<boolean>(false);
  const [isReconnectingVoice, setIsReconnectingVoice] = useState<boolean>(false);
  const [allowRaiseHand, setAllowRaiseHand] = useState<boolean>(true);

  // Real microphone & WebRTC peer refs
  const localStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSpeakingRef = useRef<boolean>(false);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  
  // Pending mic/camera requests from listeners (starts empty, real users only)
  const [micRequests, setMicRequests] = useState<{ id: string; user: User; type?: 'mic' | 'camera' }[]>([]);

  // Host control strictly for the user who created the room or admin/owner
  const isHost = Boolean(
    (room.ownerId && room.ownerId === currentUser.id) ||
    (room.hostId && room.hostId === currentUser.id) ||
    currentUser.role === 'owner' ||
    currentUser.role === 'admin' ||
    currentUser.role === 'super_admin' ||
    (room.moderators || []).includes(currentUser.id)
  );
  const mySeat = speakers.find(s => s.user?.id === currentUser.id);
  const mySeatRef = useRef(mySeat);
  mySeatRef.current = mySeat;

  const [selectedSeatAction, setSelectedSeatAction] = useState<SpeakerSeat | null>(null);
  const [stageNotice, setStageNotice] = useState<string | null>(null);

  const stopLocalMediaResources = useCallback(() => {
    if (analyserTimerRef.current) {
      clearInterval(analyserTimerRef.current);
      analyserTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      localStreamRef.current = null;
    }
    if (lastSpeakingRef.current) {
      lastSpeakingRef.current = false;
      realtimeSocket.sendLiveAudioSpeaking(room.id, currentUser.id, false);
    }
    setSpeakingMap((prev) => ({ ...prev, [currentUser.id]: false }));
  }, [room.id, currentUser.id]);

  const cleanupAllAudio = useCallback(() => {
    stopLocalMediaResources();
    peersRef.current.forEach((pc) => {
      try { pc.close(); } catch {}
    });
    peersRef.current.clear();
    audioElsRef.current.forEach((el) => {
      try {
        el.pause();
        el.srcObject = null;
      } catch {}
    });
    audioElsRef.current.clear();
  }, [stopLocalMediaResources]);

  const createPeer = useCallback((peerId: string) => {
    const existing = peersRef.current.get(peerId);
    if (existing && existing.connectionState !== 'closed') return existing;
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        realtimeSocket.sendLiveAudioSignal(room.id, peerId, {
          kind: 'ice',
          fromUserId: currentUser.id,
          candidate: ev.candidate,
        });
      }
    };
    pc.ontrack = (ev) => {
      const remoteStream = ev.streams[0] || new MediaStream([ev.track]);
      let audioEl = audioElsRef.current.get(peerId);
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.setAttribute('playsinline', 'true');
        audioElsRef.current.set(peerId, audioEl);
      }
      audioEl.srcObject = remoteStream;
      audioEl.play().catch(() => {});
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        setIsReconnectingVoice(true);
        try {
          if (typeof pc.restartIce === 'function') pc.restartIce();
        } catch {}
        if (localStreamRef.current) {
          realtimeSocket.sendLiveAudioSignal(room.id, peerId, {
            kind: 'speaker-ready',
            fromUserId: currentUser.id,
          });
        } else {
          realtimeSocket.sendLiveAudioSignal(room.id, peerId, {
            kind: 'listener-hello',
            fromUserId: currentUser.id,
          });
        }
      } else if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        setIsReconnectingVoice(false);
      }
    };
    peersRef.current.set(peerId, pc);
    return pc;
  }, [room.id, currentUser.id]);

  const acquireLocalAudioStream = useCallback(async (): Promise<MediaStream | null> => {
    if (localStreamRef.current && localStreamRef.current.getAudioTracks().some((t) => t.readyState === 'live')) {
      return localStreamRef.current;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast.error('المتصفح لا يدعم تشغيل الميكروفون المباشر 🎙️');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      localStreamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);
        analyserTimerRef.current = setInterval(() => {
          if (!localStreamRef.current) return;
          const track = localStreamRef.current.getAudioTracks()[0];
          const mutedTrack = !track || !track.enabled;
          let speakingNow = false;
          if (!mutedTrack) {
            analyser.getByteFrequencyData(bins);
            const avg = bins.reduce((a, b) => a + b, 0) / Math.max(1, bins.length);
            speakingNow = avg > 14;
          }
          if (speakingNow !== lastSpeakingRef.current) {
            lastSpeakingRef.current = speakingNow;
            realtimeSocket.sendLiveAudioSpeaking(room.id, currentUser.id, speakingNow);
            setSpeakingMap((prev) => ({ ...prev, [currentUser.id]: speakingNow }));
          }
        }, 180);
      }

      realtimeSocket.sendLiveAudioSignal(room.id, undefined, {
        kind: 'speaker-ready',
        fromUserId: currentUser.id,
      });
      return stream;
    } catch {
      toast.error('تعذر الوصول إلى الميكروفون — يرجى السماح بصلاحية المايك أولاً 🎙️');
      return null;
    }
  }, [room.id, currentUser.id]);

  useEffect(() => {
    const unsubSpeakers = realtimeSocket.subscribeToLiveAudioSpeakers(room.id, (nextSpeakers) => {
      if (Array.isArray(nextSpeakers) && nextSpeakers.length > 0) {
        setSpeakers(nextSpeakers);
      }
    });
    const unsubSpeaking = realtimeSocket.subscribeToLiveAudioSpeaking(room.id, ({ userId, speaking }) => {
      if (!userId) return;
      setSpeakingMap((prev) => ({ ...prev, [userId]: Boolean(speaking) }));
    });
    const unsubSignals = realtimeSocket.subscribeToLiveAudioSignal(room.id, async (signal) => {
      if (!signal || !signal.fromUserId || signal.fromUserId === currentUser.id) return;
      const fromId = String(signal.fromUserId);
      try {
        if (signal.kind === 'speaker-ready') {
          realtimeSocket.sendLiveAudioSignal(room.id, fromId, {
            kind: 'listener-hello',
            fromUserId: currentUser.id,
          });
        } else if (signal.kind === 'listener-hello' && localStreamRef.current) {
          const oldPc = peersRef.current.get(fromId);
          if (oldPc) {
            try { oldPc.close(); } catch {}
            peersRef.current.delete(fromId);
          }
          const pc = createPeer(fromId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          realtimeSocket.sendLiveAudioSignal(room.id, fromId, {
            kind: 'offer',
            fromUserId: currentUser.id,
            sdp: offer,
          });
        } else if (signal.kind === 'offer' && signal.sdp) {
          const pc = createPeer(fromId);
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          realtimeSocket.sendLiveAudioSignal(room.id, fromId, {
            kind: 'answer',
            fromUserId: currentUser.id,
            sdp: answer,
          });
        } else if (signal.kind === 'answer' && signal.sdp) {
          const pc = peersRef.current.get(fromId);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          }
        } else if (signal.kind === 'ice' && signal.candidate) {
          const pc = peersRef.current.get(fromId);
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          }
        }
      } catch {}
    });

    const handleOnlineReconnect = () => {
      setIsReconnectingVoice(true);
      if (mySeatRef.current && localStreamRef.current) {
        realtimeSocket.sendLiveAudioSignal(room.id, undefined, {
          kind: 'speaker-ready',
          fromUserId: currentUser.id,
        });
      } else {
        realtimeSocket.sendLiveAudioSignal(room.id, undefined, {
          kind: 'listener-hello',
          fromUserId: currentUser.id,
        });
      }
      setTimeout(() => setIsReconnectingVoice(false), 1800);
    };
    const handleOfflineDrop = () => setIsReconnectingVoice(true);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnlineReconnect);
      window.addEventListener('offline', handleOfflineDrop);
    }

    return () => {
      unsubSpeakers();
      unsubSpeaking();
      unsubSignals();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnlineReconnect);
        window.removeEventListener('offline', handleOfflineDrop);
      }
      cleanupAllAudio();
    };
  }, [room.id, currentUser.id, createPeer, cleanupAllAudio]);

  useEffect(() => {
    if (room.speakers && room.speakers.length > 0) {
      setSpeakers(room.speakers);
    } else {
      const isRoomCreator = Boolean(room.ownerId && room.ownerId === currentUser.id);
      const defaultSeats: SpeakerSeat[] = Array.from({ length: 6 }, (_, idx) => ({
        seatId: idx + 1,
        user: (idx === 0 && isRoomCreator) ? currentUser : null,
        isMuted: false,
        isTalking: false,
        isVideo: false,
      }));
      setSpeakers(defaultSeats);
    }
  }, [room.id]);

  // Sync mute state on local track if mySeat changes externally (e.g. muted/kicked by host)
  useEffect(() => {
    if (!mySeat && localStreamRef.current) {
      stopLocalMediaResources();
    } else if (mySeat && localStreamRef.current) {
      const shouldEnable = !mySeat.isMuted && isMicOn;
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = shouldEnable;
      });
    }
  }, [mySeat, isMicOn, stopLocalMediaResources]);

  const handleTakeSeat = async (seatId: number) => {
    const existing = speakers.find(s => s.seatId === seatId);
    if (existing?.user) return;

    if (!isHost) {
      handleRaiseHand();
      return;
    }

    const stream = await acquireLocalAudioStream();
    if (!stream) return;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = isMicOn;
    });

    sounds.playMicToggle(true);
    const updated = speakers.map(s => {
      if (s.user?.id === currentUser.id) {
        return { ...s, user: null, isMuted: true, isTalking: false, isVideo: false };
      }
      if (s.seatId === seatId) {
        return { ...s, user: currentUser, isMuted: !isMicOn, isTalking: false, isVideo: isVideoOn };
      }
      return s;
    });
    setSpeakers(updated);
    onUpdateSpeakers(updated);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, updated);
    setHandRaised(false);
    onSendSystemMessage(`🎤 صعد المضيف ${currentUser.name} على منصة التحدث في المقعد #${seatId}`);
  };

  const handleHostMuteSpeaker = (seatId: number) => {
    if (!isHost) return;
    const targetSeat = speakers.find(s => s.seatId === seatId);
    if (!targetSeat?.user) return;

    const newMuted = !targetSeat.isMuted;
    const updated = speakers.map(s => {
      if (s.seatId === seatId) {
        return { ...s, isMuted: newMuted, isTalking: false };
      }
      return s;
    });
    setSpeakers(updated);
    onUpdateSpeakers(updated);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, updated);
    setSelectedSeatAction(null);
    onSendSystemMessage(`🔇 قام المضيف ${newMuted ? 'بكتم صوت' : 'بإلغاء كتم'} ${targetSeat.user.name}`);
  };

  const handleHostKickSpeaker = (seatId: number) => {
    if (!isHost) return;
    const targetSeat = speakers.find(s => s.seatId === seatId);
    if (!targetSeat?.user) return;

    const kickedUserName = targetSeat.user.name;
    const updated = speakers.map(s => {
      if (s.seatId === seatId) {
        return { ...s, user: null, isMuted: true, isTalking: false, isVideo: false };
      }
      return s;
    });
    setSpeakers(updated);
    onUpdateSpeakers(updated);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, updated);
    setSelectedSeatAction(null);
    onSendSystemMessage(`🚪 قام المضيف بإنزال ${kickedUserName} من المايك إلى الجمهور`);
  };

  const handleLeaveSeat = () => {
    stopLocalMediaResources();
    sounds.playMicToggle(false);
    const updated = speakers.map(s => {
      if (s.user?.id === currentUser.id) {
        return { ...s, user: null, isMuted: true, isTalking: false, isVideo: false };
      }
      return s;
    });
    setSpeakers(updated);
    onUpdateSpeakers(updated);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, updated);
    onSendSystemMessage(`غادر ${currentUser.name} المايك إلى الجمهور`);
  };

  const toggleMic = async () => {
    const nextState = !isMicOn;
    if (nextState && !localStreamRef.current) {
      const stream = await acquireLocalAudioStream();
      if (!stream) return;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = nextState;
      });
    }
    setIsMicOn(nextState);
    sounds.playMicToggle(nextState);
    const updated = speakers.map(s => {
      if (s.user?.id === currentUser.id) {
        return { ...s, isMuted: !nextState, isTalking: false };
      }
      return s;
    });
    setSpeakers(updated);
    onUpdateSpeakers(updated);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, updated);
  };

  const toggleVideo = async () => {
    const nextState = !isVideoOn;
    if (nextState && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
        camStream.getVideoTracks().forEach((track) => {
          localStreamRef.current?.addTrack(track);
        });
      } catch {
        toast.error('تعذر تشغيل الكاميرا — يرجى السماح بصلاحية الكاميرا أولاً 📹');
        return;
      }
    } else if (!nextState && localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((track) => {
        track.stop();
        localStreamRef.current?.removeTrack(track);
      });
    }
    setIsVideoOn(nextState);
    const updated = speakers.map(s => {
      if (s.user?.id === currentUser.id) {
        return { ...s, isVideo: nextState };
      }
      return s;
    });
    setSpeakers(updated);
    onUpdateSpeakers(updated);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, updated);
  };

  const handleRaiseHand = () => {
    setHandRaised(!handRaised);
    if (!handRaised) {
      sounds.playMessageSent();
      realtimeSocket.sendLiveAudioRaiseHand(room.id, currentUser.id, true);
      onSendSystemMessage(`✋ طلب ${currentUser.name} الصعود إلى المايك والتحدث في المجلس`);
      setMicRequests(prev => [
        ...prev.filter(r => r.user.id !== currentUser.id),
        { id: `req_${Date.now()}`, user: currentUser }
      ]);
    } else {
      realtimeSocket.sendLiveAudioRaiseHand(room.id, currentUser.id, false);
    }
  };

  const handleAcceptRequest = (req: { id: string; user: User }) => {
    const emptySeat = speakers.find(s => !s.user);
    if (!emptySeat) {
      setStageNotice('لا توجد مقاعد شاغرة حالياً!');
      setTimeout(() => setStageNotice(null), 3500);
      return;
    }

    sounds.playMicToggle(true);
    const updated = speakers.map(s => {
      if (s.seatId === emptySeat.seatId) {
        return { ...s, user: req.user, isMuted: false, isTalking: false, isVideo: false };
      }
      return s;
    });

    setSpeakers(updated);
    onUpdateSpeakers(updated);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, updated);
    setMicRequests(prev => prev.filter(r => r.id !== req.id));
    onSendSystemMessage(`✅ وافق المضيف على طلب ${req.user.name} وصعد إلى المقعد #${emptySeat.seatId}`);
  };

  const handleDeclineRequest = (reqId: string) => {
    setMicRequests(prev => prev.filter(r => r.id !== reqId));
  };

  if (!isVoiceChatActive) {
    return (
      <div className="bg-white border-b border-slate-200 px-3 py-1.5 flex items-center justify-between text-xs text-slate-600">
        <span className="flex items-center gap-1.5 text-[11px]">
          <VolumeX className="w-3.5 h-3.5 text-slate-400" />
          الدردشة الصوتية مغلقة حالياً (وضع كتابي فقط)
        </span>
        {isHost && (
          <button
            onClick={() => setIsVoiceChatActive(true)}
            className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold"
          >
            تفعيل الصوت (المضيف)
          </button>
        )}
      </div>
    );
  }

  const activeSpeakersCount = speakers.filter(s => s.user !== null).length;
  const listenersCount = Math.max(0, (activeUsersCount || 1) - activeSpeakersCount);

  return (
    <div className="bg-white/95 border-b border-slate-200 transition-all duration-300">
      
      {/* Collapsible Header Strip */}
      <div className="px-3 py-2 flex items-center justify-between border-b border-slate-200/80 bg-slate-50/80 gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-indigo-600" />
            مجلس الصوت ({activeSpeakersCount}/6)
          </span>
          <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-700 text-[10px] font-black inline-flex items-center gap-1">
            <Users className="w-3 h-3" />
            <span>{listenersCount} مستمع</span>
          </span>
          {isReconnectingVoice && (
            <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-black inline-flex items-center gap-1">
              <Wifi className="w-3 h-3 animate-pulse" />
              <span>جاري إعادة الاتصال...</span>
            </span>
          )}

          {isHost ? (
            <button
              type="button"
              onClick={() => setIsHostControlsOpen(true)}
              className="px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-[10px] font-black flex items-center gap-1 cursor-pointer transition"
              title="فتح صلاحيات المضيف"
            >
              <Shield className="w-3 h-3 text-amber-600" />
              <span>صلاحيات المضيف</span>
            </button>
          ) : (
            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[9.5px] font-medium flex items-center gap-1">
              <span>مستمع</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isHost ? (
            isLiveBroadcasting ? (
              <button
                onClick={() => {
                  setIsLiveBroadcasting(false);
                  sounds.playMicToggle(false);
                  onSendSystemMessage(`⏹️ قام المضيف ${currentUser.name} بإنهاء البث المباشر (إيقاف اللايف).`);
                }}
                className="px-2 py-0.5 rounded-lg bg-red-950/80 border border-red-500 text-red-300 text-[9.5px] font-black flex items-center gap-1 animate-pulse hover:bg-red-900"
                title="إنهاء اللايف"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                <span>لايف نشط 🔴</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  setIsLiveBroadcasting(true);
                  sounds.playCoinsReward();
                  onSendSystemMessage(`🔴 قام المضيف ${currentUser.name} بفتح اللايف وبدء البث الصوتي المباشر للمجلس!`);
                }}
                className="px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white text-[10px] font-black flex items-center gap-1 shadow-[0_0_10px_rgba(239,68,68,0.5)] animate-bounce"
                title="فتح اللايف للمستمعين"
              >
                <Radio className="w-3 h-3" />
                <span>فتح اللايف 🔴</span>
              </button>
            )
          ) : (
            isLiveBroadcasting ? (
              <span className="px-1.5 py-0.5 rounded-md bg-red-950/70 border border-red-500/50 text-red-300 text-[9px] font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping"></span>
                لايف مباشر
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-400 text-[9px] font-bold">
                في الانتظار ⏳
              </span>
            )
          )}

          {isHost && (
            <button
              onClick={onOpenOnlineUsers}
              className="px-2 py-0.5 rounded-lg bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 hover:text-white text-[10px] font-bold flex items-center gap-1"
              title="دعوة المتصلين للصعود إلى المايك"
            >
              <UserPlus className="w-3 h-3" />
              <span className="hidden xs:inline">دعوة متصلين</span>
            </button>
          )}

          {isHost && (
            <button
              onClick={() => setIsVoiceChatActive(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-200"
              title="التحويل للوضع الكتابي فقط"
            >
              <VolumeX className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 flex items-center gap-1 text-[10px] font-bold"
            title={isExpanded ? 'طي مجلس الصوت' : 'توسيع مجلس الصوت'}
          >
            {isExpanded ? (
              <>
                <span className="hidden sm:inline">إخفاء</span>
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <span className="hidden sm:inline">المجلس</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {stageNotice && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 text-center text-[11px] font-bold text-amber-800">
          {stageNotice}
        </div>
      )}

      {isHost && micRequests.length > 0 && isExpanded && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 flex items-center justify-between text-xs animate-in fade-in">
          <div className="flex items-center gap-1.5 text-amber-800 text-[11px] font-bold">
            <Hand className="w-3.5 h-3.5 animate-bounce text-amber-600" />
            <span>طلب صعود للمايك من {micRequests[0].user.name} ({micRequests[0].user.countryFlag})</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => handleAcceptRequest(micRequests[0])}
              className="px-2 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center gap-0.5"
            >
              <Check className="w-3 h-3" /> قبول
            </button>
            <button
              onClick={() => handleDeclineRequest(micRequests[0].id)}
              className="px-1.5 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-red-600 text-[10px]"
            >
              <XIcon className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {isExpanded && (
        <div className="p-2 sm:p-3 space-y-2.5 animate-in fade-in duration-200">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2">
            {speakers.slice(0, 6).map((seat) => {
              const user = seat.user;
              const isTalking = Boolean(user && !seat.isMuted && (speakingMap[user.id] ?? seat.isTalking));

              return (
                <div
                  key={seat.seatId}
                  onClick={() => {
                    if (user) {
                      if (isHost && user.id !== currentUser.id) {
                        setSelectedSeatAction(seat);
                      } else {
                        onOpenUserProfile(user);
                      }
                    } else {
                      handleTakeSeat(seat.seatId);
                    }
                  }}
                  className={`relative flex flex-col items-center justify-center p-1.5 sm:p-2 rounded-2xl cursor-pointer transition-all ${
                    user 
                      ? 'bg-slate-50 border border-slate-200 shadow-sm hover:border-indigo-300' 
                      : 'bg-slate-50/50 border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/30'
                  }`}
                >
                  <span className="absolute top-1 left-1.5 text-[9px] font-black text-slate-400">
                    #{seat.seatId}
                  </span>

                  <div className="relative my-0.5">
                    {user ? (
                      <div className="relative">
                        {isTalking && (
                          <span className="absolute -inset-1 rounded-full bg-emerald-500/30 animate-ping"></span>
                        )}

                        <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-full overflow-hidden border-2 bg-gradient-to-tr from-indigo-600 to-purple-500 flex items-center justify-center font-bold text-white text-xs shadow-sm ${
                          isTalking ? 'border-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.4)]' : 'border-white'
                        }`}>
                          {user.avatar ? (
                            <img 
                              src={user.avatar} 
                              alt="" 
                              className="w-full h-full object-cover" 
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span>{user.name.charAt(0)}</span>
                          )}
                        </div>

                        <div className={`absolute -bottom-1 -right-1 p-0.5 rounded-full border border-white text-[9px] ${
                          seat.isMuted ? 'bg-red-500 text-white' : 'bg-emerald-500 text-white'
                        }`}>
                          {seat.isMuted ? <MicOff className="w-2 h-2" /> : <Mic className="w-2 h-2" />}
                        </div>
                      </div>
                    ) : (
                      <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 hover:text-indigo-500">
                        <Mic className="w-3.5 h-3.5" />
                        <span className="text-[8px] font-bold">صعود</span>
                      </div>
                    )}
                  </div>

                  <div className="text-center w-full px-0.5">
                    {user ? (
                      <>
                        <p className="text-[10px] font-bold text-slate-800 truncate">
                          {user.name}
                        </p>
                        <p className="text-[9px] text-amber-600 font-semibold truncate">
                          {user.countryFlag} {seat.seatId === 1 ? 'المضيف' : user.vipBadge || 'عضو'}
                        </p>
                      </>
                    ) : (
                      <span className="text-[9px] text-slate-400">شاغر</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between bg-slate-50 rounded-xl px-2.5 py-1.5 border border-slate-200">
            {mySeat ? (
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={toggleMic}
                    className={`px-2.5 py-1 rounded-xl font-bold text-xs flex items-center gap-1 shadow-sm transition-all ${
                      isMicOn 
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white' 
                        : 'bg-red-600 hover:bg-red-500 text-white'
                    }`}
                  >
                    {isMicOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                    <span>{isMicOn ? 'المايك يعمل' : 'كتم'}</span>
                  </button>

                  <button
                    onClick={toggleVideo}
                    className={`p-1.5 rounded-xl text-xs font-bold ${
                      isVideoOn ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                    title="كاميرا"
                  >
                    {isVideoOn ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <button
                  onClick={handleLeaveSeat}
                  className="px-2.5 py-1 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-bold flex items-center gap-1"
                >
                  <LogOut className="w-3 h-3" />
                  <span>نزول للجمهور</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between w-full">
                <button
                  onClick={() => {
                    if (!allowRaiseHand && !isHost) {
                      toast.info('قام المضيف بإيقاف طلبات المايك حالياً ✋');
                      return;
                    }
                    handleRaiseHand();
                  }}
                  className={`px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    handRaised 
                      ? 'bg-amber-500 text-white font-black' 
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>{handRaised ? 'تم إرسال طلب التحدث ✋' : 'طلب الصعود للمايك'}</span>
                </button>

                <span className="text-[10px] text-slate-500">
                  {allowRaiseHand ? 'انقر على مقعد شاغر أو اطلب المايك' : 'الاستماع فقط مفعل'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {selectedSeatAction && selectedSeatAction.user && isHost && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="w-full max-w-xs bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 text-center space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="text-xs font-black text-amber-600 flex items-center gap-1">
                <Crown className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                تحكم المضيف بالمقعد #{selectedSeatAction.seatId}
              </span>
              <button 
                onClick={() => setSelectedSeatAction(null)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-right">
              <div className="w-10 h-10 rounded-full overflow-hidden border border-slate-200 shrink-0">
                <img 
                  src={
                    selectedSeatAction.user.avatar && !isLegacyDicebearAvatar(selectedSeatAction.user.avatar)
                      ? selectedSeatAction.user.avatar
                      : getDefaultAvatarForGender(selectedSeatAction.user.gender || 'male', selectedSeatAction.user.id)
                  } 
                  alt="" 
                  className="w-full h-full object-cover" 
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-xs text-slate-900 truncate">{selectedSeatAction.user.name}</div>
                <div className="text-[10px] text-amber-600 font-semibold">{selectedSeatAction.user.countryFlag} {selectedSeatAction.user.vipBadge || 'عضو في المايك'}</div>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <button
                onClick={() => handleHostMuteSpeaker(selectedSeatAction.seatId)}
                className={`w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  selectedSeatAction.isMuted
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                    : 'bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100'
                }`}
              >
                {selectedSeatAction.isMuted ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>{selectedSeatAction.isMuted ? 'إلغاء كتم مايك المتحدث' : 'كتم مايك المتحدث 🔇'}</span>
              </button>

              <button
                onClick={() => handleHostKickSpeaker(selectedSeatAction.seatId)}
                className="w-full py-2 px-3 rounded-xl bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>إنزال من المايك إلى الجمهور 🚪</span>
              </button>

              {onKickFromRoom && (
                <button
                  onClick={() => {
                    const u = selectedSeatAction.user!;
                    handleHostKickSpeaker(selectedSeatAction.seatId);
                    onKickFromRoom(u.id, u.name);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-rose-600 text-white hover:bg-rose-700 text-xs font-black flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <XIcon className="w-3.5 h-3.5" />
                  <span>طرد من الغرفة نهائياً</span>
                </button>
              )}

              <button
                onClick={() => {
                  const targetUser = selectedSeatAction.user;
                  setSelectedSeatAction(null);
                  if (targetUser) onOpenUserProfile(targetUser);
                }}
                className="w-full py-2 px-3 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold transition-colors"
              >
                عرض الملف الشخصي الكامل
              </button>
            </div>
          </div>
        </div>
      )}

      {isHostControlsOpen && isHost && (
        <div
          className="fixed inset-0 z-[210] flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4"
          dir="rtl"
          onClick={() => setIsHostControlsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-3xl shadow-2xl p-4 space-y-3 text-right max-h-[82vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h4 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-amber-600" />
                <span>صلاحيات المضيف</span>
              </h4>
              <button
                type="button"
                onClick={() => setIsHostControlsOpen(false)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setAllowRaiseHand((prev) => !prev)}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-black text-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span>طلبات الصعود للمايك (رفع اليد)</span>
                <span className={allowRaiseHand ? 'text-emerald-600' : 'text-rose-600'}>
                  {allowRaiseHand ? 'مفعل ✅' : 'متوقف 🚫'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const updated = speakers.map((s) =>
                    s.user && s.user.id !== currentUser.id ? { ...s, isMuted: true, isTalking: false } : s
                  );
                  setSpeakers(updated);
                  onUpdateSpeakers(updated);
                  realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, updated);
                  onSendSystemMessage(`🔇 قام المضيف ${currentUser.name} بكتم جميع المتحدثين`);
                  toast.info('تم كتم جميع المتحدثين');
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MicOff className="w-4 h-4" />
                <span>كتم جميع المتحدثين</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsVoiceChatActive(false);
                  setIsHostControlsOpen(false);
                  if (onCloseVoiceRoom) onCloseVoiceRoom();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <VolumeX className="w-4 h-4" />
                <span>{onCloseVoiceRoom ? 'إغلاق الغرفة الصوتية' : 'إيقاف البث الصوتي'}</span>
              </button>
            </div>

            {speakers.some((s) => s.user) && (
              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <p className="text-[11px] font-black text-slate-600">إدارة المتحدثين الحاليين:</p>
                {speakers
                  .filter((s) => s.user && s.user.id !== currentUser.id)
                  .map((s) => (
                    <div
                      key={s.seatId}
                      className="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-bold text-slate-900 truncate">
                        #{s.seatId} {s.user?.name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleHostMuteSpeaker(s.seatId)}
                          className="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-black cursor-pointer"
                        >
                          {s.isMuted ? 'فك كتم' : 'كتم'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHostKickSpeaker(s.seatId)}
                          className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-black cursor-pointer"
                        >
                          إنزال
                        </button>
                        {onKickFromRoom && (
                          <button
                            type="button"
                            onClick={() => {
                              handleHostKickSpeaker(s.seatId);
                              onKickFromRoom(s.user!.id, s.user!.name);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-black cursor-pointer"
                          >
                            طرد
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
