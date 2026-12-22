import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUT_GROUPS: { title: string; items: { keys: string[]; label: string }[] }[] = [
  {
    title: 'Playback',
    items: [
      { keys: ['Space', 'K'], label: 'Play or pause video' },
      { keys: ['J', 'L'], label: 'Seek back / forward 10 seconds' },
      { keys: ['←', '→'], label: 'Seek back / forward 5 seconds' },
      { keys: ['M'], label: 'Mute or unmute audio' },
      { keys: ['C'], label: 'Toggle uploaded captions (VTT)' },
      { keys: ['Shift', 'N'], label: 'Play next video in queue' },
    ],
  },
  {
    title: 'View & Navigation',
    items: [
      { keys: ['T'], label: 'Toggle theater mode' },
      { keys: ['F'], label: 'Toggle fullscreen' },
      { keys: ['I'], label: 'Minimize to floating mini-player' },
      { keys: ['/'], label: 'Focus search bar' },
      { keys: ['?'], label: 'Open keyboard shortcuts guide' },
      { keys: ['Esc'], label: 'Close menus and dialogs' },
    ],
  },
];

export function KeyboardShortcutsModal({ onClose }: KeyboardShortcutsModalProps) {
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Keyboard className="w-5 h-5 text-[#e11d48]" />
            <h2
              id="shortcuts-modal-title"
              className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50"
            >
              Keyboard shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-3">
                {group.title}
              </h3>
              <ul className="space-y-2.5">
                {group.items.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-zinc-700 dark:text-zinc-300">{item.label}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 font-mono-num text-[11px] font-medium text-zinc-900 dark:text-zinc-100"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
