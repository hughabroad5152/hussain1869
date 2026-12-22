import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  BarChart2,
  Copy,
  ExternalLink,
  Heart,
  ListVideo,
  MessageSquare,
  Play,
  Plus,
  Send,
  Sparkles,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { getCuratedChannelById } from '../data/curatedVideos';
import { isAdminUser } from '../lib/admin';
import { getBannerGradientClass } from '../lib/banners';
import { formatSubscribers, formatTimeAgo, formatViews } from '../lib/format';
import {
  loadChannelOverride,
  loadLikedPostIds,
  loadPollVotes,
  saveLikedPostIds,
  savePollVote,
} from '../lib/guestStore';
import {
  createChannelSupporter,
  deleteChannelSupporter,
  fetchChannelSupporters,
} from '../services/moderationService';
import {
  createChannelPost,
  deleteChannelPost,
  fetchChannelPosts,
  fetchPublicChannel,
  togglePostLike,
} from '../services/videoService';
import {
  ChannelSummary,
  ChannelSupporter,
  CommunityPost,
  Playlist,
  SupporterBadge,
  Video,
} from '../types';
import { useAuth } from './FirebaseProvider';
import { ThumbnailArt } from './ThumbnailArt';
import { VideoCard } from './VideoCard';

type ChannelTab = 'videos' | 'playlists' | 'community' | 'supporters' | 'about';

interface ChannelViewProps {
  channelId: string;
  videos: Video[];
  playlists?: Playlist[];
  allVideos?: Video[];
  isSubscribed: boolean;
  isVerified?: boolean;
  watchLaterIds: Set<string>;
  progressByVideoId?: Map<string, number>;
  onBack: () => void;
  onPlayVideo: (video: Video, startAt?: number, playlistId?: string) => void;
  onOpenPlaylist?: (playlistId: string) => void;
  onToggleWatchLater: (video: Video) => void;
  onAddToQueue?: (video: Video) => void;
  onHideVideo?: (video: Video) => void;
  onMuteChannel?: (channelId: string, channelName: string) => void;
  canDeleteVideo?: (video: Video) => boolean;
  onDeleteVideo?: (video: Video) => void;
  onToggleSubscribe: (channel: {
    id: string;
    name: string;
    handle: string;
    avatarColor: string;
  }) => void;
  onNotify?: (msg: string) => void;
}

export function ChannelView({
  channelId,
  videos,
  playlists = [],
  allVideos = [],
  isSubscribed,
  isVerified = false,
  watchLaterIds,
  progressByVideoId,
  onBack,
  onPlayVideo,
  onOpenPlaylist,
  onToggleWatchLater,
  onAddToQueue,
  onHideVideo,
  onMuteChannel,
  canDeleteVideo,
  onDeleteVideo,
  onToggleSubscribe,
  onNotify,
}: ChannelViewProps) {
  const { user, signIn } = useAuth();
  const curated = getCuratedChannelById(channelId);
  const firstVideo = videos[0];
  const [remoteChannel, setRemoteChannel] = useState<ChannelSummary | null>(null);
  const [activeTab, setActiveTab] = useState<ChannelTab>('videos');

  // Community posts & polls
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [postText, setPostText] = useState('');
  const [showPollFields, setShowPollFields] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [publishingPost, setPublishingPost] = useState(false);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(
    () => new Set(loadLikedPostIds())
  );
  const [pollVotes, setPollVotes] = useState<Record<string, number>>(() => loadPollVotes());

  // Supporters / tip jar shoutouts
  const [supporters, setSupporters] = useState<ChannelSupporter[]>([]);
  const [loadingSupporters, setLoadingSupporters] = useState(false);
  const [supporterBadge, setSupporterBadge] = useState<SupporterBadge>('supporter');
  const [supporterMessage, setSupporterMessage] = useState('');
  const [postingSupporter, setPostingSupporter] = useState(false);

  const myChannelId = user ? `ch_${user.uid.slice(0, 20).replace(/[^a-zA-Z0-9_-]/g, '')}` : '';
  const isOwner = Boolean(user && myChannelId === channelId);
  const isAdmin = isAdminUser(user);

  useEffect(() => {
    setActiveTab('videos');
    let active = true;
    setRemoteChannel(null);
    if (!curated) {
      fetchPublicChannel(channelId)
        .then((ch) => {
          if (active && ch) setRemoteChannel(ch);
        })
        .catch(() => {
          // Fallback to local override or video metadata
        });
    }
    return () => {
      active = false;
    };
  }, [channelId, curated]);

  useEffect(() => {
    if (activeTab !== 'community') return;
    let active = true;
    setLoadingPosts(true);
    fetchChannelPosts(channelId)
      .then((list) => {
        if (active) setPosts(list);
      })
      .catch(() => {
        if (active) setPosts([]);
      })
      .finally(() => {
        if (active) setLoadingPosts(false);
      });
    return () => {
      active = false;
    };
  }, [channelId, activeTab]);

  useEffect(() => {
    if (activeTab !== 'supporters') return;
    let active = true;
    setLoadingSupporters(true);
    fetchChannelSupporters(channelId)
      .then((list) => {
        if (active) setSupporters(list);
      })
      .catch(() => {
        if (active) setSupporters([]);
      })
      .finally(() => {
        if (active) setLoadingSupporters(false);
      });
    return () => {
      active = false;
    };
  }, [channelId, activeTab]);

  const override = useMemo(() => loadChannelOverride(channelId), [channelId]);

  const name =
    override?.name ??
    remoteChannel?.name ??
    curated?.name ??
    firstVideo?.channelName ??
    'Creator Channel';
  const handle =
    override?.handle ??
    remoteChannel?.handle ??
    curated?.handle ??
    firstVideo?.channelHandle ??
    '@creator';
  const avatarColor =
    override?.avatarColor ??
    remoteChannel?.avatarColor ??
    curated?.avatarColor ??
    firstVideo?.channelAvatarColor ??
    '#e11d48';
  const bio =
    override?.bio ||
    remoteChannel?.bio ||
    curated?.bio ||
    'Independent creator publishing original films and essays on KinoFrame.';
  const bannerStyle = override?.bannerStyle ?? remoteChannel?.bannerStyle ?? 'slate';
  const bannerUrl = override?.bannerUrl ?? remoteChannel?.bannerUrl ?? '';
  const trailerVideoId = override?.trailerVideoId ?? remoteChannel?.trailerVideoId ?? '';
  const rawTipUrl = override?.tipUrl ?? remoteChannel?.tipUrl ?? '';
  const tipUrl = /^https?:\/\//i.test(rawTipUrl.trim()) ? rawTipUrl.trim() : '';

  const featuredTrailer = useMemo(() => {
    if (!trailerVideoId) return null;
    return videos.find((v) => v.id === trailerVideoId) ?? null;
  }, [videos, trailerVideoId]);

  const featuredCollections = useMemo(() => {
    const groups = new Map<string, Video[]>();
    for (const v of videos) {
      const cat = v.category || 'Cinema';
      const bucket = groups.get(cat);
      if (bucket) bucket.push(v);
      else groups.set(cat, [v]);
    }
    const shelves = Array.from(groups.entries())
      .filter(([, list]) => list.length >= 2)
      .map(([category, items]) => ({
        category,
        items: [...items].sort((a, b) => b.viewsCount - a.viewsCount).slice(0, 8),
      }))
      .sort((a, b) => b.items.length - a.items.length);
    return shelves.length >= 2 ? shelves : [];
  }, [videos]);

  const totalViews = videos.reduce((acc, v) => acc + v.viewsCount, 0);
  const totalLikes = videos.reduce((acc, v) => acc + v.likesCount, 0);
  const subscriberCount =
    (curated?.subscribersCount ?? remoteChannel?.subscribersCount ?? 1240) + (isSubscribed ? 1 : 0);

  const channelVideoIds = useMemo(() => new Set(videos.map((v) => v.id)), [videos]);
  const channelPlaylists = useMemo(
    () =>
      playlists.filter((pl) => pl.videoIds.some((id) => channelVideoIds.has(id))),
    [playlists, channelVideoIds]
  );

  const copyHandle = () => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(handle).catch(() => {});
    }
    onNotify?.(`Copied ${handle} to clipboard.`);
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanText = postText.trim();
    if (!cleanText || !isOwner) return;
    const cleanOpts = showPollFields
      ? pollOptions.map((o) => o.trim()).filter(Boolean).slice(0, 4)
      : [];
    setPublishingPost(true);
    try {
      const created = await createChannelPost(channelId, cleanText, cleanOpts);
      setPosts((prev) => [created, ...prev]);
      setPostText('');
      setPollOptions(['', '']);
      setShowPollFields(false);
      onNotify?.('Community post published.');
    } catch {
      onNotify?.('Could not publish post.');
    } finally {
      setPublishingPost(false);
    }
  };

  const handleTogglePostLike = async (post: CommunityPost) => {
    const alreadyLiked = likedPostIds.has(post.id);
    const nextSet = new Set(likedPostIds);
    if (alreadyLiked) nextSet.delete(post.id);
    else nextSet.add(post.id);
    setLikedPostIds(nextSet);
    saveLikedPostIds(Array.from(nextSet));

    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, likesCount: Math.max(0, p.likesCount + (alreadyLiked ? -1 : 1)) }
          : p
      )
    );

    if (user) {
      try {
        await togglePostLike(channelId, post.id, alreadyLiked);
      } catch {
        // Optimistic state remains responsive
      }
    }
  };

  const handleVotePoll = (postId: string, optionIdx: number) => {
    savePollVote(postId, optionIdx);
    setPollVotes((prev) => ({ ...prev, [postId]: optionIdx }));
    onNotify?.('Vote recorded.');
  };

  const handleDeletePost = async (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    try {
      await deleteChannelPost(channelId, postId);
      onNotify?.('Post deleted.');
    } catch {
      onNotify?.('Could not delete post.');
    }
  };

  const handlePostSupporter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    const msg = supporterMessage.trim();
    if (!msg) return;
    setPostingSupporter(true);
    try {
      const created = await createChannelSupporter({
        channelId,
        badge: supporterBadge,
        message: msg,
      });
      setSupporters((prev) => [created, ...prev]);
      setSupporterMessage('');
      onNotify?.('Thanks for supporting this creator!');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not post shoutout.');
    } finally {
      setPostingSupporter(false);
    }
  };

  const handleDeleteSupporter = async (supporterId: string) => {
    setSupporters((prev) => prev.filter((s) => s.id !== supporterId));
    try {
      await deleteChannelSupporter(channelId, supporterId);
      onNotify?.('Shoutout removed.');
    } catch {
      onNotify?.('Could not remove shoutout.');
    }
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to feed
      </button>

      {/* Custom Channel Banner Header */}
      <div className="relative w-full h-36 sm:h-48 lg:h-56 rounded-2xl overflow-hidden mb-6 bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800/70">
        {bannerUrl ? (
          <img
            src={bannerUrl}
            alt={`${name} banner`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className={`w-full h-full bg-gradient-to-r ${getBannerGradientClass(bannerStyle)}`} />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6">
        <div
          className="w-20 h-20 rounded-full text-white font-display text-3xl font-bold flex items-center justify-center shrink-0 ring-4 ring-[#f8f8f9] dark:ring-[#0b0b0e] -mt-10 sm:-mt-0 relative z-10"
          style={{ backgroundColor: avatarColor }}
        >
          {name.slice(0, 1).toUpperCase()}
        </div>

        <div className="flex-1 min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
            <span className="truncate">{name}</span>
            {isVerified && (
              <span title="Verified creator" className="inline-flex shrink-0">
                <BadgeCheck
                  className="w-5 h-5 text-sky-500"
                  aria-label="Verified creator"
                />
              </span>
            )}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <span>{handle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{formatSubscribers(subscriberCount)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{videos.length} videos</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{formatViews(totalViews)}</span>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
            {bio}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
          {tipUrl && (
            <a
              href={tipUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-4 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Heart className="w-4 h-4 fill-current" />
              Support creator
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          )}
          <button
            type="button"
            onClick={() =>
              onToggleSubscribe({
                id: channelId,
                name,
                handle,
                avatarColor,
              })
            }
            className={`h-10 px-5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              isSubscribed
                ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                : 'bg-[#e11d48] text-white hover:bg-[#be123c]'
            }`}
          >
            {isSubscribed ? 'Subscribed' : 'Subscribe'}
          </button>
        </div>
      </div>

      {/* Underline Tab Bar */}
      <div className="flex items-center gap-6 border-b border-zinc-200/80 dark:border-zinc-800/80 mb-6 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'videos', label: 'Videos' },
            { id: 'playlists', label: 'Playlists' },
            { id: 'community', label: 'Community' },
            { id: 'supporters', label: 'Supporters' },
            { id: 'about', label: 'About' },
          ] as { id: ChannelTab; label: string }[]
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#e11d48] text-zinc-950 dark:text-zinc-50'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'videos' ? (
        videos.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400 py-12 text-center">
            No videos published on this channel yet.
          </p>
        ) : (
          <div className="space-y-8">
            {/* Featured Channel Trailer */}
            {featuredTrailer && (
              <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-[360px_minmax(0,1fr)] gap-5 items-center">
                <button
                  type="button"
                  onClick={() => onPlayVideo(featuredTrailer, 0)}
                  className="group relative aspect-video w-full rounded-xl overflow-hidden bg-zinc-900 cursor-pointer"
                >
                  <ThumbnailArt
                    src={featuredTrailer.thumbnailUrl}
                    theme={featuredTrailer.thumbnailTheme}
                    title={featuredTrailer.title}
                    category={featuredTrailer.category}
                  />
                  <span className="absolute inset-0 bg-black/30 group-hover:bg-black/45 transition-colors flex items-center justify-center">
                    <span className="w-12 h-12 rounded-full bg-[#e11d48] text-white flex items-center justify-center shadow-lg">
                      <Play className="w-5 h-5 fill-white ml-0.5" />
                    </span>
                  </span>
                </button>
                <div className="min-w-0 space-y-2">
                  <div className="text-xs font-medium text-[#e11d48]">Channel trailer</div>
                  <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50 line-clamp-2">
                    {featuredTrailer.title}
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-num">
                    {formatViews(featuredTrailer.viewsCount)} · {formatTimeAgo(featuredTrailer.createdAtMs)} · {featuredTrailer.duration}
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-300 line-clamp-3 leading-relaxed">
                    {featuredTrailer.description}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onPlayVideo(featuredTrailer, 0)}
                      className="h-9 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-700 dark:hover:bg-zinc-200 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Watch trailer
                    </button>
                    {onDeleteVideo && canDeleteVideo?.(featuredTrailer) && (
                      <button
                        type="button"
                        onClick={() => onDeleteVideo(featuredTrailer)}
                        className="h-9 px-3.5 rounded-lg bg-[#e11d48]/12 text-[#e11d48] hover:bg-[#e11d48] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Featured collections / series shelves */}
            {featuredCollections.length > 0 && (
              <div className="space-y-6">
                {featuredCollections.map((shelf) => (
                  <section key={shelf.category} className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#e11d48]" />
                        {shelf.category} series
                      </h2>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-num">
                        {shelf.items.length} videos
                      </span>
                    </div>
                    <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1">
                      {shelf.items.map((v) => {
                        const prog = progressByVideoId?.get(v.id) ?? 0;
                        return (
                          <div key={`shelf-${shelf.category}-${v.id}`} className="w-[235px] sm:w-[260px] shrink-0">
                            <VideoCard
                              video={v}
                              isVerified={isVerified}
                              progressSeconds={prog}
                              onPlay={(vid) => onPlayVideo(vid, prog)}
                              isSavedWatchLater={watchLaterIds.has(v.id)}
                              onToggleWatchLater={onToggleWatchLater}
                              onAddToQueue={onAddToQueue}
                              onHideVideo={onHideVideo}
                              onMuteChannel={onMuteChannel}
                              onDeleteVideo={
                                onDeleteVideo && canDeleteVideo?.(v) ? onDeleteVideo : undefined
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-x-5 gap-y-8">
              {videos.map((v) => {
                const prog = progressByVideoId?.get(v.id) ?? 0;
                return (
                  <VideoCard
                    key={v.id}
                    video={v}
                    isVerified={isVerified}
                    progressSeconds={prog}
                    onPlay={(vid) => onPlayVideo(vid, prog)}
                    isSavedWatchLater={watchLaterIds.has(v.id)}
                    onToggleWatchLater={onToggleWatchLater}
                    onAddToQueue={onAddToQueue}
                    onHideVideo={onHideVideo}
                    onMuteChannel={onMuteChannel}
                    onDeleteVideo={
                      onDeleteVideo && canDeleteVideo?.(v) ? onDeleteVideo : undefined
                    }
                  />
                );
              })}
            </div>
          </div>
        )
      ) : activeTab === 'playlists' ? (
        channelPlaylists.length === 0 ? (
          <div className="py-14 text-center">
            <ListVideo className="w-9 h-9 mx-auto text-zinc-400 mb-2.5" />
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              No playlists include videos from this channel yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {channelPlaylists.map((pl) => {
              const firstVid = pl.videoIds
                .map((id) => allVideos.find((v) => v.id === id) ?? videos.find((v) => v.id === id))
                .find(Boolean);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    if (onOpenPlaylist) onOpenPlaylist(pl.id);
                    else if (firstVid) onPlayVideo(firstVid, 0, pl.id);
                  }}
                  className="group text-left flex flex-col cursor-pointer"
                >
                  <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-zinc-200 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800/70">
                    {firstVid ? (
                      <ThumbnailArt
                        src={firstVid.thumbnailUrl}
                        theme={firstVid.thumbnailTheme}
                        title={pl.name}
                        category="Playlist"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-400">
                        <ListVideo className="w-8 h-8" />
                      </div>
                    )}
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/80 text-white text-[11px] font-mono-num">
                      {pl.videoIds.length} {pl.videoIds.length === 1 ? 'video' : 'videos'}
                    </span>
                  </div>
                  <div className="mt-2.5 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#e11d48] truncate">
                    {pl.name}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                    {pl.description || 'Playlist'}
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : activeTab === 'community' ? (
        <div className="max-w-2xl space-y-6">
          {isOwner && (
            <form
              onSubmit={handlePublishPost}
              className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                <MessageSquare className="w-4 h-4 text-[#e11d48]" />
                <span>Share an update or poll with viewers</span>
              </div>
              <textarea
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                maxLength={1200}
                rows={3}
                placeholder="Ask your audience a question, tease your next upload, or drop a quick note..."
                className="w-full rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48] resize-none"
              />

              {showPollFields && (
                <div className="space-y-2 pt-1">
                  {pollOptions.map((opt, idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={opt}
                      maxLength={80}
                      onChange={(e) =>
                        setPollOptions((prev) =>
                          prev.map((v, i) => (i === idx ? e.target.value : v))
                        )
                      }
                      placeholder={`Poll option ${idx + 1}`}
                      className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs focus:outline-none focus:border-[#e11d48]"
                    />
                  ))}
                  {pollOptions.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="text-xs font-medium text-[#e11d48] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add option
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPollFields((v) => !v)}
                  className="h-8 px-3 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  <BarChart2 className="w-3.5 h-3.5" />
                  {showPollFields ? 'Remove poll' : 'Add poll'}
                </button>
                <button
                  type="submit"
                  disabled={publishingPost || !postText.trim()}
                  className="h-8 px-4 rounded-lg bg-[#e11d48] text-white text-xs font-medium hover:bg-[#be123c] disabled:opacity-45 cursor-pointer"
                >
                  {publishingPost ? 'Posting...' : 'Post update'}
                </button>
              </div>
            </form>
          )}

          {loadingPosts ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8">Loading community posts...</p>
          ) : posts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 py-14 px-6 text-center space-y-2">
              <MessageSquare className="w-8 h-8 mx-auto text-zinc-400" />
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {isOwner
                  ? 'No community updates yet. Publish your first post or poll above.'
                  : 'This creator has not shared any community posts yet.'}
              </p>
              {!user && (
                <button
                  type="button"
                  onClick={() => void signIn()}
                  className="mt-2 h-8 px-3.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium cursor-pointer"
                >
                  Sign in
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => {
                const liked = likedPostIds.has(post.id);
                const selectedVote = pollVotes[post.id];
                const hasPoll = Boolean(post.pollOptions && post.pollOptions.length >= 2);
                const canDelete = Boolean(user && user.uid === post.authorId);

                return (
                  <article
                    key={post.id}
                    className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span
                          className="w-9 h-9 rounded-full text-white text-sm font-semibold flex items-center justify-center shrink-0"
                          style={{ backgroundColor: avatarColor }}
                        >
                          {name.slice(0, 1).toUpperCase()}
                        </span>
                        <div>
                          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {name}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">
                            {formatTimeAgo(post.createdAtMs)}
                          </div>
                        </div>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post.id)}
                          aria-label="Delete post"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-[#e11d48] hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                      {post.text}
                    </p>

                    {hasPoll && (
                      <div className="space-y-2 pt-1">
                        {post.pollOptions!.map((option, idx) => {
                          const isVoted = selectedVote === idx;
                          const hasVoted = selectedVote !== undefined;
                          const simulatedPct = hasVoted ? (isVoted ? 100 : 0) : 0;
                          return (
                            <button
                              key={`${post.id}-opt-${idx}`}
                              type="button"
                              onClick={() => handleVotePoll(post.id, idx)}
                              className={`relative w-full text-left px-3.5 py-2.5 rounded-lg border text-xs font-medium overflow-hidden transition-colors cursor-pointer ${
                                isVoted
                                  ? 'border-[#e11d48] text-zinc-950 dark:text-white'
                                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500'
                              }`}
                            >
                              {hasVoted && (
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-y-0 left-0 bg-[#e11d48]/15 transition-all"
                                  style={{ width: `${simulatedPct}%` }}
                                />
                              )}
                              <span className="relative flex items-center justify-between gap-2">
                                <span>{option}</span>
                                {isVoted && (
                                  <span className="text-[#e11d48] font-semibold">Selected</span>
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="pt-1 flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => void handleTogglePostLike(post)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          liked
                            ? 'text-[#e11d48]'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                        }`}
                      >
                        <ThumbsUp className={`w-3.5 h-3.5 ${liked ? 'fill-current' : ''}`} />
                        <span className="font-mono-num">{post.likesCount}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : activeTab === 'supporters' ? (
        <div className="max-w-2xl space-y-6">
          {tipUrl && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                  <Heart className="w-4 h-4 text-amber-500 fill-amber-500" />
                  Tip jar for {name}
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-300">
                  Support this creator directly on their external tip page, then leave a shoutout below.
                </p>
              </div>
              <a
                href={tipUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-4 rounded-lg bg-amber-500 hover:bg-amber-600 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                Open tip link
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          <form
            onSubmit={handlePostSupporter}
            className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <Award className="w-4 h-4 text-amber-500" />
              <span>Leave a supporter shoutout</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'supporter', label: 'Supporter' },
                  { id: 'patron', label: 'Patron' },
                  { id: 'vip', label: 'VIP' },
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSupporterBadge(b.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    supporterBadge === b.id
                      ? b.id === 'vip'
                        ? 'bg-[#e11d48] text-white'
                        : 'bg-amber-500 text-zinc-950'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <textarea
              value={supporterMessage}
              onChange={(e) => setSupporterMessage(e.target.value)}
              maxLength={240}
              rows={2}
              placeholder="Write a short thank-you note or shoutout..."
              className="w-full rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#e11d48] resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-500 font-mono-num">
                {supporterMessage.length}/240
              </span>
              <button
                type="submit"
                disabled={postingSupporter || (Boolean(user) && !supporterMessage.trim())}
                className="h-8 px-4 rounded-lg bg-[#e11d48] text-white text-xs font-medium hover:bg-[#be123c] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {user ? (postingSupporter ? 'Posting...' : 'Post shoutout') : 'Sign in to post'}
              </button>
            </div>
          </form>

          {loadingSupporters ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8">Loading supporters...</p>
          ) : supporters.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 py-14 px-6 text-center space-y-2">
              <Heart className="w-8 h-8 mx-auto text-zinc-400" />
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Be the first to leave a supporter shoutout for {name}.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {supporters.map((s) => {
                const canDelete = Boolean(user && (user.uid === s.userId || isAdmin));
                const badgeClass =
                  s.badge === 'vip'
                    ? 'bg-[#e11d48]/15 text-[#e11d48]'
                    : s.badge === 'patron'
                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
                return (
                  <article
                    key={s.id}
                    className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                          {s.displayName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide inline-flex items-center gap-1 ${badgeClass}`}
                        >
                          <Award className="w-3 h-3" />
                          {s.badge}
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {formatTimeAgo(s.createdAtMs)}
                        </span>
                      </div>
                      <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                        {s.message}
                      </p>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteSupporter(s.id)}
                        aria-label="Remove shoutout"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-[#e11d48] hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-8 max-w-4xl">
          <div className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Description
            </h2>
            <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
              {bio}
            </p>
            <div className="pt-2 flex items-center gap-3">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-num">
                Handle: {handle}
              </span>
              <button
                type="button"
                onClick={copyHandle}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#e11d48] hover:text-[#be123c] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy handle
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50 pb-2 border-b border-zinc-200/70 dark:border-zinc-800/70">
              Channel stats
            </h3>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500 dark:text-zinc-400">Subscribers</span>
              <span className="font-mono-num font-medium text-zinc-900 dark:text-zinc-100">
                {formatSubscribers(subscriberCount).replace(' subscribers', '')}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500 dark:text-zinc-400">Videos</span>
              <span className="font-mono-num font-medium text-zinc-900 dark:text-zinc-100">
                {videos.length}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500 dark:text-zinc-400">Total views</span>
              <span className="font-mono-num font-medium text-zinc-900 dark:text-zinc-100">
                {totalViews.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500 dark:text-zinc-400">Total likes</span>
              <span className="font-mono-num font-medium text-zinc-900 dark:text-zinc-100">
                {totalLikes.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
