import { Flame, Home, LayoutDashboard, ListVideo, Plus } from 'lucide-react';
import { AppView } from '../types';

interface MobileBottomNavProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenUpload: () => void;
}

export function MobileBottomNav({
  activeView,
  onNavigate,
  onOpenUpload,
}: MobileBottomNavProps) {
  const items: { id: string; label: string; icon: typeof Home; target?: AppView }[] = [
    { id: 'home', label: 'Home', icon: Home, target: { type: 'home' } },
    { id: 'shorts', label: 'Shorts', icon: Flame, target: { type: 'shorts' } },
    { id: 'upload', label: 'Upload', icon: Plus },
    { id: 'playlists', label: 'Playlists', icon: ListVideo, target: { type: 'playlists' } },
    { id: 'studio', label: 'Studio', icon: LayoutDashboard, target: { type: 'studio' } },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed inset-x-0 bottom-0 z-40 h-16 px-2 bg-[#f8f8f9]/95 dark:bg-[#0b0b0e]/95 backdrop-blur-md border-t border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-around"
    >
      {items.map((item) => {
        const Icon = item.icon;
        if (item.id === 'upload') {
          return (
            <button
              key={item.id}
              type="button"
              onClick={onOpenUpload}
              aria-label="Upload video"
              className="w-11 h-9 rounded-full bg-[#e11d48] text-white flex items-center justify-center shadow-sm active:scale-95 transition-transform cursor-pointer"
            >
              <Icon className="w-5 h-5" />
            </button>
          );
        }

        const isActive = item.target ? activeView.type === item.target.type : false;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => item.target && onNavigate(item.target)}
            className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
              isActive
                ? 'text-[#e11d48]'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
