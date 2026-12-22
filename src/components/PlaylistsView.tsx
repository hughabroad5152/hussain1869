import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  GripVertical,
  ListVideo,
  Pencil,
  Play,
  Plus,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Playlist, SharedPlaylist, Video } from '../types';
import { ThumbnailArt } from './ThumbnailArt';
import { VideoCard } from './VideoCard';

interface PlaylistsViewProps {
  playlists: Playlist[];
  allVideos: Video[];
  selectedPlaylistId?: string;
  inviteCode?: string;
  sharedPlaylist?: SharedPlaylist | null;
  onSelectPlaylist: (playlistId: string | undefined, invite?: string) => void;
  onPlayVideo: (video: Video, playlistId?: string) => void;
  onOpenChannel: (channelId: string) => void;
  onCreatePlaylist: (name: string, description: string) => Promise<void>;
  onUpdatePlaylist: (
    playlistId: string,
    updates: { name: string; description: string; videoIds: string[] }
  ) => Promise<void>;
  onToggleCollaboration?: (playlist: Playlist) => Promise<void>;
  onUpdateSharedPlaylistVideos?: (
    playlistId: string,
    inviteCode: string,
    videoIds: string[]
  ) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
  canDeleteVideo?: (video: Video) => boolean;
  onDeleteVideo?: (video: Video) => void;
}

export function PlaylistsView({
  playlists,
  allVideos,
  selectedPlaylistId,
  inviteCode,
  sharedPlaylist = null,
  onSelectPlaylist,
  onPlayVideo,
  onOpenChannel,
  onCreatePlaylist,
  onUpdatePlaylist,
  onToggleCollaboration,
  onUpdateSharedPlaylistVideos,
  onDeletePlaylist,
  canDeleteVideo,
  onDeleteVideo,
}: PlaylistsViewProps) {
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (text: string, key: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const [addVideoId, setAddVideoId] = useState('');

  const buildPlaylistShareUrl = (plId: string, code?: string) => {
    try {
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('playlist', plId);
      if (code) url.searchParams.set('invite', code);
      return url.toString();
    } catch {
      return code ? `?playlist=${plId}&invite=${code}` : `?playlist=${plId}`;
    }
  };

  const buildPlaylistSummaryCard = (pl: Playlist) => {
    const titles = pl.videoIds
      .map((id, i) => {
        const v = allVideos.find((item) => item.id === id);
        return v ? `${i + 1}. ${v.title}` : null;
      })
      .filter(Boolean)
      .slice(0, 8)
      .join('\n');
    return `${pl.name} (${pl.videoIds.length} videos)\n${pl.description ? `${pl.description}\n` : ''}${titles ? `\n${titles}\n` : ''}\n${buildPlaylistShareUrl(pl.id)}`;
  };

  const ownedSelected = selectedPlaylistId
    ? playlists.find((p) => p.id === selectedPlaylistId) ?? null
    : null;
  const viewingShared =
    Boolean(selectedPlaylistId && !ownedSelected && sharedPlaylist && sharedPlaylist.id === selectedPlaylistId);
  const selected: Playlist | null =
    ownedSelected ??
    (viewingShared && sharedPlaylist
      ? {
          id: sharedPlaylist.id,
          userId: sharedPlaylist.ownerId,
          name: sharedPlaylist.name,
          description: sharedPlaylist.description,
          videoIds: sharedPlaylist.videoIds,
          isCollaborative: sharedPlaylist.isCollaborative,
          inviteCode: sharedPlaylist.inviteCode,
          createdAtMs: sharedPlaylist.createdAtMs,
          updatedAtMs: sharedPlaylist.updatedAtMs,
        }
      : null);

  const canCollabEdit =
    Boolean(
      viewingShared &&
        sharedPlaylist?.isCollaborative &&
        inviteCode &&
        inviteCode === sharedPlaylist.inviteCode &&
        onUpdateSharedPlaylistVideos
    );

  const applyVideoIds = (nextIds: string[]) => {
    if (!selected) return;
    if (ownedSelected) {
      void onUpdatePlaylist(selected.id, {
        name: selected.name,
        description: selected.description,
        videoIds: nextIds,
      });
    } else if (canCollabEdit && sharedPlaylist && inviteCode) {
      void onUpdateSharedPlaylistVideos?.(sharedPlaylist.id, inviteCode, nextIds);
    }
  };

  const reorderIds = (ids: string[], from: number, to: number): string[] => {
    if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return ids;
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreatePlaylist(newName.trim(), newDesc.trim());
    setNewName('');
    setNewDesc('');
    setShowNew(false);
  };

  if (selected) {
    const items = selected.videoIds
      .map((id) => allVideos.find((v) => v.id === id))
      .filter((v): v is Video => Boolean(v));
    const addCandidates = allVideos.filter((v) => !selected.videoIds.includes(v.id)).slice(0, 30);
    const isEditing = Boolean(ownedSelected) && editingId === selected.id;

    return (
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        <button
          type="button"
          onClick={() => onSelectPlaylist(undefined)}
          className="text-sm text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 mb-4 cursor-pointer"
        >
          ← Back to playlists
        </button>

        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 pb-6 border-b border-zinc-200/80 dark:border-zinc-800/80">
          <div className="flex-1 min-w-0">
            {isEditing ? (
              <div className="space-y-2.5 max-w-md">
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={80}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm"
                />
                <textarea
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  maxLength={400}
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm resize-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdatePlaylist(selected.id, {
                        name: editName.trim() || selected.name,
                        description: editDesc.trim(),
                        videoIds: selected.videoIds,
                      });
                      setEditingId(null);
                    }}
                    className="h-8 px-4 rounded-lg bg-[#e11d48] text-white text-xs font-medium cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="h-8 px-3 rounded-lg text-xs text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {selected.name}
                </h1>
                {selected.description && (
                  <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
                    {selected.description}
                  </p>
                )}
                <div className="mt-2 flex items-center gap-2 text-xs font-mono-num text-zinc-500 dark:text-zinc-400 flex-wrap">
                  <span>
                    {items.length} {items.length === 1 ? 'video' : 'videos'}
                  </span>
                  {selected.isCollaborative && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-sans font-medium">
                      <Users className="w-3 h-3" />
                      Collaborative
                    </span>
                  )}
                  {viewingShared && sharedPlaylist && (
                    <span className="font-sans">Shared by {sharedPlaylist.ownerName}</span>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayVideo(items[0], selected.id)}
                className="h-9 px-4 rounded-lg bg-[#e11d48] text-white text-sm font-medium flex items-center gap-2 hover:bg-[#be123c] cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                Play all
              </button>
            )}
            {ownedSelected && onToggleCollaboration && (
              <button
                type="button"
                onClick={() => void onToggleCollaboration(ownedSelected)}
                className={`h-9 px-3 rounded-lg text-sm flex items-center gap-1.5 cursor-pointer border ${
                  ownedSelected.isCollaborative
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-transparent bg-zinc-200/70 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100'
                }`}
              >
                <Users className="w-4 h-4" />
                {ownedSelected.isCollaborative ? 'Collab on' : 'Collaborate'}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                copyText(
                  buildPlaylistShareUrl(
                    selected.id,
                    selected.isCollaborative ? selected.inviteCode : undefined
                  ),
                  `link_${selected.id}`
                )
              }
              className="h-9 px-3 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-sm flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKey === `link_${selected.id}` ? (
                <Check className="w-4 h-4 text-emerald-500" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              {copiedKey === `link_${selected.id}`
                ? 'Link copied'
                : selected.isCollaborative
                ? 'Copy invite link'
                : 'Share link'}
            </button>
            <button
              type="button"
              onClick={() => copyText(buildPlaylistSummaryCard(selected), `card_${selected.id}`)}
              className="h-9 px-3 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-sm flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKey === `card_${selected.id}` ? (
                <Check className="w-4 h-4 text-emerald-500" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              {copiedKey === `card_${selected.id}` ? 'Card copied' : 'Copy card'}
            </button>
            {ownedSelected && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(selected.id);
                    setEditName(selected.name);
                    setEditDesc(selected.description);
                  }}
                  className="h-9 px-3 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onDeletePlaylist(selected.id);
                    onSelectPlaylist(undefined);
                  }}
                  className="h-9 px-3 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-[#e11d48] text-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              </>
            )}
          </div>
        </div>

        {(ownedSelected || canCollabEdit) && addCandidates.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 max-w-2xl">
            <select
              value={addVideoId}
              onChange={(e) => setAddVideoId(e.target.value)}
              className="flex-1 min-w-[200px] h-9 px-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs"
            >
              <option value="">Add a video to this playlist...</option>
              {addCandidates.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title} ({v.duration})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!addVideoId}
              onClick={() => {
                if (!addVideoId) return;
                applyVideoIds([...selected.videoIds, addVideoId]);
                setAddVideoId('');
              }}
              className="h-9 px-3.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              Add video
            </button>
          </div>
        )}

        {items.length === 0 ? (
          <p className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
            This playlist is empty. Save any video here from the Watch page.
          </p>
        ) : (
          <div className="mt-6 space-y-2.5 max-w-3xl">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Drag rows or use the arrows to reorder playback sequence.
            </p>
            {items.map((video, idx) => {
              const isDropTarget = dragOverIdx === idx && dragIdx !== null && dragIdx !== idx;
              return (
                <div
                  key={video.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverIdx(idx);
                  }}
                  onDragLeave={() => setDragOverIdx((prev) => (prev === idx ? null : prev))}
                  onDrop={() => {
                    if ((ownedSelected || canCollabEdit) && dragIdx !== null && dragIdx !== idx) {
                      applyVideoIds(reorderIds(selected.videoIds, dragIdx, idx));
                    }
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  className={`flex items-center gap-2.5 py-2 px-2 rounded-xl border transition-colors ${
                    isDropTarget
                      ? 'border-[#e11d48] bg-[#e11d48]/5'
                      : 'border-transparent border-b-zinc-200/70 dark:border-b-zinc-800/70'
                  } ${dragIdx === idx ? 'opacity-50' : ''}`}
                >
                  <span
                    aria-hidden="true"
                    className="text-zinc-400 cursor-grab active:cursor-grabbing shrink-0"
                    title="Drag to reorder"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <span className="w-5 text-xs font-mono-num text-zinc-400 text-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <VideoCard
                      video={video}
                      compact
                      onPlay={(v) => onPlayVideo(v, selected.id)}
                      onOpenChannel={onOpenChannel}
                      onDeleteVideo={
                        onDeleteVideo && canDeleteVideo?.(video) ? onDeleteVideo : undefined
                      }
                    />
                  </div>
                  {(ownedSelected || canCollabEdit) && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => applyVideoIds(reorderIds(selected.videoIds, idx, idx - 1))}
                      aria-label="Move up"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => applyVideoIds(reorderIds(selected.videoIds, idx, idx + 1))}
                      aria-label="Move down"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyVideoIds(selected.videoIds.filter((id) => id !== video.id))}
                      aria-label="Remove from playlist"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-[#e11d48] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
      <div className="flex items-center justify-between gap-4 pb-5 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
            Playlists
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Organize and queue videos into custom collections
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="h-9 px-4 rounded-lg bg-[#e11d48] text-white text-sm font-medium flex items-center gap-1.5 hover:bg-[#be123c] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New playlist
        </button>
      </div>

      {showNew && (
        <form
          onSubmit={handleCreate}
          className="mt-5 p-4 rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 max-w-lg space-y-3"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={80}
            required
            placeholder="Playlist name (e.g. Weekend Documentaries)"
            className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48]"
          />
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            maxLength={400}
            placeholder="Optional description"
            className="w-full h-10 px-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-[#e11d48]"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="h-9 px-3.5 rounded-lg text-sm text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-sm font-medium cursor-pointer"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {playlists.length === 0 ? (
        <div className="py-16 text-center">
          <ListVideo className="w-10 h-10 mx-auto text-zinc-400 mb-3" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            You haven&apos;t created any playlists yet.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {playlists.map((pl) => {
            const firstVideo = pl.videoIds
              .map((id) => allVideos.find((v) => v.id === id))
              .find(Boolean);
            return (
              <div key={pl.id} className="group flex flex-col">
                <button
                  type="button"
                  onClick={() => onSelectPlaylist(pl.id)}
                  className="text-left flex flex-col cursor-pointer"
                >
                  <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-zinc-200 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800/70">
                    {firstVideo ? (
                      <ThumbnailArt
                        src={firstVideo.thumbnailUrl}
                        theme={firstVideo.thumbnailTheme}
                        title={pl.name}
                        category="Playlist"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-zinc-100 dark:bg-zinc-900 text-zinc-400">
                        <ListVideo className="w-8 h-8" />
                      </div>
                    )}
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/80 text-white text-[11px] font-mono-num">
                      {pl.videoIds.length} {pl.videoIds.length === 1 ? 'video' : 'videos'}
                    </span>
                  </div>
                  <div className="mt-2.5 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#e11d48] transition-colors truncate">
                    {pl.name}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                    {pl.description || 'Custom playlist'}
                  </div>
                </button>
                <div className="mt-1.5 flex items-center gap-3 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <button
                    type="button"
                    onClick={() => copyText(buildPlaylistShareUrl(pl.id), `grid_link_${pl.id}`)}
                    className="flex items-center gap-1 hover:text-[#e11d48] cursor-pointer"
                  >
                    {copiedKey === `grid_link_${pl.id}` ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Share2 className="w-3 h-3" />
                    )}
                    <span>{copiedKey === `grid_link_${pl.id}` ? 'Copied' : 'Share link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(buildPlaylistSummaryCard(pl), `grid_card_${pl.id}`)}
                    className="flex items-center gap-1 hover:text-[#e11d48] cursor-pointer"
                  >
                    {copiedKey === `grid_card_${pl.id}` ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === `grid_card_${pl.id}` ? 'Copied' : 'Copy card'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
