import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Clock,
  LayoutDashboard,
  ListVideo,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  MoreVertical,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { isAdminUser } from '../lib/admin';
import { formatTimeAgo, formatViews } from '../lib/format';
import { loadSearchHistory, saveSearchHistory } from '../lib/guestStore';
import { useI18n } from '../lib/i18n';
import { fuzzyFilterVideos } from '../lib/search';
import { AppNotification, Video, ViewerProfile } from '../types';
import { useAuth } from './FirebaseProvider';
import { PWAInstallButton } from './PWAInstallButton';
import { ThumbnailArt } from './ThumbnailArt';

interface HeaderProps {
  searchQuery: string;
  allVideos: Video[];
  onSearchChange: (val: string) => void;
  onSearchSubmit: (val: string) => void;
  onSelectSuggestion: (video: Video) => void;
  onToggleSidebar: () => void;
  onNavigateHome: () => void;
  onOpenUpload: () => void;
  onOpenStudio: () => void;
  onOpenAdmin?: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  safeMode?: boolean;
  hasSafePin?: boolean;
  onToggleSafeMode?: () => void;
  onManageSafePin?: () => void;
  activeProfile?: ViewerProfile;
  onOpenProfiles?: () => void;
  queueCount?: number;
  onOpenQueue?: () => void;
  notifications?: AppNotification[];
  unreadCount?: number;
  onMarkAllRead?: () => void;
  onSelectNotification?: (notification: AppNotification) => void;
}

export function Header({
  searchQuery,
  allVideos,
  onSearchChange,
  onSearchSubmit,
  onSelectSuggestion,
  onToggleSidebar,
  onNavigateHome,
  onOpenUpload,
  onOpenStudio,
  onOpenAdmin,
  darkMode,
  onToggleTheme,
  safeMode = false,
  hasSafePin = false,
  onToggleSafeMode,
  onManageSafePin,
  activeProfile,
  onOpenProfiles,
  queueCount = 0,
  onOpenQueue,
  notifications = [],
  unreadCount = 0,
  onMarkAllRead,
  onSelectNotification,
}: HeaderProps) {
  const { user, signingIn, signIn, logOut } = useAuth();
  const { lang, toggleLang, t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [searchHistory, setSearchHistory] = useState<string[]>(() => loadSearchHistory());
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const pushHistory = (queryText: string) => {
    const clean = queryText.trim();
    if (!clean) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 10);
      saveSearchHistory(next);
      return next;
    });
  };

  const removeHistoryItem = (term: string) => {
    setSearchHistory((prev) => {
      const next = prev.filter((item) => item !== term);
      saveSearchHistory(next);
      return next;
    });
  };

  const clearAllHistory = () => {
    setSearchHistory([]);
    saveSearchHistory([]);
  };

  const suggestions = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    return fuzzyFilterVideos(allVideos, q).slice(0, 6);
  }, [allVideos, searchQuery]);

  useEffect(() => {
    setActiveIdx(-1);
  }, [searchQuery]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setNotifOpen(false);
        setSuggestOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  return (
    <header className="sticky top-0 z-40 h-16 px-2.5 sm:px-5 flex items-center justify-between gap-2 sm:gap-5 bg-[#f8f8f9]/92 dark:bg-[#0b0b0e]/92 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800/80">
      {/* Zone 1: Menu toggle + Brand wordmark */}
      <div className="flex items-center gap-1 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation menu"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onNavigateHome}
          className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e11d48] rounded-md px-0.5 sm:px-1"
        >
          <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" aria-hidden="true">
            <rect width="28" height="20" rx="5" fill="#e11d48" />
            <polygon points="11,5.5 11,14.5 19,10" fill="#ffffff" />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50 hidden sm:inline">
            KinoFrame
          </span>
        </button>
      </div>

      {/* Zone 2: Functional Search bar with Live Suggestions */}
      <div ref={searchWrapRef} className="relative flex-1 min-w-0 max-w-xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeIdx >= 0 && suggestions[activeIdx]) {
              pushHistory(searchQuery);
              onSelectSuggestion(suggestions[activeIdx]);
              setSuggestOpen(false);
            } else {
              pushHistory(searchQuery);
              onSearchSubmit(searchQuery);
              setSuggestOpen(false);
            }
          }}
          className="flex items-center"
        >
          <div className="relative flex w-full items-center">
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setSuggestOpen(true)}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setSuggestOpen(true);
              }}
              onKeyDown={(e) => {
                if (!suggestOpen || suggestions.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIdx((i) => Math.min(suggestions.length - 1, i + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIdx((i) => Math.max(-1, i - 1));
                }
              }}
              placeholder={t('searchPlaceholder')}
              aria-label="Search videos"
              className="w-full min-w-0 h-10 pl-3 sm:pl-4 pr-8 sm:pr-20 rounded-l-full bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700/80 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#e11d48] dark:focus:border-[#e11d48] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-10 sm:right-12 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              aria-label="Submit search"
              className="h-10 w-10 sm:w-12 shrink-0 rounded-r-full bg-zinc-100 dark:bg-zinc-800 border border-l-0 border-zinc-300 dark:border-zinc-700/80 flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </form>

        {suggestOpen && searchQuery.trim().length === 0 && searchHistory.length > 0 && (
          <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white dark:bg-[#15151a] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden z-50">
            <div className="px-3.5 py-2 border-b border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              <span>Recent searches</span>
              <button
                type="button"
                onClick={clearAllHistory}
                className="text-[#e11d48] hover:underline cursor-pointer"
              >
                Clear all
              </button>
            </div>
            <ul className="py-1">
              {searchHistory.map((term) => (
                <li
                  key={term}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/70"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSearchChange(term);
                      onSearchSubmit(term);
                      pushHistory(term);
                      setSuggestOpen(false);
                    }}
                    className="flex-1 flex items-center gap-2.5 text-left text-sm text-zinc-800 dark:text-zinc-200 truncate cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="truncate">{term}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${term} from search history`}
                    onClick={() => removeHistoryItem(term)}
                    className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {suggestOpen && searchQuery.trim().length > 0 && (
          <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white dark:bg-[#15151a] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden z-50">
            {suggestions.length === 0 ? (
              <div className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                No fuzzy matches for &ldquo;{searchQuery.trim()}&rdquo;
              </div>
            ) : (
              <ul role="listbox" className="py-1.5">
                {suggestions.map((item, idx) => (
                  <li key={item.id} role="option" aria-selected={idx === activeIdx}>
                    <button
                      type="button"
                      onClick={() => {
                        pushHistory(searchQuery);
                        onSelectSuggestion(item);
                        setSuggestOpen(false);
                      }}
                      className={`w-full px-3 py-2 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                        idx === activeIdx
                          ? 'bg-zinc-100 dark:bg-zinc-800'
                          : 'hover:bg-zinc-100/80 dark:hover:bg-zinc-800/70'
                      }`}
                    >
                      <div className="w-16 aspect-video rounded overflow-hidden shrink-0 bg-zinc-900">
                        <ThumbnailArt
                          src={item.thumbnailUrl}
                          theme={item.thumbnailTheme}
                          title={item.title}
                          category={item.category}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {item.title}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate font-mono-num">
                          {item.channelName} · {formatViews(item.viewsCount)} · {item.duration}
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Zone 3: Queue, Notifications, Upload, Theme toggle, Account */}
      <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
        {onOpenQueue && (
          <button
            type="button"
            onClick={onOpenQueue}
            aria-label={`Open Up Next queue (${queueCount})`}
            title="Up Next queue"
            className="relative w-10 h-10 rounded-lg hidden sm:flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
          >
            <ListVideo className="w-4.5 h-4.5" />
            {queueCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#e11d48] text-white text-[10px] font-bold flex items-center justify-center font-mono-num">
                {queueCount > 9 ? '9+' : queueCount}
              </span>
            )}
          </button>
        )}

        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Notifications"
            title="Notifications"
            className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
          >
            <Bell className="w-4.5 h-4.5" />
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#e11d48] ring-2 ring-[#f8f8f9] dark:ring-[#0b0b0e]" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-white dark:bg-[#16161b] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden z-50">
              <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('notifications')}
                </h2>
                {unreadCount > 0 && onMarkAllRead && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-xs font-medium text-[#e11d48] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    {t('markAllRead')}
                  </button>
                )}
              </div>

              <div className="max-h-96 overflow-y-auto divide-y divide-zinc-200/60 dark:divide-zinc-800/70">
                {notifications.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    Follow channels or comment on videos to see updates here.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectNotification?.(n);
                      }}
                      className={`w-full px-4 py-3 flex items-start gap-3 text-left transition-colors hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 cursor-pointer ${
                        !n.read ? 'bg-[#e11d48]/[0.05] dark:bg-[#e11d48]/[0.08]' : ''
                      }`}
                    >
                      {n.kind === 'review' ? (
                        <span className="w-8 h-8 rounded-full shrink-0 bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mt-0.5">
                          <AlertTriangle className="w-4 h-4" />
                        </span>
                      ) : n.kind === 'integrity' ? (
                        <span className="w-8 h-8 rounded-full shrink-0 bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center mt-0.5">
                          <ShieldCheck className="w-4 h-4" />
                        </span>
                      ) : n.kind === 'comment' ? (
                        <span className="w-8 h-8 rounded-full shrink-0 bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center mt-0.5">
                          <MessageSquare className="w-4 h-4" />
                        </span>
                      ) : (
                        <span
                          className="w-8 h-8 rounded-full shrink-0 text-white text-xs font-semibold flex items-center justify-center mt-0.5"
                          style={{ backgroundColor: n.avatarColor || '#e11d48' }}
                        >
                          {(n.channelName || 'K').slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                            {n.title}
                          </p>
                          {!n.read && (
                            <span className="w-2 h-2 rounded-full bg-[#e11d48] shrink-0 mt-1" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {n.subtitle} · {formatTimeAgo(n.createdAtMs)}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenUpload}
          className="h-10 px-3 sm:px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-medium hidden sm:flex items-center gap-1.5 hover:bg-zinc-700 dark:hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden md:inline">{t('upload')}</span>
        </button>

        <div className="hidden lg:flex items-center shrink-0">
          <PWAInstallButton />
        </div>

        <button
          type="button"
          onClick={toggleLang}
          aria-label={`Switch language (${lang === 'en' ? 'Hindi' : 'English'})`}
          title={lang === 'en' ? 'Switch to Hindi' : 'Switch to English'}
          className="h-9 px-2 rounded-lg text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0 whitespace-nowrap hidden sm:inline-flex items-center justify-center"
        >
          {lang === 'en' ? 'हिं' : 'EN'}
        </button>

        {onOpenProfiles && (
          <button
            type="button"
            onClick={onOpenProfiles}
            aria-label={t('profiles')}
            title={activeProfile ? `Profile: ${activeProfile.name}` : t('profiles')}
            className="w-9 h-9 rounded-lg hidden sm:flex items-center justify-center hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
          >
            {activeProfile ? (
              <span
                className="w-6 h-6 rounded-full text-white text-[11px] font-bold flex items-center justify-center ring-1 ring-black/10 dark:ring-white/20"
                style={{ backgroundColor: activeProfile.avatarColor }}
              >
                {activeProfile.name.slice(0, 1).toUpperCase()}
              </span>
            ) : (
              <Users className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
            )}
          </button>
        )}

        {onToggleSafeMode && (
          <button
            type="button"
            onClick={onToggleSafeMode}
            aria-label={safeMode ? 'Disable Safe Mode' : 'Enable Safe Mode'}
            aria-pressed={safeMode}
            title={
              safeMode
                ? hasSafePin
                  ? 'Safe Mode ON (PIN locked)'
                  : 'Safe Mode ON (hides mature tags)'
                : 'Safe Mode OFF'
            }
            className={`relative w-10 h-10 rounded-lg hidden sm:flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              safeMode
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
            }`}
          >
            <Shield className="w-4 h-4" />
            {safeMode && hasSafePin && (
              <Lock className="w-2.5 h-2.5 absolute bottom-1.5 right-1.5" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {user ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Account menu"
              className="w-9 h-9 rounded-full overflow-hidden border border-zinc-300 dark:border-zinc-700 bg-[#e11d48] text-white text-sm font-semibold flex items-center justify-center cursor-pointer shrink-0"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                (user.displayName || 'U').slice(0, 1).toUpperCase()
              )}
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-xl bg-white dark:bg-[#16161b] border border-zinc-200 dark:border-zinc-800 shadow-xl py-2 z-50">
                <div className="px-4 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800">
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {user.displayName || 'Creator'}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {user.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenStudio();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  {t('creatorStudio')}
                </button>
                {onOpenAdmin && isAdminUser(user) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAdmin();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm font-medium text-[#e11d48] hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {t('adminPanel')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenUpload();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
                >
                  {t('publishVideo')}
                </button>
                {onManageSafePin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onManageSafePin();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Lock className="w-4 h-4" />
                      Safe Mode PIN
                    </span>
                    <span className="text-[11px] font-semibold text-zinc-400">
                      {hasSafePin ? 'ON' : 'Set'}
                    </span>
                  </button>
                )}
                {onOpenQueue && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenQueue();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center justify-between gap-2 cursor-pointer sm:hidden"
                  >
                    <span className="flex items-center gap-2">
                      <ListVideo className="w-4 h-4" />
                      Up Next queue
                    </span>
                    {queueCount > 0 && (
                      <span className="text-xs font-semibold font-mono-num text-[#e11d48]">
                        {queueCount}
                      </span>
                    )}
                  </button>
                )}
                {onOpenProfiles && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenProfiles();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center justify-between gap-2 cursor-pointer sm:hidden"
                  >
                    <span className="flex items-center gap-2">
                      <Users className="w-4 h-4" />
                      {t('profiles')}
                    </span>
                    {activeProfile && (
                      <span className="text-xs text-zinc-400 truncate max-w-[90px]">
                        {activeProfile.name}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    toggleLang();
                    setMenuOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center justify-between gap-2 cursor-pointer sm:hidden"
                >
                  <span>Language</span>
                  <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                    {lang === 'en' ? 'EN → हिं' : 'हिं → EN'}
                  </span>
                </button>
                {onToggleSafeMode && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleSafeMode();
                      setMenuOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center justify-between gap-2 cursor-pointer sm:hidden"
                  >
                    <span className="flex items-center gap-2">
                      <Shield className="w-4 h-4" />
                      {t('safeMode')}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        safeMode ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'
                      }`}
                    >
                      {safeMode ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void logOut();
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#e11d48] hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  {t('signOut')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <div className="relative sm:hidden" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="More options"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
              >
                <MoreVertical className="w-4.5 h-4.5" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white dark:bg-[#16161b] border border-zinc-200 dark:border-zinc-800 shadow-xl py-2 z-50">
                  {onOpenQueue && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenQueue();
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <ListVideo className="w-4 h-4" />
                        Up Next queue
                      </span>
                      {queueCount > 0 && (
                        <span className="text-xs font-semibold font-mono-num text-[#e11d48]">
                          {queueCount}
                        </span>
                      )}
                    </button>
                  )}
                  {onOpenProfiles && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenProfiles();
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Users className="w-4 h-4" />
                        {t('profiles')}
                      </span>
                      {activeProfile && (
                        <span className="text-xs text-zinc-400 truncate max-w-[90px]">
                          {activeProfile.name}
                        </span>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      toggleLang();
                      setMenuOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>Language</span>
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      {lang === 'en' ? 'EN → हिं' : 'हिं → EN'}
                    </span>
                  </button>
                  {onToggleSafeMode && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleSafeMode();
                        setMenuOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Shield className="w-4 h-4" />
                        {t('safeMode')}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          safeMode ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'
                        }`}
                      >
                        {safeMode ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void signIn()}
              disabled={signingIn}
              aria-label={signingIn ? t('signingIn') : t('signIn')}
              className="h-9 sm:h-10 px-2.5 sm:px-4 rounded-lg border border-zinc-300 dark:border-zinc-700 text-sm font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <UserIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{signingIn ? t('signingIn') : t('signIn')}</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
