import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  BellRing,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Flag,
  ListPlus,
  MessageSquare,
  NotebookPen,
  Pencil,
  Pin,
  Quote,
  Radio,
  Scissors,
  Search,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { getCuratedChannelById } from '../data/curatedVideos';
import { SubtitleCue } from '../lib/chapters';
import {
  formatClock,
  formatCountCompact,
  formatSubscribers,
  formatTimeAgo,
  formatViews,
} from '../lib/format';
import {
  loadGuestNotes,
  loadLikedCommentIds,
  loadPremiereReminders,
  saveGuestNotes,
  saveLikedCommentIds,
  savePremiereReminders,
} from '../lib/guestStore';
import {
  createWatchParty,
  endWatchParty,
  subscribeWatchParty,
  updateWatchPartyState,
} from '../services/partyService';
import {
  addVideoNote,
  addVideoReaction,
  deleteComment,
  deleteVideoNote,
  fetchComments,
  fetchVideoNotes,
  fetchVideoReactions,
  postComment,
  setPinnedComment,
  toggleCommentLike,
  updateCommentText,
} from '../services/videoService';
import {
  CommentSort,
  Playlist,
  ReplySort,
  UserAudioPreferences,
  Video,
  VideoCategory,
  VideoComment,
  VideoNote,
  VideoReaction,
  WatchParty,
} from '../types';
import { ClipTrimmerModal } from './ClipTrimmerModal';
import { useAuth } from './FirebaseProvider';
import { QuoteCardModal } from './QuoteCardModal';
import { ReportModal } from './ReportModal';
import { RichTextWithTimestamps } from './RichTextWithTimestamps';
import { TranscriptPanel } from './TranscriptPanel';
import { VideoCard } from './VideoCard';
import { VideoPlayer } from './VideoPlayer';
import { WatchPartyPanel } from './WatchPartyPanel';

const REACTION_EMOJIS = ['🔥', '❤️', '😂', '👏', '🤯'];

interface WatchViewProps {
  video: Video;
  upNext: Video[];
  allVideos: Video[];
  activePlaylist?: Playlist | null;
  initialPartyId?: string;
  progressByVideoId: Map<string, number>;
  initialTime?: number;
  autoplay: boolean;
  onToggleAutoplay: () => void;
  syncedAudioPrefs?: UserAudioPreferences | null;
  onAudioPrefsChange?: (patch: Partial<UserAudioPreferences>) => void;
  isLiked: boolean;
  isDisliked?: boolean;
  isSavedWatchLater: boolean;
  isSubscribed: boolean;
  isVerified?: boolean;
  verifiedChannelIds?: Set<string>;
  canManage: boolean;
  canEdit?: boolean;
  onPlayVideo: (video: Video, playlistId?: string, partyId?: string) => void;
  onMinimizePlayer: (video: Video, currentTime: number) => void;
  onOpenChannel: (channelId: string) => void;
  onOpenSavePlaylist: (video: Video) => void;
  onEditVideo: (video: Video) => void;
  onCreateClip?: (input: {
    title: string;
    description: string;
    category: Exclude<VideoCategory, 'All'>;
    thumbnailUrl: string;
    thumbnailTheme: Video['thumbnailTheme'];
    videoUrl: string;
    embedType: Video['embedType'];
    duration: string;
    durationSeconds: number;
    visibility: 'public' | 'unlisted';
    clipStartSeconds: number;
    clipEndSeconds: number;
    sourceVideoId: string;
    isShort: boolean;
    tags?: string[];
  }) => Promise<void>;
  onToggleLike: (video: Video) => void;
  onToggleDislike?: (video: Video) => void;
  onToggleWatchLater: (video: Video) => void;
  onToggleSubscribe: (channel: {
    id: string;
    name: string;
    handle: string;
    avatarColor: string;
  }) => void;
  onDeleteVideo: (video: Video) => void;
  canDeleteVideo?: (video: Video) => boolean;
  onShare: (video: Video, atSeconds?: number) => void;
  onProgress: (video: Video, seconds: number) => void;
  onAddToQueue?: (video: Video) => void;
  onSelectTag?: (tag: string) => void;
  onHideVideo?: (video: Video) => void;
  onMuteChannel?: (channelId: string, channelName: string) => void;
  onPartyChange?: (partyId?: string) => void;
  onPublishNow?: (video: Video) => void;
  onOpenShortcuts: () => void;
  onNotify: (msg: string) => void;
}

export function WatchView({
  video,
  upNext,
  allVideos,
  activePlaylist = null,
  initialPartyId,
  progressByVideoId,
  initialTime = 0,
  autoplay,
  onToggleAutoplay,
  syncedAudioPrefs = null,
  onAudioPrefsChange,
  isLiked,
  isDisliked = false,
  isSavedWatchLater,
  isSubscribed,
  isVerified = false,
  verifiedChannelIds,
  canManage,
  canEdit = false,
  onPlayVideo,
  onMinimizePlayer,
  onOpenChannel,
  onOpenSavePlaylist,
  onEditVideo,
  onCreateClip,
  onToggleLike,
  onToggleDislike,
  onToggleWatchLater,
  onToggleSubscribe,
  onDeleteVideo,
  canDeleteVideo,
  onShare,
  onProgress,
  onAddToQueue,
  onSelectTag,
  onHideVideo,
  onMuteChannel,
  onPartyChange,
  onPublishNow,
  onOpenShortcuts,
  onNotify,
}: WatchViewProps) {
  const { user, signIn } = useAuth();
  const [theaterMode, setTheaterMode] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [commentSort, setCommentSort] = useState<CommentSort>('top');
  const [replySort, setReplySort] = useState<ReplySort>('oldest');
  const [commentSearch, setCommentSearch] = useState('');
  const [commentFilter, setCommentFilter] = useState<'all' | 'timestamps' | 'replies' | 'pinned'>('all');
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(new Set());
  const [seekRequest, setSeekRequest] = useState<{ seconds: number; nonce: number } | null>(null);
  const [pinnedCommentId, setPinnedCommentId] = useState<string>(video.pinnedCommentId ?? '');
  const [shareOpen, setShareOpen] = useState(false);
  const [quoteCardOpen, setQuoteCardOpen] = useState(false);
  const [includeTimestamp, setIncludeTimestamp] = useState(false);
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [clipOpen, setClipOpen] = useState(false);
  const [liveTime, setLiveTime] = useState(initialTime);
  const [notes, setNotes] = useState<VideoNote[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [activePanel, setActivePanel] = useState<'comments' | 'notes'>('comments');
  const [reactions, setReactions] = useState<VideoReaction[]>([]);
  const [burstReaction, setBurstReaction] = useState<{ emoji: string; nonce: number } | null>(null);
  const [partyId, setPartyId] = useState<string | undefined>(initialPartyId);
  const [party, setParty] = useState<WatchParty | null>(null);
  const [startingParty, setStartingParty] = useState(false);
  const [premiereNow, setPremiereNow] = useState(() => Date.now());
  const [remindedIds, setRemindedIds] = useState<string[]>(() => loadPremiereReminders());
  const [shuffleEnabled, setShuffleEnabled] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'video' | 'comment';
    targetId: string;
    targetTitle: string;
    targetSnippet?: string;
  } | null>(null);
  const sampledTimeRef = useRef(initialTime);

  const likeScope = user?.uid ?? 'guest';
  const [likedCommentIds, setLikedCommentIds] = useState<Set<string>>(
    () => new Set(loadLikedCommentIds(likeScope))
  );

  useEffect(() => {
    setLikedCommentIds(new Set(loadLikedCommentIds(likeScope)));
  }, [likeScope]);

  const channelMeta = getCuratedChannelById(video.channelId);
  const subscriberCount = (channelMeta?.subscribersCount ?? 1240) + (isSubscribed ? 1 : 0);
  const nextVideo = upNext[0] ?? null;
  const prevVideo = upNext.length > 1 ? upNext[upNext.length - 1] : null;
  const isScheduledPremiere = Boolean(video.visibility === 'scheduled' && video.scheduledAtMs);
  const premiereRemainingMs = isScheduledPremiere
    ? Math.max(0, (video.scheduledAtMs ?? 0) - premiereNow)
    : 0;
  const premiereActive = isScheduledPremiere && premiereRemainingMs > 0;
  const isReminded = remindedIds.includes(video.id);
  const isPremiereLive = (isScheduledPremiere && !premiereActive) || Boolean(party);

  const handlePlayNextVideo = (next: Video) => {
    if (shuffleEnabled && upNext.length > 0) {
      const candidates = upNext.filter((v) => v.id !== video.id);
      const pool = candidates.length > 0 ? candidates : upNext;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick) {
        onPlayVideo(pick, activePlaylist?.id);
        return;
      }
    }
    onPlayVideo(next, activePlaylist?.id);
  };

  useEffect(() => {
    if (!isScheduledPremiere) return;
    setPremiereNow(Date.now());
    const id = window.setInterval(() => setPremiereNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isScheduledPremiere, video.id, video.scheduledAtMs]);

  const togglePremiereReminder = () => {
    setRemindedIds((prev) => {
      const exists = prev.includes(video.id);
      const next = exists ? prev.filter((id) => id !== video.id) : [...prev, video.id];
      savePremiereReminders(next);
      onNotify(
        exists ? 'Premiere reminder removed.' : 'Reminder set for this live premiere!'
      );
      return next;
    });
  };

  const formatCountdown = (ms: number) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(total / 86400);
    const hrs = Math.floor((total % 86400) / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const hms = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return days > 0 ? `${days}d ${hms}` : hms;
  };

  useEffect(() => {
    setDescExpanded(false);
    setEditingId(null);
    setReplyingToId(null);
    setReplyText('');
    setSeekRequest(null);
    setShareOpen(false);
    setPinnedCommentId(video.pinnedCommentId ?? '');
    setSubtitleCues([]);
    setTranscriptOpen(false);
    setLiveTime(initialTime);
    sampledTimeRef.current = initialTime;
    let cancelled = false;
    setLoadingComments(true);
    fetchComments(video.id)
      .then((list) => {
        if (!cancelled) setComments(list);
      })
      .catch(() => {
        if (!cancelled) setComments([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingComments(false);
      });
    return () => {
      cancelled = true;
    };
  }, [video.id]);

  // Load personal timestamped notes (Firestore when signed in, localStorage for guests)
  useEffect(() => {
    let cancelled = false;
    if (user) {
      fetchVideoNotes(video.id)
        .then((list) => {
          if (!cancelled) setNotes(list);
        })
        .catch(() => {
          if (!cancelled) setNotes([]);
        });
    } else {
      setNotes(loadGuestNotes(video.id));
    }
    return () => {
      cancelled = true;
    };
  }, [user, video.id]);

  // Load timestamped emoji reactions
  useEffect(() => {
    let cancelled = false;
    fetchVideoReactions(video.id)
      .then((list) => {
        if (!cancelled) setReactions(list);
      })
      .catch(() => {
        if (!cancelled) setReactions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [video.id]);

  // Subscribe to live Watch Party room when active
  useEffect(() => {
    if (initialPartyId) setPartyId(initialPartyId);
  }, [initialPartyId]);

  const partyContextRef = useRef({
    videoId: video.id,
    allVideos,
    onNotify,
    onPlayVideo,
    onPartyChange,
  });
  partyContextRef.current = {
    videoId: video.id,
    allVideos,
    onNotify,
    onPlayVideo,
    onPartyChange,
  };

  useEffect(() => {
    if (!partyId) {
      setParty(null);
      return;
    }
    const unsub = subscribeWatchParty(partyId, (nextParty) => {
      const ctx = partyContextRef.current;
      setParty(nextParty);
      if (!nextParty) {
        ctx.onNotify('Watch Party ended.');
        setPartyId(undefined);
        ctx.onPartyChange?.(undefined);
      } else if (nextParty.videoId !== ctx.videoId) {
        const target = ctx.allVideos.find((v) => v.id === nextParty.videoId);
        if (target) ctx.onPlayVideo(target, undefined, partyId);
      }
    });
    return unsub;
  }, [partyId]);

  const isPartyHost = Boolean(party && user && party.hostId === user.uid);

  const handleStartOrToggleParty = async () => {
    if (partyId) {
      if (isPartyHost) await endWatchParty(partyId);
      setPartyId(undefined);
      setParty(null);
      onPartyChange?.(undefined);
      return;
    }
    if (!user) {
      await signIn();
      return;
    }
    setStartingParty(true);
    try {
      const created = await createWatchParty(video.id, Math.floor(sampledTimeRef.current));
      setPartyId(created.id);
      setParty(created);
      onPartyChange?.(created.id);
      onNotify('Watch Party live! Share the invite link with friends.');
    } catch {
      onNotify('Could not start Watch Party.');
    } finally {
      setStartingParty(false);
    }
  };

  const handleCopyPartyInvite = () => {
    if (!partyId) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('v', video.id);
      url.searchParams.set('party', partyId);
      void navigator.clipboard?.writeText(url.toString()).catch(() => {});
      onNotify('Watch Party invite link copied!');
    } catch {
      onNotify('Invite link ready.');
    }
  };

  const handleReact = async (emoji: string) => {
    const atSeconds = Math.max(0, Math.floor(sampledTimeRef.current));
    setBurstReaction({ emoji, nonce: Date.now() });
    const optimistic: VideoReaction = {
      id: `local_${Date.now()}`,
      videoId: video.id,
      userId: user?.uid ?? 'guest',
      emoji,
      timestampSeconds: atSeconds,
      createdAtMs: Date.now(),
    };
    setReactions((prev) => [...prev, optimistic]);
    if (!user) {
      onNotify(`Reacted ${emoji} at ${formatClock(atSeconds)} (sign in to save globally).`);
      return;
    }
    try {
      const saved = await addVideoReaction(video, emoji, atSeconds);
      setReactions((prev) => prev.map((r) => (r.id === optimistic.id ? saved : r)));
    } catch {
      // Keep burst feedback smooth
    }
  };

  const endScreenVideos = useMemo(() => {
    if (video.endScreenVideoIds && video.endScreenVideoIds.length > 0) {
      return video.endScreenVideoIds
        .map((id) => allVideos.find((v) => v.id === id))
        .filter((v): v is Video => Boolean(v));
    }
    return upNext.slice(0, 2);
  }, [video.endScreenVideoIds, allVideos, upNext]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteInput.trim();
    if (!trimmed) return;
    const atSeconds = Math.max(0, Math.floor(sampledTimeRef.current));
    setSavingNote(true);
    try {
      if (user) {
        const created = await addVideoNote(video.id, atSeconds, trimmed);
        setNotes((prev) => [...prev, created].sort((a, b) => a.timestampSeconds - b.timestampSeconds));
      } else {
        const created: VideoNote = {
          id: `gnote_${Date.now()}`,
          userId: 'guest',
          videoId: video.id,
          timestampSeconds: atSeconds,
          text: trimmed,
          createdAtMs: Date.now(),
        };
        const next = [...notes, created].sort((a, b) => a.timestampSeconds - b.timestampSeconds);
        setNotes(next);
        saveGuestNotes(video.id, next);
      }
      setNoteInput('');
      onNotify(`Note saved at ${formatClock(atSeconds)}.`);
    } catch {
      onNotify('Could not save note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    const next = notes.filter((n) => n.id !== noteId);
    setNotes(next);
    if (user) {
      try {
        await deleteVideoNote(noteId);
      } catch {
        // Keep optimistic UI
      }
    } else {
      saveGuestNotes(video.id, next);
    }
  };

  const handleTimestampSeek = (seconds: number) => {
    setSeekRequest({ seconds, nonce: Date.now() });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const displayTags = useMemo(() => {
    if (video.tags && video.tags.length > 0) return video.tags;
    return [video.category.toLowerCase()];
  }, [video.tags, video.category]);

  // Organize, filter & sort comments
  const { topLevelComments, repliesByParent } = useMemo(() => {
    const tops: VideoComment[] = [];
    const replies = new Map<string, VideoComment[]>();
    for (const c of comments) {
      if (c.parentCommentId) {
        const list = replies.get(c.parentCommentId) ?? [];
        list.push(c);
        replies.set(c.parentCommentId, list);
      } else {
        tops.push(c);
      }
    }
    const q = commentSearch.trim().toLowerCase();
    const tsRegex = /\b\d{1,2}:\d{2}\b/;
    const filteredTops = tops.filter((c) => {
      const threadReplies = replies.get(c.id) ?? [];
      if (commentFilter === 'timestamps' && !tsRegex.test(c.text)) return false;
      if (commentFilter === 'replies' && threadReplies.length === 0) return false;
      if (commentFilter === 'pinned' && c.id !== pinnedCommentId) return false;
      if (q) {
        const matchesSelf =
          c.text.toLowerCase().includes(q) || c.authorName.toLowerCase().includes(q);
        const matchesReply = threadReplies.some(
          (r) => r.text.toLowerCase().includes(q) || r.authorName.toLowerCase().includes(q)
        );
        if (!matchesSelf && !matchesReply) return false;
      }
      return true;
    });
    if (commentSort === 'top') {
      filteredTops.sort((a, b) => {
        if (a.id === pinnedCommentId) return -1;
        if (b.id === pinnedCommentId) return 1;
        const diff = b.likesCount - a.likesCount;
        return diff !== 0 ? diff : b.createdAtMs - a.createdAtMs;
      });
    } else {
      filteredTops.sort((a, b) => {
        if (a.id === pinnedCommentId) return -1;
        if (b.id === pinnedCommentId) return 1;
        return b.createdAtMs - a.createdAtMs;
      });
    }
    for (const [, list] of replies) {
      if (replySort === 'top') {
        list.sort((a, b) => {
          const diff = b.likesCount - a.likesCount;
          return diff !== 0 ? diff : a.createdAtMs - b.createdAtMs;
        });
      } else {
        list.sort((a, b) => a.createdAtMs - b.createdAtMs);
      }
    }
    return { topLevelComments: filteredTops, repliesByParent: replies };
  }, [comments, commentSort, replySort, pinnedCommentId, commentSearch, commentFilter]);

  const mentionCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: { handle: string; label: string }[] = [];
    const addCandidate = (rawHandle: string, label: string) => {
      const clean = rawHandle.replace(/^@+/, '').replace(/[^a-zA-Z0-9_]/g, '');
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push({ handle: clean, label });
    };
    addCandidate(video.channelHandle || video.channelName, video.channelName);
    for (const c of comments) {
      addCandidate(c.authorName.replace(/\s+/g, ''), c.authorName);
    }
    return list.slice(0, 12);
  }, [video.channelHandle, video.channelName, comments]);

  const getMentionSuggestions = (text: string) => {
    const match = text.match(/(?:^|\s)@([a-zA-Z0-9_]{0,20})$/);
    if (!match) return null;
    const term = match[1].toLowerCase();
    const matches = mentionCandidates.filter(
      (c) => c.handle.toLowerCase().startsWith(term) || c.label.toLowerCase().includes(term)
    );
    return matches.length > 0 ? { matches: matches.slice(0, 5), query: match[1] } : null;
  };

  const applyMention = (text: string, handle: string) =>
    text.replace(/(^|\s)@[a-zA-Z0-9_]{0,20}$/, `$1@${handle} `);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentInput.trim();
    if (!trimmed) return;
    if (!user) {
      await signIn();
      return;
    }
    setSubmitting(true);
    try {
      const created = await postComment(video, trimmed);
      setComments((prev) => [created, ...prev]);
      setCommentInput('');
      onNotify('Comment posted.');
    } catch {
      onNotify('Could not post comment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReply = async (parentId: string) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    if (!user) {
      await signIn();
      return;
    }
    setSubmittingReply(true);
    try {
      const created = await postComment(video, trimmed, parentId);
      setComments((prev) => [...prev, created]);
      setReplyText('');
      setReplyingToId(null);
      setExpandedThreads((prev) => new Set(prev).add(parentId));
      onNotify('Reply posted.');
    } catch {
      onNotify('Could not post reply.');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleToggleCommentLike = async (comment: VideoComment) => {
    const alreadyLiked = likedCommentIds.has(comment.id);
    const nextSet = new Set(likedCommentIds);
    if (alreadyLiked) nextSet.delete(comment.id);
    else nextSet.add(comment.id);
    setLikedCommentIds(nextSet);
    saveLikedCommentIds(Array.from(nextSet), likeScope);

    setComments((prev) =>
      prev.map((c) =>
        c.id === comment.id
          ? { ...c, likesCount: Math.max(0, c.likesCount + (alreadyLiked ? -1 : 1)) }
          : c
      )
    );

    if (user) {
      try {
        await toggleCommentLike(video.id, comment.id, alreadyLiked);
      } catch {
        // Optimistic UI stays smooth
      }
    }
  };

  const handleSaveEdit = async (commentId: string) => {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    try {
      await updateCommentText(video.id, commentId, trimmed);
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId ? { ...c, text: trimmed, updatedAtMs: Date.now() } : c
        )
      );
      setEditingId(null);
      setEditingText('');
      onNotify('Comment updated.');
    } catch {
      onNotify('Could not update comment.');
    }
  };

  const handleRemoveComment = async (commentId: string) => {
    try {
      await deleteComment(video.id, commentId);
      setComments((prev) =>
        prev.filter((c) => c.id !== commentId && c.parentCommentId !== commentId)
      );
      onNotify('Comment deleted.');
    } catch {
      onNotify('Could not delete comment.');
    }
  };

  const handleTogglePin = async (commentId: string) => {
    const nextPin = pinnedCommentId === commentId ? '' : commentId;
    setPinnedCommentId(nextPin);
    try {
      await setPinnedComment(video.id, nextPin);
      onNotify(nextPin ? 'Comment pinned to top.' : 'Comment unpinned.');
    } catch {
      setPinnedCommentId(pinnedCommentId);
      onNotify('Could not update pinned comment.');
    }
  };

  const toggleThread = (parentId: string) => {
    setExpandedThreads((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

  const renderCommentItem = (c: VideoComment, isReply = false) => {
    const isMine = user?.uid === c.authorId;
    const isEditing = editingId === c.id;
    const commentLiked = likedCommentIds.has(c.id);
    const threadReplies = !isReply ? repliesByParent.get(c.id) ?? [] : [];
    const threadOpen = expandedThreads.has(c.id);

    return (
      <div key={c.id} className={`flex gap-3 items-start ${isReply ? 'mt-3' : ''}`}>
        <div
          className={`${
            isReply ? 'w-7 h-7 text-xs' : 'w-9 h-9 text-sm'
          } rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 font-semibold flex items-center justify-center shrink-0`}
        >
          {c.authorPhoto ? (
            <img
              src={c.authorPhoto}
              alt={c.authorName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            c.authorName.slice(0, 1).toUpperCase()
          )}
        </div>

        <div className="flex-1 min-w-0">
          {!isReply && pinnedCommentId === c.id && (
            <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#e11d48]">
              <Pin className="w-3 h-3" />
              <span>Pinned by creator</span>
            </div>
          )}
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              {c.authorName}
            </span>
            <span aria-hidden="true" className="text-zinc-400">
              ·
            </span>
            <span className="text-zinc-500 dark:text-zinc-400">
              {formatTimeAgo(c.createdAtMs)}
            </span>
          </div>

          {isEditing ? (
            <div className="mt-2">
              <textarea
                value={editingText}
                onChange={(e) => setEditingText(e.target.value)}
                maxLength={1000}
                rows={2}
                className="w-full rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
              />
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleSaveEdit(c.id)}
                  className="h-8 px-3 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="h-8 px-3 rounded-lg text-xs text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-1 text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
              <RichTextWithTimestamps text={c.text} onSeek={handleTimestampSeek} />
            </p>
          )}

          {!isEditing && (
            <div className="mt-1.5 flex items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400">
              <button
                type="button"
                onClick={() => void handleToggleCommentLike(c)}
                className={`flex items-center gap-1.5 transition-colors cursor-pointer ${
                  commentLiked
                    ? 'text-[#e11d48] font-medium'
                    : 'hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <ThumbsUp className={`w-3.5 h-3.5 ${commentLiked ? 'fill-current' : ''}`} />
                <span className="font-mono-num">{c.likesCount > 0 ? c.likesCount : 'Like'}</span>
              </button>

              {!isReply && (
                <button
                  type="button"
                  onClick={() => {
                    const mentionHandle = c.authorName.replace(/[^a-zA-Z0-9_]/g, '');
                    setReplyingToId((prev) => {
                      if (prev === c.id) {
                        setReplyText('');
                        return null;
                      }
                      setReplyText(mentionHandle ? `@${mentionHandle} ` : '');
                      return c.id;
                    });
                  }}
                  className="flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Reply
                </button>
              )}

              {!isReply && canManage && (
                <button
                  type="button"
                  onClick={() => void handleTogglePin(c.id)}
                  className={`flex items-center gap-1 cursor-pointer ${
                    pinnedCommentId === c.id
                      ? 'text-[#e11d48] font-medium'
                      : 'hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  {pinnedCommentId === c.id ? 'Unpin' : 'Pin'}
                </button>
              )}

              {isMine && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(c.id);
                      setEditingText(c.text);
                    }}
                    className="flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRemoveComment(c.id)}
                    className="flex items-center gap-1 hover:text-[#e11d48] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </>
              )}

              {!isMine && (
                <button
                  type="button"
                  onClick={() =>
                    setReportTarget({
                      targetType: 'comment',
                      targetId: c.id,
                      targetTitle: `Comment by ${c.authorName}`,
                      targetSnippet: c.text.slice(0, 200),
                    })
                  }
                  className="flex items-center gap-1 hover:text-[#e11d48] cursor-pointer"
                  title="Report comment"
                >
                  <Flag className="w-3 h-3" />
                  Report
                </button>
              )}
            </div>
          )}

          {replyingToId === c.id && (() => {
            const replyMentions = getMentionSuggestions(replyText);
            return (
              <div className="mt-3 pl-1 relative">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  maxLength={1000}
                  rows={2}
                  placeholder={user ? `Reply to ${c.authorName} (type @ to mention)...` : 'Sign in to reply...'}
                  className="w-full rounded-lg bg-transparent border-b border-zinc-300 dark:border-zinc-700 focus:border-[#e11d48] px-1 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none resize-none"
                />
                {replyMentions && (
                  <div className="mt-1 rounded-xl bg-white dark:bg-[#18181f] border border-zinc-200 dark:border-zinc-800 shadow-lg py-1 max-w-xs z-20">
                    {replyMentions.matches.map((m) => (
                      <button
                        key={m.handle}
                        type="button"
                        onClick={() => setReplyText((prev) => applyMention(prev, m.handle))}
                        className="w-full px-3 py-1.5 text-left text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="font-semibold text-sky-600 dark:text-sky-400">@{m.handle}</span>
                        <span className="text-zinc-500 dark:text-zinc-400 truncate">{m.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReplyingToId(null)}
                    className="h-7 px-3 rounded-lg text-xs text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submittingReply || (Boolean(user) && !replyText.trim())}
                    onClick={() => void handleSubmitReply(c.id)}
                    className="h-7 px-3.5 rounded-lg bg-[#e11d48] text-white text-xs font-medium hover:bg-[#be123c] disabled:opacity-45 cursor-pointer"
                  >
                    {user ? (submittingReply ? 'Replying...' : 'Reply') : 'Sign in'}
                  </button>
                </div>
              </div>
            );
          })()}

          {threadReplies.length > 0 && (
            <div className="mt-2.5">
              <div className="flex items-center gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => toggleThread(c.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#e11d48] hover:text-[#be123c] cursor-pointer"
                >
                  {threadOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {threadOpen ? 'Hide' : 'View'} {threadReplies.length}{' '}
                    {threadReplies.length === 1 ? 'reply' : 'replies'}
                  </span>
                </button>
                {threadOpen && threadReplies.length > 1 && (
                  <div className="inline-flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setReplySort('oldest')}
                      className={`px-2 py-0.5 rounded font-medium cursor-pointer ${
                        replySort === 'oldest'
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                          : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      Oldest
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplySort('top')}
                      className={`px-2 py-0.5 rounded font-medium cursor-pointer ${
                        replySort === 'top'
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                          : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      Top
                    </button>
                  </div>
                )}
              </div>
              {threadOpen && (
                <div className="mt-1 pl-3 border-l border-zinc-200 dark:border-zinc-800">
                  {threadReplies.map((r) => renderCommentItem(r, true))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const displayLikes = video.likesCount + (isLiked && !video.likesCount ? 1 : 0);
  const displayDislikes = (video.dislikesCount ?? 0) + (isDisliked && !(video.dislikesCount ?? 0) ? 1 : 0);

  return (
    <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-6 py-4 sm:py-6">
      {theaterMode && (
        <div className="mb-6">
          <VideoPlayer
            video={video}
            theaterMode={theaterMode}
            initialTime={initialTime}
            seekRequest={seekRequest}
            autoplay={autoplay}
            nextVideo={nextVideo}
            prevVideo={prevVideo}
            endScreenVideos={endScreenVideos}
            reactions={reactions}
            burstReaction={burstReaction}
            syncedAudioPrefs={syncedAudioPrefs}
            onAudioPrefsChange={onAudioPrefsChange}
            partySync={party}
            isPartyHost={isPartyHost}
            onHostPlaybackChange={(patch) => {
              if (partyId && isPartyHost) void updateWatchPartyState(partyId, patch);
            }}
            onToggleTheater={() => setTheaterMode((t) => !t)}
            shuffleEnabled={shuffleEnabled}
            onToggleShuffle={() => setShuffleEnabled((s) => !s)}
            onPlayNext={handlePlayNextVideo}
            onPlayPrev={(prev) => onPlayVideo(prev, activePlaylist?.id)}
            onMinimize={(sec) => onMinimizePlayer(video, sec)}
            onProgress={(sec) => onProgress(video, sec)}
            onTimeSample={(sec) => {
              sampledTimeRef.current = sec;
              setLiveTime((prev) => (prev === sec ? prev : sec));
            }}
            onSubtitleCuesChange={setSubtitleCues}
            onToggleTranscript={() => setTranscriptOpen((v) => !v)}
            onOpenShortcuts={onOpenShortcuts}
            onNotify={onNotify}
          />
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 lg:gap-8 items-start">
        <div className="min-w-0">
          {!theaterMode && (
            <VideoPlayer
              video={video}
              theaterMode={theaterMode}
              initialTime={initialTime}
              seekRequest={seekRequest}
              autoplay={autoplay}
              nextVideo={nextVideo}
              prevVideo={prevVideo}
              endScreenVideos={endScreenVideos}
              reactions={reactions}
              burstReaction={burstReaction}
              syncedAudioPrefs={syncedAudioPrefs}
              onAudioPrefsChange={onAudioPrefsChange}
              partySync={party}
              isPartyHost={isPartyHost}
              onHostPlaybackChange={(patch) => {
                if (partyId && isPartyHost) void updateWatchPartyState(partyId, patch);
              }}
              onToggleTheater={() => setTheaterMode((t) => !t)}
              shuffleEnabled={shuffleEnabled}
              onToggleShuffle={() => setShuffleEnabled((s) => !s)}
              onPlayNext={handlePlayNextVideo}
              onPlayPrev={(prev) => onPlayVideo(prev, activePlaylist?.id)}
              onMinimize={(sec) => onMinimizePlayer(video, sec)}
              onProgress={(sec) => onProgress(video, sec)}
              onTimeSample={(sec) => {
                sampledTimeRef.current = sec;
                setLiveTime((prev) => (prev === sec ? prev : sec));
              }}
              onSubtitleCuesChange={setSubtitleCues}
              onToggleTranscript={() => setTranscriptOpen((v) => !v)}
              onOpenShortcuts={onOpenShortcuts}
              onNotify={onNotify}
            />
          )}

          {isScheduledPremiere && (
            <div className="mt-4 rounded-xl border border-[#e11d48]/30 bg-gradient-to-r from-[#e11d48]/10 via-zinc-900/5 to-transparent dark:from-[#e11d48]/15 dark:via-[#141418] dark:to-[#141418] p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#e11d48] text-white flex items-center justify-center shrink-0">
                  <CalendarClock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#e11d48]">
                      {premiereActive ? 'Premiere countdown' : 'Premiere ready'}
                    </span>
                    {premiereActive && (
                      <span className="font-mono-num text-sm font-bold text-zinc-950 dark:text-zinc-50">
                        {formatCountdown(premiereRemainingMs)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                    {premiereActive && video.scheduledAtMs
                      ? `Scheduled for ${new Date(video.scheduledAtMs).toLocaleString()}`
                      : 'The scheduled premiere time has arrived.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {premiereActive && (
                  <button
                    type="button"
                    onClick={togglePremiereReminder}
                    className={`h-8 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isReminded
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                        : 'bg-[#e11d48] text-white hover:bg-[#be123c]'
                    }`}
                  >
                    {isReminded ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                    {isReminded ? 'Reminded' : 'Set reminder'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={startingParty}
                  onClick={() => void handleStartOrToggleParty()}
                  className="h-8 px-3 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-medium flex items-center gap-1.5 hover:bg-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5" />
                  {partyId ? 'Open live chat' : 'Live premiere chat'}
                </button>
                {!premiereActive && canManage && onPublishNow && (
                  <button
                    type="button"
                    onClick={() => onPublishNow(video)}
                    className="h-8 px-3 rounded-lg bg-[#e11d48] text-white text-xs font-medium hover:bg-[#be123c] cursor-pointer"
                  >
                    Publish now
                  </button>
                )}
              </div>
            </div>
          )}

          {isPremiereLive && (
            <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#e11d48]/12 border border-[#e11d48]/30 text-[#e11d48] text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-[#e11d48] animate-pulse" />
              <span>{party ? 'WATCH PARTY LIVE' : 'PREMIERE LIVE'}</span>
              <span aria-hidden="true" className="opacity-50">·</span>
              <span className="font-mono-num">
                {formatCountCompact(Math.max(1, video.viewsCount))} watching
              </span>
            </div>
          )}

          <h1 className="mt-3 font-display text-xl sm:text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 leading-snug text-balance">
            {video.title}
          </h1>

          {/* Channel + Actions Bar */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-200/80 dark:border-zinc-800/80">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => onOpenChannel(video.channelId)}
                className="w-10 h-10 rounded-full text-white text-sm font-semibold flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                style={{ backgroundColor: video.channelAvatarColor || '#e11d48' }}
              >
                {video.channelName.slice(0, 1).toUpperCase()}
              </button>

              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => onOpenChannel(video.channelId)}
                  className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#e11d48] dark:hover:text-[#fb7185] truncate cursor-pointer max-w-full"
                >
                  <span className="truncate">{video.channelName}</span>
                  {isVerified && (
                    <span title="Verified creator" className="inline-flex shrink-0">
                      <BadgeCheck
                        className="w-4 h-4 text-sky-500"
                        aria-label="Verified creator"
                      />
                    </span>
                  )}
                </button>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-num">
                  {formatSubscribers(subscriberCount)}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onToggleSubscribe({
                    id: video.channelId,
                    name: video.channelName,
                    handle: video.channelHandle,
                    avatarColor: video.channelAvatarColor,
                  })
                }
                className={`ml-2 h-9 px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSubscribed
                    ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                    : 'bg-[#e11d48] text-white hover:bg-[#be123c]'
                }`}
              >
                {isSubscribed ? 'Subscribed' : 'Subscribe'}
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center rounded-lg overflow-hidden shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleLike(video)}
                  aria-label="Like video"
                  aria-pressed={isLiked}
                  className={`h-9 px-3.5 text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isLiked
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                      : 'bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300/70 dark:hover:bg-zinc-700'
                  }`}
                >
                  <ThumbsUp className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                  <span className="font-mono-num">{formatCountCompact(displayLikes)}</span>
                </button>
                {onToggleDislike && (
                  <button
                    type="button"
                    onClick={() => onToggleDislike(video)}
                    aria-label="Dislike video"
                    aria-pressed={isDisliked}
                    className={`h-9 px-3 text-sm font-medium flex items-center gap-1.5 border-l border-zinc-300/80 dark:border-zinc-700/80 transition-colors whitespace-nowrap cursor-pointer ${
                      isDisliked
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                        : 'bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300/70 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <ThumbsDown className={`w-4 h-4 ${isDisliked ? 'fill-current' : ''}`} />
                    {displayDislikes > 0 && (
                      <span className="font-mono-num">{formatCountCompact(displayDislikes)}</span>
                    )}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => onToggleWatchLater(video)}
                className={`h-9 px-3.5 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSavedWatchLater
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                    : 'bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300/70 dark:hover:bg-zinc-700'
                }`}
              >
                {isSavedWatchLater ? <Check className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                <span>{isSavedWatchLater ? 'Saved' : 'Watch later'}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenSavePlaylist(video)}
                className="h-9 px-3.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 text-sm font-medium flex items-center gap-2 hover:bg-zinc-300/70 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ListPlus className="w-4 h-4" />
                <span>Save</span>
              </button>

              {onAddToQueue && (
                <button
                  type="button"
                  onClick={() => onAddToQueue(video)}
                  className="h-9 px-3.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 text-sm font-medium flex items-center gap-2 hover:bg-zinc-300/70 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Clock className="w-4 h-4" />
                  <span>Queue</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setTranscriptOpen((v) => !v)}
                className={`h-9 px-3.5 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  transcriptOpen
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                    : 'bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300/70 dark:hover:bg-zinc-700'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Transcript</span>
              </button>

              {onCreateClip && (
                <button
                  type="button"
                  onClick={() => setClipOpen(true)}
                  className="h-9 px-3.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 text-sm font-medium flex items-center gap-2 hover:bg-zinc-300/70 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Scissors className="w-4 h-4" />
                  <span>Clip</span>
                </button>
              )}

              <button
                type="button"
                disabled={startingParty}
                onClick={() => void handleStartOrToggleParty()}
                className={`h-9 px-3.5 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  partyId
                    ? 'bg-[#e11d48] text-white'
                    : 'bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300/70 dark:hover:bg-zinc-700'
                }`}
              >
                <Radio className="w-4 h-4" />
                <span>{partyId ? 'Live party' : 'Watch party'}</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShareOpen((v) => !v)}
                  className="h-9 px-3.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 text-sm font-medium flex items-center gap-2 hover:bg-zinc-300/70 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>
                {shareOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-xl bg-white dark:bg-[#18181f] border border-zinc-200 dark:border-zinc-800 shadow-2xl p-4 z-30 space-y-3">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Share video link
                    </div>
                    <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeTimestamp}
                        onChange={(e) => setIncludeTimestamp(e.target.checked)}
                        className="accent-[#e11d48]"
                      />
                      <span className="font-mono-num">
                        Start at {formatClock(sampledTimeRef.current)}
                      </span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onShare(
                            video,
                            includeTimestamp ? Math.floor(sampledTimeRef.current) : undefined
                          );
                          setShareOpen(false);
                        }}
                        className="flex-1 h-8 rounded-lg bg-[#e11d48] text-white text-xs font-medium hover:bg-[#be123c] cursor-pointer"
                      >
                        Copy link
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareOpen(false)}
                        className="h-8 px-3 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShareOpen(false);
                        setQuoteCardOpen(true);
                      }}
                      className="w-full h-8 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Quote className="w-3.5 h-3.5 text-[#e11d48]" />
                      Create quote card
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  setReportTarget({
                    targetType: 'video',
                    targetId: video.id,
                    targetTitle: video.title,
                    targetSnippet: video.channelName,
                  })
                }
                aria-label="Report video"
                title="Report video"
                className="h-9 px-3 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-200 text-sm font-medium flex items-center gap-1.5 hover:bg-zinc-300/70 dark:hover:bg-zinc-700 hover:text-[#e11d48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Flag className="w-4 h-4" />
                <span>Report</span>
              </button>

              {(canManage || canEdit) && (
                <button
                  type="button"
                  onClick={() => onEditVideo(video)}
                  className="h-9 px-3 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 text-sm font-medium flex items-center gap-1.5 hover:bg-zinc-300/70 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                  <span>Edit</span>
                </button>
              )}

              {(canManage || (canDeleteVideo ? canDeleteVideo(video) : false)) && (
                <button
                  type="button"
                  onClick={() => onDeleteVideo(video)}
                  className="h-9 px-3.5 rounded-lg bg-[#e11d48]/12 text-[#e11d48] hover:bg-[#e11d48] hover:text-white text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>

          {/* Timestamped Emoji Reaction Strip */}
          <div className="mt-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 mr-1">
                React at <span className="font-mono-num">{formatClock(liveTime)}</span>:
              </span>
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => void handleReact(emoji)}
                  title={`React ${emoji} at ${formatClock(liveTime)}`}
                  className="w-8 h-8 rounded-full bg-zinc-200/70 dark:bg-zinc-800/80 hover:bg-zinc-300 dark:hover:bg-zinc-700 hover:scale-110 transition-transform text-base flex items-center justify-center cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
            {reactions.length > 0 && (
              <span className="text-xs font-mono-num text-zinc-500 dark:text-zinc-400">
                {reactions.length} timeline {reactions.length === 1 ? 'reaction' : 'reactions'}
              </span>
            )}
          </div>

          {/* Expandable Description Box with Clickable Timestamps */}
          <div className="mt-4 rounded-xl bg-zinc-100 dark:bg-[#141418] border border-zinc-200/70 dark:border-zinc-800/70 p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-2">
              <span className="font-mono-num">{formatViews(video.viewsCount)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatTimeAgo(video.createdAtMs)}</span>
              <span aria-hidden="true">·</span>
              <span>{video.category}</span>
            </div>
            <p
              className={`text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-line ${
                descExpanded ? '' : 'line-clamp-3'
              }`}
            >
              <RichTextWithTimestamps
                text={video.description || 'No description provided for this video.'}
                onSeek={handleTimestampSeek}
              />
            </p>
            {video.description && video.description.length > 160 && (
              <button
                type="button"
                onClick={() => setDescExpanded((v) => !v)}
                className="mt-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#e11d48] cursor-pointer"
              >
                {descExpanded ? 'Show less' : 'Show more'}
              </button>
            )}

            {displayTags.length > 0 && (
              <div className="mt-3 pt-3 border-t border-zinc-200/70 dark:border-zinc-800/70 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {displayTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectTag?.(tag)}
                    className="text-xs font-medium text-[#e11d48] hover:underline cursor-pointer"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Comments / Timestamped Personal Notes Tabs */}
          <section className="mt-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200/80 dark:border-zinc-800 pb-3">
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => setActivePanel('comments')}
                  className={`font-display text-base font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                    activePanel === 'comments'
                      ? 'text-zinc-950 dark:text-zinc-50'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Comments</span>
                  <span className="text-xs font-mono-num font-normal text-zinc-400">
                    {comments.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActivePanel('notes')}
                  className={`font-display text-base font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                    activePanel === 'notes'
                      ? 'text-zinc-950 dark:text-zinc-50'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <NotebookPen className="w-4 h-4" />
                  <span>My notes</span>
                  <span className="text-xs font-mono-num font-normal text-zinc-400">
                    {notes.length}
                  </span>
                </button>
              </div>

              {activePanel === 'comments' && (
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70">
                  <button
                    type="button"
                    onClick={() => setCommentSort('top')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      commentSort === 'top'
                        ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Top
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommentSort('newest')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      commentSort === 'newest'
                        ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Newest
                  </button>
                </div>
              )}
            </div>

            {activePanel === 'notes' ? (
              <div className="mt-4 space-y-4">
                <form onSubmit={handleAddNote} className="space-y-2">
                  <textarea
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    maxLength={500}
                    rows={2}
                    placeholder={`Add a private note at ${formatClock(liveTime)}...`}
                    className="w-full rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48] resize-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-num">
                      Saved privately at {formatClock(liveTime)}
                      {!user ? ' (this browser)' : ''}
                    </span>
                    <button
                      type="submit"
                      disabled={savingNote || !noteInput.trim()}
                      className="h-8 px-4 rounded-lg bg-[#e11d48] text-white text-xs font-medium hover:bg-[#be123c] disabled:opacity-45 cursor-pointer"
                    >
                      {savingNote ? 'Saving...' : 'Save note'}
                    </button>
                  </div>
                </form>

                {notes.length === 0 ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    No personal notes on this video yet. Capture key moments as you watch.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {notes.map((n) => (
                      <li
                        key={n.id}
                        className="rounded-xl bg-zinc-100 dark:bg-[#141418] border border-zinc-200/70 dark:border-zinc-800/70 px-3.5 py-2.5 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleTimestampSeek(n.timestampSeconds)}
                            className="font-mono-num text-xs font-semibold text-[#e11d48] hover:underline shrink-0 mt-0.5 cursor-pointer"
                          >
                            {formatClock(n.timestampSeconds)}
                          </button>
                          <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                            {n.text}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteNote(n.id)}
                          aria-label="Delete note"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-[#e11d48] hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <>
                <form onSubmit={handleSubmitComment} className="mt-4 flex gap-3 items-start">
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-zinc-300 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-sm font-semibold flex items-center justify-center shrink-0">
                    {user?.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'You'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      (user?.displayName || 'G').slice(0, 1).toUpperCase()
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <textarea
                      value={commentInput}
                      onChange={(e) => setCommentInput(e.target.value)}
                      maxLength={1000}
                      rows={2}
                      placeholder={
                        user
                          ? 'Add a comment (02:14 timestamps & @mentions supported)...'
                          : 'Sign in with Google to leave a comment...'
                      }
                      className="w-full rounded-lg bg-transparent border-b border-zinc-300 dark:border-zinc-700 focus:border-[#e11d48] dark:focus:border-[#e11d48] px-1 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none resize-none transition-colors"
                    />
                    {(() => {
                      const mentionState = getMentionSuggestions(commentInput);
                      if (!mentionState) return null;
                      return (
                        <div className="mt-1 rounded-xl bg-white dark:bg-[#18181f] border border-zinc-200 dark:border-zinc-800 shadow-lg py-1 max-w-xs z-20">
                          {mentionState.matches.map((m) => (
                            <button
                              key={m.handle}
                              type="button"
                              onClick={() =>
                                setCommentInput((prev) => applyMention(prev, m.handle))
                              }
                              className="w-full px-3 py-1.5 text-left text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <span className="font-semibold text-sky-600 dark:text-sky-400">
                                @{m.handle}
                              </span>
                              <span className="text-zinc-500 dark:text-zinc-400 truncate">
                                {m.label}
                              </span>
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <span className="text-xs text-zinc-400 font-mono-num">
                        {commentInput.length}/1000
                      </span>
                      <div className="flex items-center gap-2">
                        {commentInput && (
                          <button
                            type="button"
                            onClick={() => setCommentInput('')}
                            className="h-8 px-3 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={submitting || (Boolean(user) && !commentInput.trim())}
                          className="h-8 px-4 rounded-lg bg-[#e11d48] text-white text-xs font-medium hover:bg-[#be123c] transition-colors disabled:opacity-45 cursor-pointer"
                        >
                          {user ? (submitting ? 'Posting...' : 'Comment') : 'Sign in to comment'}
                        </button>
                      </div>
                    </div>
                  </div>
                </form>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
                    <input
                      type="text"
                      value={commentSearch}
                      onChange={(e) => setCommentSearch(e.target.value)}
                      placeholder="Search comments or authors..."
                      className="w-full h-9 pl-8 pr-3 rounded-lg bg-zinc-100 dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
                    />
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'timestamps', label: 'Timestamps' },
                        { id: 'replies', label: 'Replies' },
                        { id: 'pinned', label: 'Pinned' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCommentFilter(opt.id)}
                        className={`h-8 px-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                          commentFilter === opt.id
                            ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                            : 'bg-zinc-200/70 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-5 space-y-5">
                  {loadingComments ? (
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading comments...</p>
                  ) : topLevelComments.length === 0 ? (
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">
                      {comments.length > 0
                        ? 'No comments match your search or filter.'
                        : 'No comments yet. Start the discussion above.'}
                    </p>
                  ) : (
                    topLevelComments.map((c) => renderCommentItem(c))
                  )}
                </div>
              </>
            )}
          </section>
        </div>

        {/* Watch Party + Transcript Drawer + Up Next / Active Playlist Queue */}
        <aside className="space-y-4">
          {party && (
            <WatchPartyPanel
              party={party}
              isHost={isPartyHost}
              onCopyInvite={handleCopyPartyInvite}
              onLeave={() => {
                setPartyId(undefined);
                setParty(null);
                onPartyChange?.(undefined);
              }}
              onEndParty={async () => {
                if (partyId) await endWatchParty(partyId);
                setPartyId(undefined);
                setParty(null);
                onPartyChange?.(undefined);
              }}
            />
          )}

          {transcriptOpen && (
            <TranscriptPanel
              cues={subtitleCues}
              currentTime={liveTime}
              onSeek={handleTimestampSeek}
              onClose={() => setTranscriptOpen(false)}
            />
          )}

          {clipOpen && onCreateClip && (
            <ClipTrimmerModal
              video={video}
              initialTime={liveTime}
              onClose={() => setClipOpen(false)}
              onCreateClip={onCreateClip}
            />
          )}

          {quoteCardOpen && (
            <QuoteCardModal
              video={video}
              timestampSeconds={sampledTimeRef.current}
              onClose={() => setQuoteCardOpen(false)}
              onNotify={onNotify}
            />
          )}

          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight truncate">
              {activePlaylist ? `Playlist: ${activePlaylist.name}` : 'Up next'}
            </h2>
            <button
              type="button"
              role="switch"
              aria-checked={autoplay}
              onClick={onToggleAutoplay}
              className="flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer shrink-0"
            >
              <span>Autoplay</span>
              <span
                className={`relative w-8 h-4.5 rounded-full transition-colors flex items-center px-0.5 ${
                  autoplay ? 'bg-[#e11d48]' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                    autoplay ? 'translate-x-3.5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>
          <div className="space-y-3.5">
            {upNext.map((item) => (
              <VideoCard
                key={item.id}
                video={item}
                isVerified={verifiedChannelIds?.has(item.channelId)}
                compact
                progressSeconds={progressByVideoId.get(item.id) ?? 0}
                onPlay={(v) => onPlayVideo(v, activePlaylist?.id)}
                onOpenChannel={onOpenChannel}
                onAddToQueue={onAddToQueue}
                onHideVideo={onHideVideo}
                onMuteChannel={onMuteChannel}
                onDeleteVideo={
                  canDeleteVideo && canDeleteVideo(item) ? onDeleteVideo : undefined
                }
              />
            ))}
          </div>
        </aside>
      </div>

      {reportTarget && (
        <ReportModal
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          videoId={video.id}
          targetTitle={reportTarget.targetTitle}
          targetSnippet={reportTarget.targetSnippet}
          onClose={() => setReportTarget(null)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
