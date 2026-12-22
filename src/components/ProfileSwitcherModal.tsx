import { useEffect, useState } from 'react';
import { Check, Plus, Shield, Trash2, Users, X } from 'lucide-react';
import {
  DEFAULT_PROFILE_ID,
  PROFILE_AVATAR_COLORS,
} from '../lib/profiles';
import { ViewerProfile } from '../types';

interface ProfileSwitcherModalProps {
  profiles: ViewerProfile[];
  activeProfileId: string;
  isSignedIn: boolean;
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: (input: { name: string; avatarColor: string; kidMode: boolean }) => void;
  onDeleteProfile: (profileId: string) => void;
  onClose: () => void;
}

export function ProfileSwitcherModal({
  profiles,
  activeProfileId,
  isSignedIn,
  onSelectProfile,
  onCreateProfile,
  onDeleteProfile,
  onClose,
}: ProfileSwitcherModalProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [avatarColor, setAvatarColor] = useState(PROFILE_AVATAR_COLORS[1]);
  const [kidMode, setKidMode] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onCreateProfile({ name: trimmed.slice(0, 28), avatarColor, kidMode });
    setName('');
    setKidMode(false);
    setCreating(false);
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="profiles-modal-title"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#e11d48]/12 text-[#e11d48] flex items-center justify-center shrink-0">
              <Users className="w-4.5 h-4.5" />
            </span>
            <div>
              <h2
                id="profiles-modal-title"
                className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50"
              >
                Who&apos;s watching?
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {isSignedIn
                  ? 'Main syncs with your Google account; extra profiles stay local.'
                  : 'Each local profile keeps its own history, likes, and Watch Later.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profiles dialog"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-2">
          {profiles.map((p) => {
            const active = p.id === activeProfileId;
            const canDelete = p.id !== DEFAULT_PROFILE_ID;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors ${
                  active
                    ? 'border-[#e11d48] bg-[#e11d48]/[0.06]'
                    : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectProfile(p.id);
                    onClose();
                  }}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                >
                  <span
                    className="w-10 h-10 rounded-full text-white text-sm font-bold flex items-center justify-center shrink-0"
                    style={{ backgroundColor: p.avatarColor }}
                  >
                    {p.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                        {p.name}
                      </span>
                      {p.kidMode && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          <Shield className="w-2.5 h-2.5" />
                          Kids
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {p.id === DEFAULT_PROFILE_ID
                        ? isSignedIn
                          ? 'Synced with Google'
                          : 'Default device profile'
                        : 'Local profile on this device'}
                    </div>
                  </div>
                  {active && <Check className="w-4 h-4 text-[#e11d48] ml-auto shrink-0" />}
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => onDeleteProfile(p.id)}
                    aria-label={`Delete profile ${p.name}`}
                    className="p-2 rounded-lg text-zinc-400 hover:text-[#e11d48] hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {creating ? (
          <form
            onSubmit={handleCreate}
            className="mt-4 pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3"
          >
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={28}
              placeholder="Profile name (e.g., Kids, Travel, Alex)"
              autoFocus
              className="w-full h-10 px-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-[#e11d48]"
            />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {PROFILE_AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setAvatarColor(color)}
                    aria-label={`Select color ${color}`}
                    className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                      avatarColor === color ? 'ring-2 ring-offset-2 ring-[#e11d48] scale-105' : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={kidMode}
                  onChange={(e) => setKidMode(e.target.checked)}
                  className="accent-emerald-600"
                />
                Safe Mode
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="flex-1 h-9 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!name.trim()}
                className="flex-1 h-9 rounded-lg bg-[#e11d48] text-white text-xs font-medium hover:bg-[#be123c] disabled:opacity-45 cursor-pointer"
              >
                Create profile
              </button>
            </div>
          </form>
        ) : (
          profiles.length < 5 && (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="mt-4 w-full h-10 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-[#e11d48] hover:text-[#e11d48] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add viewer profile ({profiles.length}/5)
            </button>
          )
        )}
      </div>
    </div>
  );
}
