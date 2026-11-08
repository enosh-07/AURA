import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAudioStore } from '../../stores/useAudioStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { apiClient, API_HOST } from '../../services/apiClient';
import { realtimeService, isSupabaseConfigured } from '../../services/supabaseClient';
import { Track } from '../../types/audio';
import {
  Users,
  Radio,
  Copy,
  Check,
  Crown,
  Volume2,
  MessageSquare,
  Wifi,
  WifiOff,
  Plus,
  Compass,
  Play,
  Share2,
  Sparkles,
  ChevronRight,
  Disc,
  LogIn,
  AlertCircle,
} from 'lucide-react';

interface Participant {
  id: string;
  name: string;
  avatar: string;
  role: 'host' | 'listener';
  ping: number;
}

interface ChatMessage {
  sender: string;
  text: string;
  time: string;
}

interface RoomSummary {
  id: string;
  name: string;
  hostName: string;
  participantCount: number;
  currentTrack?: {
    id: string;
    title: string;
    artist: string;
    artworkUrl: string;
  } | null;
}

export const SocialRoomView: React.FC = () => {
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const playTrack = useAudioStore((state) => state.playTrack);
  const currentTime = useAudioStore((state) => state.currentTime);
  const isPlaying = useAudioStore((state) => state.isPlaying);
  const allTracks = useLibraryStore((state) => state.allTracks);
  const user = useAuthStore((state) => state.user);

  const [activeRoomId, setActiveRoomId] = useState('AUR-404');
  const [roomName, setRoomName] = useState('AURA Main Listening Room');
  const [hostId, setHostId] = useState(user?.id || 'usr_local_host');
  const [copied, setCopied] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [availableRooms, setAvailableRooms] = useState<RoomSummary[]>([]);
  const [showRoomBrowser, setShowRoomBrowser] = useState(false);
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showJoinByCode, setShowJoinByCode] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [newRoomName, setNewRoomName] = useState('');
  const [chatInput, setChatInput] = useState('');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const isHost = user?.id === hostId || hostId === 'usr_local_host';

  const [participants, setParticipants] = useState<Participant[]>(() => [
    {
      id: user?.id || 'usr_local_host',
      name: user?.name ? `${user.name} (You)` : 'You (Host)',
      avatar: user?.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120',
      role: 'host',
      ping: 4,
    },
  ]);

  const socketRef = useRef<Socket | null>(null);

  // Fetch active rooms on mount
  useEffect(() => {
    const fetchRooms = async () => {
      try {
        const rooms = await apiClient.getRooms();
        if (rooms && rooms.length > 0) {
          setAvailableRooms(rooms);
        }
      } catch {
        // Fallback
      }
    };
    fetchRooms();
  }, []);

  // Connect & switch room (Supabase Realtime or Socket.IO fallback)
  useEffect(() => {
    const currentUserId = user?.id || 'usr_local_host';
    const currentUserName = user?.name || (isHost ? 'Room Host' : 'Listener');

    if (isSupabaseConfigured()) {
      setIsConnected(true);
      const cleanupSupabase = realtimeService.joinRoom(
        activeRoomId,
        {
          id: currentUserId,
          name: currentUserName,
          avatarUrl: user?.avatarUrl,
        },
        {
          onPlaybackSync: (sync: any) => {
            handleIncomingPlaybackSync(sync);
          },
          onChatMessage: (msg) => {
            setMessages((prev) => [
              ...prev,
              {
                sender: msg.userName || 'Room Member',
                text: msg.text,
                time: new Date(msg.timestamp || Date.now()).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              },
            ]);
          },
          onPresenceChange: (presenceList) => {
            if (Array.isArray(presenceList) && presenceList.length > 0) {
              setParticipants(
                presenceList.map((p) => ({
                  id: p.id,
                  name: p.name || 'Listener',
                  avatar: p.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120',
                  role: p.id === hostId ? 'host' : 'listener',
                  ping: Math.floor(Math.random() * 12) + 5,
                }))
              );
            }
          },
        }
      );

      return () => {
        cleanupSupabase();
      };
    }

    // Fallback: Socket.IO
    const socket = io(`${API_HOST}/ws`, {
      transports: ['websocket', 'polling'],
      timeout: 3000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setIsConnected(true);
      socket.emit('join_room', {
        roomId: activeRoomId,
        userId: currentUserId,
        userName: currentUserName,
      });
    });

    socket.on('room_state', (data: any) => {
      if (data) {
        if (data.name) setRoomName(data.name);
        if (data.hostId) setHostId(data.hostId);
        if (Array.isArray(data.participants) && data.participants.length > 0) {
          setParticipants(data.participants);
        }
        if (Array.isArray(data.messages) && data.messages.length > 0) {
          const mapped = data.messages.map((m: any) => ({
            sender: m.userName || m.userId,
            text: m.text,
            time: new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          }));
          setMessages(mapped);
        }
      }
    });

    socket.on('chat_broadcast', (msg: any) => {
      if (msg) {
        setMessages((prev) => [
          ...prev,
          {
            sender: msg.userName || 'Room Member',
            text: msg.text,
            time: new Date(msg.timestamp || Date.now()).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
      }
    });

    socket.on('playback_sync', (sync: any) => {
      handleIncomingPlaybackSync(sync);
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    return () => {
      socket.disconnect();
    };
  }, [activeRoomId, user, allTracks, hostId]);

  // Automated Host Synchronization: Broadcast on Track Change, Play/Pause
  useEffect(() => {
    if (!isHost || !isConnected || !currentTrack) return;

    const syncPayload = {
      isPlaying,
      currentTime: Math.round(currentTime),
      trackId: currentTrack.id,
      trackMeta: {
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork: currentTrack.artwork,
        duration: currentTrack.duration,
        audioUrl: currentTrack.audioUrl,
      },
      senderId: user?.id || 'usr_local_host',
    };

    if (isSupabaseConfigured()) {
      realtimeService.broadcastPlayback(activeRoomId, syncPayload);
    } else if (socketRef.current) {
      socketRef.current.emit('playback_sync', syncPayload);
    }
  }, [currentTrack?.id, isPlaying, isHost, isConnected]);

  // Periodic Playback Position Sync (every 3.5 seconds to prevent stream drift)
  useEffect(() => {
    if (!isHost || !isConnected || !currentTrack || !isPlaying) return;

    const syncTimer = setInterval(() => {
      const syncPayload = {
        isPlaying: true,
        currentTime: Math.round(currentTime),
        trackId: currentTrack.id,
        senderId: user?.id || 'usr_local_host',
      };

      if (isSupabaseConfigured()) {
        realtimeService.broadcastPlayback(activeRoomId, syncPayload);
      } else if (socketRef.current) {
        socketRef.current.emit('playback_sync', syncPayload);
      }
    }, 3500);

    return () => clearInterval(syncTimer);
  }, [isHost, isConnected, currentTrack?.id, isPlaying, currentTime]);

  // Handles incoming synchronization events on Listener devices
  const handleIncomingPlaybackSync = (sync: any) => {
    if (!sync || isHost) return;

    const store = useAudioStore.getState();
    const activeTrack = store.currentTrack;

    // 1. Resolve Track if different
    if (sync.trackId && activeTrack?.id !== sync.trackId) {
      const localMatch = allTracks.find((t) => t.id === sync.trackId);
      if (localMatch) {
        store.playTrack(localMatch);
      } else if (sync.trackMeta) {
        const sharedTrack: Track = {
          id: sync.trackId,
          title: sync.trackMeta.title,
          artist: sync.trackMeta.artist,
          album: sync.trackMeta.album || 'Listen Together',
          artwork: sync.trackMeta.artwork || '',
          audioUrl: sync.trackMeta.audioUrl || `/api/v1/tracks/${sync.trackId}/stream`,
          duration: sync.trackMeta.duration || 180,
          genre: 'Social Room',
          isOnline: true,
        };
        store.playTrack(sharedTrack);
      }
    }

    // 2. Synchronize Play/Pause State
    if (typeof sync.isPlaying === 'boolean' && store.isPlaying !== sync.isPlaying) {
      store.togglePlay();
    }

    // 3. Resynchronize Position if Drift > 2.5s
    if (typeof sync.currentTime === 'number' && Math.abs(store.currentTime - sync.currentTime) > 2.5) {
      store.seek(sync.currentTime);
    }
  };

  const handleCopyInvite = () => {
    const inviteText = `Join my listening room "${roomName}" on AURA! Room Code: ${activeRoomId}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(inviteText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const text = chatInput.trim();
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const currentUserName = user?.name || (isHost ? 'Host' : 'Listener');

    if (isSupabaseConfigured()) {
      realtimeService.broadcastChatMessage(activeRoomId, {
        id: `msg_${Date.now()}`,
        userId: user?.id || 'guest',
        userName: currentUserName,
        text,
      });
      setMessages((prev) => [
        ...prev,
        {
          sender: currentUserName,
          text,
          time: timeStr,
        },
      ]);
    } else if (socketRef.current && isConnected) {
      socketRef.current.emit('chat_message', {
        roomId: activeRoomId,
        userId: user?.id || 'guest',
        userName: currentUserName,
        text,
      });
    } else {
      setMessages((prev) => [
        ...prev,
        {
          sender: currentUserName,
          text,
          time: timeStr,
        },
      ]);
    }
    setChatInput('');
  };

  const handleCreateNewRoom = async () => {
    if (!newRoomName.trim()) return;
    const cleanName = newRoomName.trim();
    const uniqueCode = `AUR-${Math.floor(1000 + Math.random() * 9000)}`;

    try {
      setRoomName(cleanName);
      setActiveRoomId(uniqueCode);
      setHostId(user?.id || 'usr_local_host');
      setShowCreateRoom(false);
      setNewRoomName('');

      setMessages([
        {
          sender: 'AURA System',
          text: `Listening room "${cleanName}" created! Room Code: ${uniqueCode}`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch {
      // Fallback
    }
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = joinCodeInput.trim().toUpperCase();
    if (!cleanCode) return;

    if (cleanCode.length < 4) {
      setJoinError('Please enter a valid room code (e.g. AUR-1234)');
      return;
    }

    setJoinError(null);
    setActiveRoomId(cleanCode);
    setRoomName(`Listening Room ${cleanCode}`);
    setHostId('remote_host');
    setShowJoinByCode(false);
    setJoinCodeInput('');

    setMessages([
      {
        sender: 'AURA System',
        text: `Connected to listening room ${cleanCode}. Synchronizing audio stream with host...`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  return (
    <div className="w-full max-w-full min-w-0 flex flex-col gap-6 pb-32 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono uppercase tracking-widest text-aura-cyan font-bold flex items-center gap-1.5 mb-1">
            <Radio className="w-3.5 h-3.5 animate-pulse" /> Listen Together • Realtime Audio Room
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight flex items-center gap-2.5 flex-wrap">
            {roomName}
            <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-white/10 text-aura-cyan border border-white/10">
              {activeRoomId}
            </span>
            {isConnected ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                <Wifi className="w-3 h-3" /> {isHost ? 'Host DJ' : 'Sync Active'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                <WifiOff className="w-3 h-3" /> Offline
              </span>
            )}
          </h1>
          <p className="text-xs sm:text-sm text-aura-muted mt-0.5">
            Synchronized social listening. Friends connect to your room code and hear music in real-time.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setShowJoinByCode(!showJoinByCode)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white border border-white/10 transition-colors"
          >
            <LogIn className="w-3.5 h-3.5 text-aura-cyan" />
            Join Code
          </button>
          <button
            onClick={() => setShowCreateRoom(!showCreateRoom)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-aura-cyan border border-aura-cyan/30 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Room
          </button>
          <button
            onClick={handleCopyInvite}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--aura-accent,#00e5ff)] text-black font-bold text-xs shadow-md transition-all active:scale-95"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Code Copied' : 'Invite Code'}
          </button>
        </div>
      </div>

      {/* Join By Room Code Drawer */}
      {showJoinByCode && (
        <form
          onSubmit={handleJoinByCode}
          className="p-4 rounded-2xl bg-[#12131a] border border-white/10 flex flex-col gap-2.5 animate-in fade-in slide-in-from-top-2 duration-200 max-w-md"
        >
          <h3 className="text-xs font-bold text-white flex items-center gap-2">
            <LogIn className="w-3.5 h-3.5 text-aura-cyan" /> Join Listening Session by Room Code
          </h3>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="e.g. AUR-7842"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value)}
              className="flex-1 bg-white/[0.04] border border-white/10 text-xs text-white rounded-xl px-3 py-2 outline-none uppercase font-mono focus:border-aura-cyan"
              autoFocus
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-aura-cyan text-black font-bold text-xs"
            >
              Connect
            </button>
          </div>
          {joinError && (
            <p className="text-[11px] text-red-400 flex items-center gap-1">
              <AlertCircle className="w-3 h-3" /> {joinError}
            </p>
          )}
        </form>
      )}

      {/* Create Room Drawer */}
      {showCreateRoom && (
        <div className="p-4 rounded-2xl bg-[#12131a] border border-aura-cyan/30 flex flex-col gap-2.5 animate-in fade-in slide-in-from-top-2 duration-200 max-w-md">
          <h3 className="text-xs font-bold text-white flex items-center gap-2">
            <Radio className="w-3.5 h-3.5 text-aura-cyan" /> Create New Listening Room
          </h3>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="e.g. Synthwave Friday Jam"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              className="flex-1 bg-white/[0.04] border border-white/10 text-xs text-white rounded-xl px-3 py-2 outline-none focus:border-aura-cyan"
              autoFocus
            />
            <button
              onClick={handleCreateNewRoom}
              className="px-4 py-2 rounded-xl bg-aura-cyan text-black font-bold text-xs shadow-glow-cyan"
            >
              Create
            </button>
          </div>
        </div>
      )}

      {/* Main Broadcast Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Stage Visualizer & Synchronized Track */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          <div className="p-6 rounded-3xl bg-gradient-to-br from-[#12131a] to-[#0a0a0f] border border-white/10 flex flex-col gap-6 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase text-aura-cyan tracking-wider flex items-center gap-2">
                <Crown className="w-4 h-4 text-amber-400" />
                {isHost ? 'Host DJ Control Active' : 'Synchronized to Host Stream'}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                {isHost ? 'Your playback directs all listeners' : 'Playback follows Host'}
              </span>
            </div>

            {currentTrack ? (
              <div className="flex items-center gap-5">
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden bg-white/5 border border-white/10 flex-shrink-0 shadow-xl">
                  <img src={currentTrack.artwork} alt={currentTrack.title} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-mono text-emerald-400 uppercase font-bold tracking-widest flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {isPlaying ? 'Transmitting Live' : 'Playback Paused'}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-white truncate tracking-tight mt-0.5">
                    {currentTrack.title}
                  </h2>
                  <p className="text-sm text-slate-300 truncate">{currentTrack.artist}</p>
                  <div className="flex items-center gap-3 text-xs text-slate-400 font-mono mt-2">
                    <span>{currentTrack.album || 'Single'}</span>
                    <span>•</span>
                    <span>{currentTrack.duration ? `${Math.floor(currentTrack.duration / 60)}:${Math.floor(currentTrack.duration % 60).toString().padStart(2, '0')}` : 'Live'}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">
                No active track streaming. Select a track to broadcast it to all listeners in this room!
              </div>
            )}
          </div>

          {/* Node Participants */}
          <div className="p-5 rounded-3xl bg-[#12131a] border border-white/10 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-aura-cyan" /> Connected Listeners ({participants.length})
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Room Code: {activeRoomId}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {participants.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img src={p.avatar} alt={p.name} className="w-8 h-8 rounded-xl object-cover" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
                        {p.name}
                        {p.role === 'host' && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                      </p>
                      <span className="text-[10px] text-slate-400 capitalize">{p.role}</span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400 shrink-0">{p.ping}ms</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Live Chat */}
        <div className="flex flex-col h-[500px] rounded-3xl bg-[#12131a] border border-white/10 overflow-hidden">
          <div className="p-3.5 border-b border-white/10 bg-white/[0.02] flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-aura-cyan" />
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">Room Chat</h3>
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400">
                <MessageSquare className="w-6 h-6 opacity-40 mb-2 text-aura-cyan" />
                <p className="text-xs font-bold text-white">No messages yet</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Share your thoughts about this track with listeners in the room.
                </p>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div key={idx} className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-aura-cyan font-semibold">{m.sender}</span>
                    <span className="text-slate-500">{m.time}</span>
                  </div>
                  <p className="text-xs text-slate-200 bg-white/[0.04] rounded-xl p-2 border border-white/5">{m.text}</p>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSendChat} className="p-3 bg-white/[0.02] border-t border-white/10 flex items-center gap-2">
            <input
              type="text"
              placeholder="Send message to room..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              className="flex-1 bg-white/[0.05] border border-white/10 text-xs text-white rounded-xl px-3 py-2 outline-none focus:border-aura-cyan"
            />
            <button type="submit" className="px-3.5 py-2 rounded-xl bg-aura-cyan text-black font-bold text-xs">
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};