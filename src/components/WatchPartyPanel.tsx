import { useEffect, useRef, useState } from 'react';
import { Copy, Crown, Radio, Send, X } from 'lucide-react';
import { formatClock } from '../lib/format';
import { sendPartyMessage, subscribePartyMessages } from '../services/partyService';
import { WatchParty, WatchPartyMessage } from '../types';
import { useAuth } from './FirebaseProvider';

interface WatchPartyPanelProps {
  party: WatchParty;
  isHost: boolean;
  onLeave: () => void;
  onEndParty: () => void;
  onCopyInvite: () => void;
}

export function WatchPartyPanel({
  party,
  isHost,
  onLeave,
  onEndParty,
  onCopyInvite,
}: WatchPartyPanelProps) {
  const { user, signIn } = useAuth();
  const [messages, setMessages] = useState<WatchPartyMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = subscribePartyMessages(party.id, setMessages);
    return unsub;
  }, [party.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    if (!user) {
      await signIn();
      return;
    }
    setSending(true);
    try {
      await sendPartyMessage(party.id, clean);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#e11d48]/40 bg-white dark:bg-[#141418] overflow-hidden shadow-lg flex flex-col max-h-[420px]">
      <div className="px-3.5 py-2.5 bg-[#e11d48]/10 border-b border-[#e11d48]/25 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <Radio className="w-4 h-4 text-[#e11d48] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate flex items-center gap-1">
              <span>Watch Party</span>
              {isHost && <Crown className="w-3 h-3 text-amber-500" />}
            </div>
            <div className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono-num truncate">
              {isHost ? 'Hosting' : `Synced to ${party.hostName}`} ·{' '}
              {party.isPlaying ? 'Playing' : 'Paused'} @ {formatClock(party.currentTimeSeconds)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onCopyInvite}
            title="Copy invite link"
            className="h-7 px-2 rounded-md bg-white/80 dark:bg-zinc-800 text-[11px] font-medium text-zinc-800 dark:text-zinc-100 flex items-center gap-1 hover:bg-white dark:hover:bg-zinc-700 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            Invite
          </button>
          <button
            type="button"
            onClick={isHost ? onEndParty : onLeave}
            aria-label={isHost ? 'End Watch Party' : 'Leave Watch Party'}
            title={isHost ? 'End party' : 'Leave party'}
            className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 min-h-[160px]">
        {messages.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center py-6">
            Share the invite link so friends can watch in sync and chat live.
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="flex gap-2 items-start">
              <div className="w-6 h-6 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                {m.senderPhoto ? (
                  <img
                    src={m.senderPhoto}
                    alt={m.senderName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  m.senderName.slice(0, 1).toUpperCase()
                )}
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 mr-1.5">
                  {m.senderName}
                </span>
                <span className="text-xs text-zinc-700 dark:text-zinc-300 break-words">
                  {m.text}
                </span>
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSend}
        className="p-2.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={500}
          placeholder={user ? 'Chat with the room...' : 'Sign in to chat'}
          className="flex-1 h-8 px-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
        />
        <button
          type="submit"
          disabled={sending || (Boolean(user) && !draft.trim())}
          aria-label="Send chat message"
          className="w-8 h-8 rounded-lg bg-[#e11d48] hover:bg-[#be123c] text-white flex items-center justify-center disabled:opacity-45 cursor-pointer shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
