import {
  BarChart3,
  Clapperboard,
  Clock,
  Film,
  Flame,
  History,
  Home,
  LayoutDashboard,
  ListVideo,
  ShieldCheck,
  ThumbsUp,
  Tv,
  X,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { AppView, SubscriptionItem } from '../types';
import { SidebarPWABanner } from './SidebarPWABanner';

interface SidebarProps {
  activeView: AppView;
  isOpen: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (view: AppView) => void;
  subscriptions: SubscriptionItem[];
  isAdmin?: boolean;
}

export function Sidebar({
  activeView,
  isOpen,
  isMobileOpen,
  onCloseMobile,
  onNavigate,
  subscriptions,
  isAdmin = false,
}: SidebarProps) {
  const { t } = useI18n();

  const navItems: { label: string; view: AppView; icon: typeof Home }[] = [
    { label: t('home'), view: { type: 'home' }, icon: Home },
    { label: t('shorts'), view: { type: 'shorts' }, icon: Clapperboard },
    { label: t('trending'), view: { type: 'trending' }, icon: Flame },
    { label: t('subscriptions'), view: { type: 'subscriptions' }, icon: Tv },
  ];

  const libraryItems: { label: string; view: AppView; icon: typeof History }[] = [
    { label: t('playlists'), view: { type: 'playlists' }, icon: ListVideo },
    { label: t('history'), view: { type: 'history' }, icon: History },
    { label: t('likedVideos'), view: { type: 'liked' }, icon: ThumbsUp },
    { label: t('watchLater'), view: { type: 'watchLater' }, icon: Clock },
    { label: t('myStats'), view: { type: 'stats' }, icon: BarChart3 },
    { label: t('myUploads'), view: { type: 'uploads' }, icon: Film },
    { label: t('creatorStudio'), view: { type: 'studio' }, icon: LayoutDashboard },
    ...(isAdmin
      ? [{ label: t('adminPanel'), view: { type: 'admin' } as AppView, icon: ShieldCheck }]
      : []),
  ];

  const handleSelect = (view: AppView) => {
    onNavigate(view);
    onCloseMobile();
  };

  const isSelected = (view: AppView) => activeView.type === view.type;

  const content = (expanded: boolean) => (
    <div className="h-full flex flex-col py-3 px-2.5 overflow-y-auto thin-scrollbar">
      <div className="space-y-0.5">
        {navItems.map(({ label, view, icon: Icon }) => {
          const active = isSelected(view);
          return (
            <button
              key={view.type}
              type="button"
              onClick={() => handleSelect(view)}
              className={`w-full flex items-center ${
                expanded ? 'gap-3.5 px-3' : 'flex-col gap-1 px-1'
              } py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-zinc-200/80 dark:bg-zinc-800/90 text-zinc-950 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#e11d48]' : ''}`} />
              <span className={`${expanded ? 'text-sm truncate' : 'text-[11px]'} whitespace-nowrap`}>
                {label}
              </span>
            </button>
          );
        })}
      </div>

      {expanded && (
        <>
          <div className="my-3 border-t border-zinc-200/80 dark:border-zinc-800/80" />
          <div className="px-3 pb-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            {t('library')}
          </div>
          <div className="space-y-0.5">
            {libraryItems.map(({ label, view, icon: Icon }) => {
              const active = isSelected(view);
              return (
                <button
                  key={view.type}
                  type="button"
                  onClick={() => handleSelect(view)}
                  className={`w-full flex items-center gap-3.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-zinc-200/80 dark:bg-zinc-800/90 text-zinc-950 dark:text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#e11d48]' : ''}`} />
                  <span className="truncate whitespace-nowrap">{label}</span>
                </button>
              );
            })}
          </div>

          {subscriptions.length > 0 && (
            <>
              <div className="my-3 border-t border-zinc-200/80 dark:border-zinc-800/80" />
              <div className="px-3 pb-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                {t('subscriptions')}
              </div>
              <div className="space-y-0.5">
                {subscriptions.map((sub) => {
                  const active =
                    activeView.type === 'channel' && activeView.channelId === sub.channelId;
                  return (
                    <button
                      key={sub.channelId}
                      type="button"
                      onClick={() =>
                        handleSelect({ type: 'channel', channelId: sub.channelId })
                      }
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                        active
                          ? 'bg-zinc-200/80 dark:bg-zinc-800/90 text-zinc-950 dark:text-white font-medium'
                          : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50'
                      }`}
                    >
                      <span
                        className="w-6 h-6 rounded-full text-[11px] font-semibold text-white flex items-center justify-center shrink-0"
                        style={{ backgroundColor: sub.channelAvatarColor || '#e11d48' }}
                      >
                        {sub.channelName.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="truncate whitespace-nowrap">{sub.channelName}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      <SidebarPWABanner expanded={expanded} onAction={onCloseMobile} />
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 sticky top-16 h-[calc(100vh-4rem)] border-r border-zinc-200/70 dark:border-zinc-800/70 bg-[#f8f8f9] dark:bg-[#0b0b0e] transition-[width] duration-150 ${
          isOpen ? 'w-56' : 'w-[76px]'
        }`}
      >
        {content(isOpen)}
      </aside>

      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-[#f8f8f9] dark:bg-[#0e0e12] border-r border-zinc-200 dark:border-zinc-800 flex flex-col">
            <div className="h-16 px-4 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 shrink-0">
              <span className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                KinoFrame
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="w-10 h-10 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{content(true)}</div>
          </aside>
        </div>
      )}
    </>
  );
}
