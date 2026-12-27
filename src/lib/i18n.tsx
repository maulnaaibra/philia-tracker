import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { installAutoTranslator, uninstallAutoTranslator } from './autoTranslate';

export type Language = 'id' | 'en' | 'ja';

export const LANGUAGES: Array<{ id: Language; label: string; short: string }> = [
  { id: 'id', label: 'Bahasa Indonesia', short: 'ID' },
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'ja', label: '日本語', short: 'JA' },
];

const STORAGE_KEY = 'immersiontrack_language_v1';

type Dict = Record<string, string>;

const ID: Dict = {
  'nav.overview': 'Overview',
  'nav.leaderboard': 'Leaderboard',
  'nav.profile': 'Profil',
  'nav.library': 'Library',
  'nav.browse': 'Browse',
  'nav.catalog': 'Katalog',
  'nav.stats': 'Stats',
  'nav.goals': 'Goals',
  'nav.achievements': 'Achievements',
  'nav.activity': 'Activity',
  'nav.devices': 'Devices',
  'nav.section': 'Navigasi',

  'header.openMenu': 'Buka menu navigasi',
  'header.darkTheme': 'Tema Gelap',
  'header.lightTheme': 'Tema Terang',
  'header.shortcuts': 'Shortcuts',
  'header.cloudSynced': 'Cloud Synced',
  'header.logSession': 'Catat Sesi',
  'header.logShort': 'Log',
  'header.settings': 'Pengaturan & Background',
  'header.logout': 'Keluar',
  'header.leaderboard': 'Leaderboard',
  'header.openLeaderboard': 'Buka Leaderboard & Peringkat Komunitas',
  'header.openShortcuts': 'Buka Pintasan & Command Palette',

  'common.refresh': 'Refresh',
  'common.search': 'Cari',
  'common.save': 'Simpan',
  'common.cancel': 'Batal',
  'common.close': 'Tutup',
  'common.loading': 'Memuat...',
  'common.back': 'Kembali',
  'common.profile': 'Profil',
  'common.sessions': 'sesi',
  'common.hours': 'jam',
  'common.minutes': 'mnt',
  'common.cards': 'kartu',
  'common.days': 'hari',
  'common.you': 'Anda',
  'common.level': 'Level',

  'leaderboard.title': 'Leaderboard & Peringkat Komunitas',
  'leaderboard.subtitle': 'Data asli {count} pelajar aktif dari database — foto profil, progres JLPT, dan streak.',
  'leaderboard.position': 'Posisi Anda: #{rank} / {total}',
  'leaderboard.editProfile': 'Edit Foto & Profil Saya',
  'leaderboard.allRanks': 'Semua Peringkat Pelajar ({count})',
  'leaderboard.sortBy': 'Urut Total Jam & Sesi',
  'leaderboard.feed': 'Aktivitas Komunitas Terbaru',
  'leaderboard.feedEmpty': 'Belum ada sesi immersion publik tercatat.',
  'leaderboard.viewProfile': 'Cek Profil',
  'leaderboard.myProfile': 'Profil Saya',
  'leaderboard.connect': 'Hubungkan Discord / astraJLPT',

  'astra.brand': 'astraJLPT · Philia Space',
  'astra.subtitle': 'The Philia Space community ranking — terhubung dengan Philia Tracker.',
  'astra.open': 'Buka Leaderboard Asli',
  'astra.tabExam': 'JLPT exam',
  'astra.tabWeek': 'This week',
  'astra.tabCards': 'Known cards',
  'astra.combined': 'Gabungan',
  'astra.combinedTitle': 'Gabungan Immersion + astraJLPT ({count})',
  'astra.syncMine': 'Sinkronkan Skor Saya',

  'browse.title': 'Browse & Streaming',
  'browse.subtitle': 'Manga, anime, dan novel langsung dari web — plus kelola repo extension.',
  'browse.manageSources': 'Kelola Sumber ({count})',
  'browse.tabManga': 'Manga',
  'browse.tabAnime': 'Anime',
  'browse.tabNovel': 'Novel',
  'browse.tabExtension': 'Extension',
  'browse.searchManga': 'Cari manga (contoh: Frieren)',
  'browse.searchAnime': 'Cari anime (contoh: Sousou no Frieren)',
  'browse.noResult': 'Tidak ada hasil. Coba kata kunci lain.',
  'browse.chapters': 'Chapter ({count})',
  'browse.noChapters': 'Belum ada chapter publik untuk judul ini.',
  'browse.searchNovel': 'Cari judul anime untuk melihat info & trailer.',

  'log.title': 'Catat Sesi Immersion',
  'log.editTitle': 'Edit Sesi Immersion',
  'log.mediaTitle': 'Judul Media / Konten',
  'log.activityName': 'Nama Aktivitas',
  'log.type': 'Tipe Media / Aktivitas',
  'log.duration': 'Durasi (menit)',
  'log.date': 'Tanggal',
  'log.cardsMined': 'Kartu / Kosakata Baru',
  'log.notes': 'Catatan Sesi (opsional)',
  'log.save': 'Simpan Sesi',
  'log.saveEdit': 'Simpan Perubahan',

  'auth.signinTitle': 'Masuk ke Philia Tracker',
  'auth.signupTitle': 'Buat Akun Baru',
  'auth.signinTab': 'Masuk Akun',
  'auth.signupTab': 'Daftar Baru',
  'auth.email': 'Email',
  'auth.phone': 'Nomor Telepon',
  'auth.password': 'Password (min. 8 karakter)',
  'auth.forgot': 'Lupa password?',
  'auth.otherOptions': 'opsi lain',
  'auth.google': 'Lanjutkan dengan Google',
  'auth.discord': 'Lanjutkan dengan Discord',

  'landing.navSummary': 'Ringkasan',
  'landing.navCalculator': 'Kalkulator JLPT',
  'landing.navCatalog': 'Katalog Media',
  'landing.navFeatures': 'Fitur',
  'landing.navLeaderboard': 'Leaderboard',
  'landing.dashboard': 'Ke Dashboard Anda',
  'landing.settings': 'Pengaturan & Background',
  'landing.tagline': 'Platform Pelacakan & Analitik Immersion Bahasa',
  'landing.heroLine1': 'Ukur Konsistensi & Progres',
  'landing.heroLine2': 'Immersion Bahasamu',
  'landing.cta': 'Lanjutkan Progres Saya',
  'landing.heroPrimaryCta': 'Mulai Tracking',
  'landing.accountSwitch': 'Akun & Ganti Login',
  'landing.login': 'Login / Daftar',

  'landing.heroDesc':
    'Catat setiap sesi menonton anime, membaca novel, manga, visual novel, podcast, hingga review Anki dalam satu dashboard modern.',
  'landing.chipCatalog': '{count}+ Katalog Media Bergambar',
  'landing.chipAnalytics': 'Analitik & Tahap JLPT N5–N1',
  'landing.chipTracker': 'Desktop Tracker + AnkiConnect',
  'landing.chipTheme': 'Tema & Background Kustom',
  'landing.sectionCalculator': 'Kalkulator Target & Estimasi JLPT',
  'landing.sectionCatalog': 'Cuplikan {count}+ Katalog Media Immersion',
  'landing.sectionFeatures': 'Dirancang untuk Pelajar Bahasa Jangka Panjang',
  'landing.sectionCommunity': 'Peringkat & Aktivitas Komunitas',
  'landing.topLearners': 'Top Komunitas Aktif (Live Database)',
  'landing.recentActivity': 'Aktivitas Immersion Terbaru',
  'landing.ctaQuestion': 'Siap mencatatkan perjalanan bahasamu sendiri?',
  'landing.discord': 'Gabung Discord Komunitas',
  'landing.authSignup': 'Buat Akun Philia Tracker',
  'landing.authSignin': 'Masuk ke Akun',
  'dashboard.quickLog': 'Catat Cepat 1-Klik:',
  'dashboard.summary': 'Ringkasan Progres',
  'dashboard.streakAccum': 'Streak & Akumulasi',
  'dashboard.bestStreak': 'Terbaik: {days} hari',
  'dashboard.targetToday': 'Target Hari Ini',
  'dashboard.totalMonth': 'Total Bulan Ini',
  'profile.edit': 'Edit Profil',
  'profile.streakConsistency': 'Konsistensi Streak',
  'profile.bestStreakLine': 'Rekor terbaik: {days} hari berturut-turut',
  'profile.mediaLearned': 'Media yang Dipelajari oleh {name}',
  'profile.badges': 'Badge & Pencapaian Terbuka',
  'profile.noBadges': 'Catat sesi immersion pertamamu untuk membuka badge pencapaian!',
  'activity.recentTitle': 'Riwayat Sesi Terbaru',
  'activity.allTitle': 'Semua Riwayat Immersion',
  'activity.count': '{count} sesi tercatat',
  'activity.viewAll': 'Lihat Semua ({count})',
  'activity.searchPlaceholder': 'Cari judul atau catatan...',
  'activity.sortNewest': 'Urutkan: Terbaru',
  'activity.sortDuration': 'Urutkan: Durasi Terlama',
  'activity.sortCards': 'Urutkan: Kartu Terbanyak',
  'activity.today': 'Hari Ini',
  'activity.all': 'Semua',
  'activity.empty': 'Belum ada catatan immersion yang cocok.',
  'settings.appearanceTitle': 'Tampilan, Wallpaper & Blur Tema',
  'settings.appearanceDesc': 'Atur wallpaper, blur & opacity wallpaper, serta blur kaca tema secara langsung. Tersimpan otomatis di browser Anda.',
  'settings.dataTitle': 'Manajemen Data & Backup Cloud',
  'settings.dataDesc': 'Ekspor cadangan riwayat belajar ke file JSON atau impor data cadangan langsung ke akun cloud Anda.',
  'settings.rls': 'Terlindung RLS',
  'settings.export': 'Ekspor Backup JSON',
  'settings.import': 'Impor Backup JSON',
  'settings.syncLocal': 'Sinkronkan Data Lokal ke Cloud',
  'settings.syncing': 'Mengunggah...',
  'settings.backToDashboard': 'Kembali ke Dashboard',
  'settings.language': 'Bahasa Tampilan',
  'settings.languageHint': 'Pilih bahasa antarmuka aplikasi.',
};

const EN: Dict = {
  'nav.overview': 'Overview',
  'nav.leaderboard': 'Leaderboard',
  'nav.profile': 'Profile',
  'nav.library': 'Library',
  'nav.browse': 'Browse',
  'nav.catalog': 'Catalog',
  'nav.stats': 'Stats',
  'nav.goals': 'Goals',
  'nav.achievements': 'Achievements',
  'nav.activity': 'Activity',
  'nav.devices': 'Devices',
  'nav.section': 'Navigation',

  'header.openMenu': 'Open navigation menu',
  'header.darkTheme': 'Dark theme',
  'header.lightTheme': 'Light theme',
  'header.shortcuts': 'Shortcuts',
  'header.cloudSynced': 'Cloud synced',
  'header.logSession': 'Log session',
  'header.logShort': 'Log',
  'header.settings': 'Settings & background',
  'header.logout': 'Sign out',
  'header.leaderboard': 'Leaderboard',
  'header.openLeaderboard': 'Open community leaderboard',
  'header.openShortcuts': 'Open shortcuts & command palette',

  'common.refresh': 'Refresh',
  'common.search': 'Search',
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.loading': 'Loading...',
  'common.back': 'Back',
  'common.profile': 'Profile',
  'common.sessions': 'sessions',
  'common.hours': 'hours',
  'common.minutes': 'min',
  'common.cards': 'cards',
  'common.days': 'days',
  'common.you': 'You',
  'common.level': 'Level',

  'leaderboard.title': 'Community Leaderboard & Rankings',
  'leaderboard.subtitle': 'Live data of {count} active learners — profile photos, JLPT progress, and streaks.',
  'leaderboard.position': 'Your position: #{rank} / {total}',
  'leaderboard.editProfile': 'Edit My Photo & Profile',
  'leaderboard.allRanks': 'All Learner Rankings ({count})',
  'leaderboard.sortBy': 'Sorted by Hours & Sessions',
  'leaderboard.feed': 'Recent Community Activity',
  'leaderboard.feedEmpty': 'No public immersion sessions recorded yet.',
  'leaderboard.viewProfile': 'View Profile',
  'leaderboard.myProfile': 'My Profile',
  'leaderboard.connect': 'Connect Discord / astraJLPT',

  'astra.brand': 'astraJLPT · Philia Space',
  'astra.subtitle': 'The Philia Space community ranking — connected to Philia Tracker.',
  'astra.open': 'Open Original Leaderboard',
  'astra.tabExam': 'JLPT exam',
  'astra.tabWeek': 'This week',
  'astra.tabCards': 'Known cards',
  'astra.combined': 'Combined',
  'astra.combinedTitle': 'Immersion + astraJLPT Combined ({count})',
  'astra.syncMine': 'Sync My Score',

  'browse.title': 'Browse & Streaming',
  'browse.subtitle': 'Manga, anime, and novels right in the browser — plus extension repo management.',
  'browse.manageSources': 'Manage Sources ({count})',
  'browse.tabManga': 'Manga',
  'browse.tabAnime': 'Anime',
  'browse.tabNovel': 'Novel',
  'browse.tabExtension': 'Extension',
  'browse.searchManga': 'Search manga (e.g. Frieren)',
  'browse.searchAnime': 'Search anime (e.g. Sousou no Frieren)',
  'browse.noResult': 'No results. Try another keyword.',
  'browse.chapters': 'Chapters ({count})',
  'browse.noChapters': 'No public chapters for this title yet.',
  'browse.searchNovel': 'Search an anime title to see info & trailers.',

  'log.title': 'Log Immersion Session',
  'log.editTitle': 'Edit Immersion Session',
  'log.mediaTitle': 'Media / Content Title',
  'log.activityName': 'Activity Name',
  'log.type': 'Media / Activity Type',
  'log.duration': 'Duration (minutes)',
  'log.date': 'Date',
  'log.cardsMined': 'Cards / New Vocabulary',
  'log.notes': 'Session Notes (optional)',
  'log.save': 'Save Session',
  'log.saveEdit': 'Save Changes',

  'auth.signinTitle': 'Sign in to Philia Tracker',
  'auth.signupTitle': 'Create New Account',
  'auth.signinTab': 'Sign In',
  'auth.signupTab': 'Sign Up',
  'auth.email': 'Email',
  'auth.phone': 'Phone Number',
  'auth.password': 'Password (min. 8 characters)',
  'auth.forgot': 'Forgot password?',
  'auth.otherOptions': 'other options',
  'auth.google': 'Continue with Google',
  'auth.discord': 'Continue with Discord',

  'landing.navSummary': 'Overview',
  'landing.navCalculator': 'JLPT Calculator',
  'landing.navCatalog': 'Media Catalog',
  'landing.navFeatures': 'Features',
  'landing.navLeaderboard': 'Leaderboard',
  'landing.dashboard': 'Go to Dashboard',
  'landing.settings': 'Settings & Background',
  'landing.tagline': 'Language Immersion Tracking & Analytics Platform',
  'landing.heroLine1': 'Measure Consistency & Progress',
  'landing.heroLine2': 'of Your Language Immersion',
  'landing.cta': 'Continue My Progress',
  'landing.heroPrimaryCta': 'Start Tracking',
  'landing.accountSwitch': 'Account & Switch Login',
  'landing.login': 'Log In / Sign Up',

  'landing.heroDesc':
    'Track every anime, novel, manga, visual novel, podcast, and Anki review session in one modern dashboard.',
  'landing.chipCatalog': '{count}+ Illustrated Media Catalog',
  'landing.chipAnalytics': 'JLPT N5–N1 Analytics & Stages',
  'landing.chipTracker': 'Desktop Tracker + AnkiConnect',
  'landing.chipTheme': 'Custom Themes & Backgrounds',
  'landing.sectionCalculator': 'JLPT Target & Estimate Calculator',
  'landing.sectionCatalog': 'A Glimpse of {count}+ Immersion Media',
  'landing.sectionFeatures': 'Built for Long-Term Language Learners',
  'landing.sectionCommunity': 'Community Rankings & Activity',
  'landing.topLearners': 'Top Active Community (Live Database)',
  'landing.recentActivity': 'Latest Immersion Activity',
  'landing.ctaQuestion': 'Ready to record your own language journey?',
  'landing.discord': 'Join Community Discord',
  'landing.authSignup': 'Create Philia Tracker Account',
  'landing.authSignin': 'Sign In to Your Account',
  'dashboard.quickLog': 'One-click quick log:',
  'dashboard.summary': 'Progress Summary',
  'dashboard.streakAccum': 'Streak & Totals',
  'dashboard.bestStreak': 'Best: {days} days',
  'dashboard.targetToday': 'Today\'s Target',
  'dashboard.totalMonth': 'This Month\'s Total',
  'profile.edit': 'Edit Profile',
  'profile.streakConsistency': 'Streak Consistency',
  'profile.bestStreakLine': 'Best streak: {days} days in a row',
  'profile.mediaLearned': 'Media studied by {name}',
  'profile.badges': 'Unlocked Badges & Achievements',
  'profile.noBadges': 'Log your first immersion session to unlock achievement badges!',
  'activity.recentTitle': 'Recent Session History',
  'activity.allTitle': 'All Immersion History',
  'activity.count': '{count} sessions recorded',
  'activity.viewAll': 'View All ({count})',
  'activity.searchPlaceholder': 'Search title or notes...',
  'activity.sortNewest': 'Sort: Newest',
  'activity.sortDuration': 'Sort: Longest Duration',
  'activity.sortCards': 'Sort: Most Cards',
  'activity.today': 'Today',
  'activity.all': 'All',
  'activity.empty': 'No matching immersion records.',
  'settings.appearanceTitle': 'Appearance, Wallpaper & Theme Blur',
  'settings.appearanceDesc': 'Adjust wallpaper, wallpaper blur & opacity, and theme glass blur live. Saved automatically in your browser.',
  'settings.dataTitle': 'Data Management & Cloud Backup',
  'settings.dataDesc': 'Export your study history to a JSON file or import a backup directly into your cloud account.',
  'settings.rls': 'RLS protected',
  'settings.export': 'Export JSON Backup',
  'settings.import': 'Import JSON Backup',
  'settings.syncLocal': 'Sync Local Data to Cloud',
  'settings.syncing': 'Uploading...',
  'settings.backToDashboard': 'Back to Dashboard',
  'settings.language': 'Display Language',
  'settings.languageHint': 'Choose the app interface language.',
};

const JA: Dict = {
  'nav.overview': '概要',
  'nav.leaderboard': 'ランキング',
  'nav.profile': 'プロフィール',
  'nav.library': 'ライブラリ',
  'nav.browse': 'ブラウズ',
  'nav.catalog': 'カタログ',
  'nav.stats': '統計',
  'nav.goals': '目標',
  'nav.achievements': '実績',
  'nav.activity': '履歴',
  'nav.devices': 'デバイス',
  'nav.section': 'ナビゲーション',

  'header.openMenu': 'ナビゲーションを開く',
  'header.darkTheme': 'ダークテーマ',
  'header.lightTheme': 'ライトテーマ',
  'header.shortcuts': 'ショートカット',
  'header.cloudSynced': 'クラウド同期済み',
  'header.logSession': '記録する',
  'header.logShort': '記録',
  'header.settings': '設定と背景',
  'header.logout': 'ログアウト',
  'header.leaderboard': 'ランキング',
  'header.openLeaderboard': 'コミュニティランキングを開く',
  'header.openShortcuts': 'ショートカットを開く',

  'common.refresh': '更新',
  'common.search': '検索',
  'common.save': '保存',
  'common.cancel': 'キャンセル',
  'common.close': '閉じる',
  'common.loading': '読み込み中...',
  'common.back': '戻る',
  'common.profile': 'プロフィール',
  'common.sessions': 'セッション',
  'common.hours': '時間',
  'common.minutes': '分',
  'common.cards': 'カード',
  'common.days': '日',
  'common.you': 'あなた',
  'common.level': 'レベル',

  'leaderboard.title': 'コミュニティランキング',
  'leaderboard.subtitle': 'アクティブな学習者 {count} 人の実際のデータ — プロフィール写真、JLPT進捗、連続記録。',
  'leaderboard.position': 'あなたの順位: #{rank} / {total}',
  'leaderboard.editProfile': '写真とプロフィールを編集',
  'leaderboard.allRanks': '全学習者ランキング ({count})',
  'leaderboard.sortBy': '合計時間とセッション順',
  'leaderboard.feed': '最近のコミュニティ活動',
  'leaderboard.feedEmpty': '公開されているイマージョン記録はまだありません。',
  'leaderboard.viewProfile': 'プロフィールを見る',
  'leaderboard.myProfile': 'マイプロフィール',
  'leaderboard.connect': 'Discord / astraJLPT を連携',

  'astra.brand': 'astraJLPT · Philia Space',
  'astra.subtitle': 'The Philia Space コミュニティランキング — Philia Tracker と連携。',
  'astra.open': '元のランキングを開く',
  'astra.tabExam': 'JLPT exam',
  'astra.tabWeek': 'This week',
  'astra.tabCards': 'Known cards',
  'astra.combined': '統合',
  'astra.combinedTitle': 'イマージョン + astraJLPT 統合 ({count})',
  'astra.syncMine': '自分のスコアを同期',

  'browse.title': 'ブラウズ & ストリーミング',
  'browse.subtitle': 'ブラウザで直接マンガ・アニメ・小説を — 拡張リポジトリ管理も。',
  'browse.manageSources': 'ソース管理 ({count})',
  'browse.tabManga': 'マンガ',
  'browse.tabAnime': 'アニメ',
  'browse.tabNovel': '小説',
  'browse.tabExtension': '拡張機能',
  'browse.searchManga': 'マンガを検索（例: Frieren）',
  'browse.searchAnime': 'アニメを検索（例: Sousou no Frieren）',
  'browse.noResult': '結果がありません。別のキーワードを試してください。',
  'browse.chapters': 'チャプター ({count})',
  'browse.noChapters': 'この作品の公開チャプターはまだありません。',
  'browse.searchNovel': 'アニメのタイトルを検索して情報と予告編を見る。',

  'log.title': 'イマージョンセッションを記録',
  'log.editTitle': 'イマージョンセッションを編集',
  'log.mediaTitle': 'メディア / コンテンツ名',
  'log.activityName': 'アクティビティ名',
  'log.type': 'メディア / アクティビティの種類',
  'log.duration': '時間（分）',
  'log.date': '日付',
  'log.cardsMined': 'カード / 新語彙',
  'log.notes': 'セッションメモ（任意）',
  'log.save': 'セッションを保存',
  'log.saveEdit': '変更を保存',

  'auth.signinTitle': 'Philia Tracker にサインイン',
  'auth.signupTitle': '新しいアカウントを作成',
  'auth.signinTab': 'サインイン',
  'auth.signupTab': '新規登録',
  'auth.email': 'メール',
  'auth.phone': '電話番号',
  'auth.password': 'パスワード（8文字以上）',
  'auth.forgot': 'パスワードをお忘れですか？',
  'auth.otherOptions': 'その他の方法',
  'auth.google': 'Google で続ける',
  'auth.discord': 'Discord で続ける',

  'landing.navSummary': '概要',
  'landing.navCalculator': 'JLPT 計算機',
  'landing.navCatalog': 'メディアカタログ',
  'landing.navFeatures': '機能',
  'landing.navLeaderboard': 'ランキング',
  'landing.dashboard': 'ダッシュボードへ',
  'landing.settings': '設定と背景',
  'landing.tagline': '言語イマージョンの記録と分析プラットフォーム',
  'landing.heroLine1': '継続性と進捗を測定する',
  'landing.heroLine2': 'あなたの言語イマージョン',
  'landing.cta': '学習を続ける',
  'landing.heroPrimaryCta': '記録を始める',
  'landing.accountSwitch': 'アカウント・ログイン切替',
  'landing.login': 'ログイン / 登録',

  'landing.heroDesc':
    'アニメ、小説、マンガ、ビジュアルノベル、ポッドキャスト、Anki の復習まで、すべてのセッションを 1 つのモダンなダッシュボードで記録。',
  'landing.chipCatalog': '{count}+ イラスト付きメディアカタログ',
  'landing.chipAnalytics': 'JLPT N5–N1 分析とステージ',
  'landing.chipTracker': 'デスクトップトラッカー + AnkiConnect',
  'landing.chipTheme': 'カスタムテーマと背景',
  'landing.sectionCalculator': 'JLPT 目標と推定計算機',
  'landing.sectionCatalog': '{count}+ イマージョンメディアの抜粋',
  'landing.sectionFeatures': '長期的に学ぶ学習者のために設計',
  'landing.sectionCommunity': 'コミュニティランキングと活動',
  'landing.topLearners': 'トップアクティブコミュニティ（ライブデータ）',
  'landing.recentActivity': '最新のイマージョン活動',
  'landing.ctaQuestion': '自分の言語の旅を記録しませんか？',
  'landing.discord': 'コミュニティ Discord に参加',
  'landing.authSignup': 'Philia Tracker アカウントを作成',
  'landing.authSignin': 'アカウントにサインイン',
  'dashboard.quickLog': 'ワンクリック記録：',
  'dashboard.summary': '進捗の概要',
  'dashboard.streakAccum': '連続記録と累計',
  'dashboard.bestStreak': '最高: {days} 日',
  'dashboard.targetToday': '今日の目標',
  'dashboard.totalMonth': '今月の合計',
  'profile.edit': 'プロフィールを編集',
  'profile.streakConsistency': '連続記録の一貫性',
  'profile.bestStreakLine': '最高記録: {days} 日連続',
  'profile.mediaLearned': '{name} が学習したメディア',
  'profile.badges': '解除したバッジと実績',
  'profile.noBadges': '最初のイマージョンセッションを記録してバッジを解除しましょう！',
  'activity.recentTitle': '最近のセッション履歴',
  'activity.allTitle': 'すべてのイマージョン履歴',
  'activity.count': '{count} 件のセッション',
  'activity.viewAll': 'すべて見る ({count})',
  'activity.searchPlaceholder': 'タイトルやメモを検索...',
  'activity.sortNewest': '並び順: 新しい順',
  'activity.sortDuration': '並び順: 時間が長い順',
  'activity.sortCards': '並び順: カードが多い順',
  'activity.today': '今日',
  'activity.all': 'すべて',
  'activity.empty': '該当するイマージョン記録がありません。',
  'settings.appearanceTitle': '外観・壁紙・テーマのぼかし',
  'settings.appearanceDesc': '壁紙、壁紙のぼかしと不透明度、テーマのガラスぼかしを調整できます。ブラウザに自動保存されます。',
  'settings.dataTitle': 'データ管理とクラウドバックアップ',
  'settings.dataDesc': '学習履歴を JSON ファイルに書き出すか、バックアップをクラウドアカウントにインポートします。',
  'settings.rls': 'RLS で保護',
  'settings.export': 'JSON バックアップを書き出す',
  'settings.import': 'JSON バックアップを読み込む',
  'settings.syncLocal': 'ローカルデータをクラウドに同期',
  'settings.syncing': 'アップロード中...',
  'settings.backToDashboard': 'ダッシュボードに戻る',
  'settings.language': '表示言語',
  'settings.languageHint': 'アプリの表示言語を選択してください。',
};

const DICTS: Record<Language, Dict> = { id: ID, en: EN, ja: JA };

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

function detectInitialLang(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'id' || saved === 'en' || saved === 'ja') return saved;
  } catch {
    // ignore
  }
  return 'id';
}

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLangState] = useState<Language>(detectInitialLang);

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore
    }
    if (lang === 'id') {
      uninstallAutoTranslator();
    } else {
      // render manual butuh waktu; beberapa percobaan supaya konten yang
      // muncul belakangan tetap ikut diterjemahkan
      const timers = [150, 800, 2500].map((ms) =>
        window.setTimeout(() => installAutoTranslator(lang), ms)
      );
      return () => timers.forEach((timer) => window.clearTimeout(timer));
    }
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    if (next === 'id') {
      uninstallAutoTranslator();
    } else {
      window.setTimeout(() => installAutoTranslator(next), 160);
    }
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const template = DICTS[lang][key] ?? DICTS.id[key] ?? key;
      if (!vars) return template;
      return template.replace(/\{(\w+)\}/g, (_, name: string) =>
        String(vars[name] ?? `{${name}}`)
      );
    },
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      lang: 'id',
      setLang: () => {},
      t: (key: string) => key,
    };
  }
  return ctx;
}
