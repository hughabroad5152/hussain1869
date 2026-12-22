import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';

export type AppLang = 'en' | 'hi';

const LANG_KEY = 'kinoframe_lang';

const DICT = {
  en: {
    // Navigation
    home: 'Home',
    shorts: 'Shorts',
    trending: 'Trending',
    subscriptions: 'Subscriptions',
    library: 'Library',
    playlists: 'Playlists',
    history: 'History',
    likedVideos: 'Liked videos',
    watchLater: 'Watch later',
    myUploads: 'My uploads',
    myStats: 'My stats',
    creatorStudio: 'Creator Studio',
    adminPanel: 'Admin Panel',

    // Header
    searchPlaceholder: 'Search videos, channels, tags...',
    upload: 'Upload',
    signIn: 'Sign in',
    signingIn: 'Signing in...',
    signOut: 'Sign out',
    safeMode: 'Safe Mode',
    profiles: 'Profiles',
    notifications: 'Notifications',
    markAllRead: 'Mark all read',
    publishVideo: 'Publish a video',
    language: 'Language',

    // Feed & Hero
    featured: 'Featured',
    pinnedByAdmin: 'Pinned Pick',
    watchNow: 'Watch now',
    saved: 'Saved',
    continueWatching: 'Continue watching',
    viewHistory: 'View history',
    recentlyAdded: 'Recently added',
    recentlyAddedSub: 'Fresh uploads and newly published cuts',
    quickWatches: 'Quick watches',
    quickWatchesSub: 'Crisp films and essays under 5 minutes',
    deepDives: 'Deep dives',
    deepDivesSub: 'Long-form storytelling and feature cuts',
    fromCommunity: 'From the community',
    fromCommunitySub: 'Latest updates and polls from channels on KinoFrame',
    moreToWatch: 'More to watch',
    loadMore: 'Load more videos',
    sortNewest: 'Newest',
    sortPopular: 'Most viewed',
    sortShortest: 'Shortest',
    sortLongest: 'Longest',
    allFeeds: 'All feeds',
    folder: 'Folder',
    newFolder: 'New folder',
    seeAll: 'See all',
    sortNew: 'Sort newest',
    filterLonger: 'Filter longer',
    allSubscriptions: 'All subscriptions',

    // Headings
    recommendedTitle: 'Recommended',
    recommendedSub: 'Curated films, essays, and community uploads',
    trendingTitle: 'Trending',
    trendingSub: 'Most-watched videos across KinoFrame',
    subscriptionsTitle: 'Subscriptions',
    subscriptionsSub: 'Latest uploads from channels you follow',
    historyTitle: 'Watch history',
    historySub: 'Videos you have watched recently',
    likedTitle: 'Liked videos',
    likedSub: 'Your bookmarked favorites',
    watchLaterTitle: 'Watch later',
    watchLaterSub: 'Queued up for your next session',
    uploadsTitle: 'My uploads',
    uploadsSub: 'Videos published under your account',
    statsTitle: 'Viewing stats',
    statsSub: 'Your personal watch time, streaks, and favorite categories',

    // PWA & Common
    installApp: 'Install KinoFrame',
    installDesc: 'Save to your device for faster launch & offline access.',
    installBtn: 'Install app',
    installGuide: 'Install guide',
    close: 'Close',
    cancel: 'Cancel',
    save: 'Save',
    delete: 'Delete',
  },
  hi: {
    // Navigation
    home: 'होम',
    shorts: 'शॉर्ट्स',
    trending: 'ट्रेंडिंग',
    subscriptions: 'सब्सक्रिप्शन',
    library: 'लाइब्रेरी',
    playlists: 'प्लेलिस्ट',
    history: 'इतिहास',
    likedVideos: 'पसंद किए गए',
    watchLater: 'बाद में देखें',
    myUploads: 'मेरे अपलोड',
    myStats: 'मेरे आँकड़े',
    creatorStudio: 'क्रिएटर स्टूडियो',
    adminPanel: 'एडमिन पैनल',

    // Header
    searchPlaceholder: 'वीडियो, चैनल या टैग खोजें...',
    upload: 'अपलोड',
    signIn: 'साइन इन',
    signingIn: 'साइन इन हो रहा...',
    signOut: 'साइन आउट',
    safeMode: 'सेफ मोड',
    profiles: 'प्रोफ़ाइल',
    notifications: 'सूचनाएँ',
    markAllRead: 'सभी पढ़ा हुआ चिह्नित करें',
    publishVideo: 'वीडियो अपलोड करें',
    language: 'भाषा',

    // Feed & Hero
    featured: 'फ़ीचर्ड',
    pinnedByAdmin: 'एडमिन पसंद',
    watchNow: 'अभी देखें',
    saved: 'सेव किया गया',
    continueWatching: 'देखना जारी रखें',
    viewHistory: 'इतिहास देखें',
    recentlyAdded: 'हाल ही में जोड़े गए',
    recentlyAddedSub: 'नए अपलोड और ताज़ा वीडियो',
    quickWatches: 'झटपट वीडियो',
    quickWatchesSub: '5 मिनट से कम के बेहतरीन वीडियो',
    deepDives: 'लंबी कहानियाँ',
    deepDivesSub: 'विस्तृत और फीचर-लेंथ वीडियो',
    fromCommunity: 'कम्युनिटी से',
    fromCommunitySub: 'चैनलों के ताज़ा अपडेट और पोल',
    moreToWatch: 'और वीडियो देखें',
    loadMore: 'और वीडियो लोड करें',
    sortNewest: 'नवीनतम',
    sortPopular: 'सर्वाधिक देखे गए',
    sortShortest: 'सबसे छोटे',
    sortLongest: 'सबसे लंबे',
    allFeeds: 'सभी फ़ीड',
    folder: 'फ़ोल्डर',
    newFolder: 'नया फ़ोल्डर',
    seeAll: 'सभी देखें',
    sortNew: 'नवीनतम क्रम',
    filterLonger: 'लंबे फ़िल्टर करें',
    allSubscriptions: 'सभी सब्सक्रिप्शन',

    // Headings
    recommendedTitle: 'आपके लिए सुझाव',
    recommendedSub: 'चुनिंदा फ़िल्में, निबंध और कम्युनिटी अपलोड',
    trendingTitle: 'ट्रेंडिंग',
    trendingSub: 'KinoFrame पर सबसे लोकप्रिय वीडियो',
    subscriptionsTitle: 'सब्सक्रिप्शन',
    subscriptionsSub: 'जिन चैनलों को आप फ़ॉलो करते हैं उनके नए वीडियो',
    historyTitle: 'देखने का इतिहास',
    historySub: 'वे वीडियो जो आपने हाल ही में देखे हैं',
    likedTitle: 'पसंद किए गए वीडियो',
    likedSub: 'आपके पसंदीदा सेव किए हुए वीडियो',
    watchLaterTitle: 'बाद में देखें',
    watchLaterSub: 'अगले सेशन के लिए सहेजे गए वीडियो',
    uploadsTitle: 'मेरे अपलोड',
    uploadsSub: 'आपके खाते से प्रकाशित वीडियो',
    statsTitle: 'देखने के आँकड़े',
    statsSub: 'आपका कुल समय, स्ट्रीक और पसंदीदा श्रेणियाँ',

    // PWA & Common
    installApp: 'KinoFrame इंस्टॉल करें',
    installDesc: 'तेज़ शुरुआत और ऑफ़लाइन एक्सेस के लिए डिवाइस पर सेव करें।',
    installBtn: 'ऐप इंस्टॉल करें',
    installGuide: 'इंस्टॉल गाइड',
    close: 'बंद करें',
    cancel: 'रद्द करें',
    save: 'सेव करें',
    delete: 'हटाएँ',
  },
} as const;

export type I18nKey = keyof typeof DICT.en;

interface I18nContextValue {
  lang: AppLang;
  setLang: (lang: AppLang) => void;
  toggleLang: () => void;
  t: (key: I18nKey) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  toggleLang: () => {},
  t: (key) => DICT.en[key],
});

function loadInitialLang(): AppLang {
  try {
    return localStorage.getItem(LANG_KEY) === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(() => loadInitialLang());

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // Ignore storage failures
    }
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang: setLangState,
      toggleLang: () => setLangState((prev) => (prev === 'en' ? 'hi' : 'en')),
      t: (key: I18nKey) => DICT[lang][key] ?? DICT.en[key],
    }),
    [lang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
