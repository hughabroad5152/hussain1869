import { useEffect, useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import { submitReport } from '../services/moderationService';
import { ReportReason, ReportTargetType } from '../types';
import { useAuth } from './FirebaseProvider';

const REASONS: { id: ReportReason; label: string }[] = [
  { id: 'spam', label: 'Spam or misleading promotion' },
  { id: 'harassment', label: 'Harassment or abusive language' },
  { id: 'inappropriate', label: 'Inappropriate or mature content' },
  { id: 'copyright', label: 'Copyright or stolen content' },
  { id: 'misleading', label: 'False or misleading title/info' },
  { id: 'other', label: 'Other issue' },
];

interface ReportModalProps {
  targetType: ReportTargetType;
  targetId: string;
  videoId: string;
  targetTitle: string;
  targetSnippet?: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function ReportModal({
  targetType,
  targetId,
  videoId,
  targetTitle,
  targetSnippet = '',
  onClose,
  onNotify,
}: ReportModalProps) {
  const { user, signIn } = useAuth();
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, submitting]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signIn();
      return;
    }
    setSubmitting(true);
    try {
      await submitReport({
        targetType,
        targetId,
        videoId,
        targetTitle,
        targetSnippet,
        reason,
        details: details.trim(),
      });
      onNotify('Report submitted for admin review. Thank you.');
      onClose();
    } catch {
      onNotify('Could not submit report right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Report ${targetType}`}
      onClick={() => {
        if (!submitting) onClose();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-[#e11d48]" />
            <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
              Report {targetType === 'comment' ? 'comment' : 'video'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-lg bg-zinc-100 dark:bg-zinc-900 px-3 py-2">
            <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
              {targetTitle}
            </p>
            {targetSnippet && (
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                {targetSnippet}
              </p>
            )}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-1.5">
              Reason
            </legend>
            {REASONS.map((r) => (
              <label
                key={r.id}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-sm cursor-pointer transition-colors ${
                  reason === r.id
                    ? 'border-[#e11d48] bg-[#e11d48]/5 text-zinc-950 dark:text-zinc-50'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900/60'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={r.id}
                  checked={reason === r.id}
                  onChange={() => setReason(r.id)}
                  className="accent-[#e11d48]"
                />
                <span>{r.label}</span>
              </label>
            ))}
          </fieldset>

          <div>
            <label
              htmlFor="report-details"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Additional details (optional)
            </label>
            <textarea
              id="report-details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Share any context that helps our team review this quickly..."
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[#e11d48]"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-9 px-4 rounded-lg bg-[#e11d48] hover:bg-[#be123c] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {user ? 'Submit report' : 'Sign in to report'}
          </button>
        </div>
      </form>
    </div>
  );
}
