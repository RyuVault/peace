export const LIMITS = {
  usernameMin: 3, usernameMax: 15, displayNameMax: 50, bioMax: 160, locationMax: 30, websiteMax: 100,
  postMax: 280, mediaPerPost: 4, altTextMax: 1000, dmMax: 1000, pollOptionsMin: 2, pollOptionsMax: 4,
  pollLabelMax: 25, pollMinMinutes: 5, pollMaxDays: 7, editWindowMinutes: 60, editMax: 5,
  reportNoteMax: 500, listNameMax: 50, listDescMax: 100, draftItemsMax: 25, interestsMax: 5,
  pageDefault: 20, pageMax: 50, searchQueryMax: 200, savedSearchMax: 20, imageMaxBytes: 20 * 1024 * 1024,
  videoMaxBytes: 100 * 1024 * 1024,
} as const;

export const TOPICS = ['tech', 'news', 'sports', 'entertainment', 'music', 'art', 'gaming', 'food', 'travel', 'science', 'politics', 'business'] as const;
export type Topic = (typeof TOPICS)[number];

export const SEED_COLORS = ['jade', 'clay', 'amber', 'plum', 'slate'] as const;
export type SeedColor = (typeof SEED_COLORS)[number];

export const REPORT_REASONS = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'impersonation', 'misinformation', 'other'] as const;
export const REPORT_REASON_LABEL: Record<string, string> = {
  spam: 'Spam atau manipulasi', harassment: 'Pelecehan atau perundungan', hate: 'Ujaran kebencian',
  sexual: 'Konten seksual', violence: 'Kekerasan atau ancaman', self_harm: 'Mendorong menyakiti diri',
  impersonation: 'Peniruan identitas', misinformation: 'Informasi menyesatkan', other: 'Lainnya',
};

export const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'root', 'system', 'support', 'help', 'peace', 'official', 'moderator', 'mod',
  'settings', 'home', 'search', 'explore', 'notifications', 'messages', 'bookmarks', 'lists', 'drafts',
  'admin', 'api', 'login', 'signup', 'about', 'terms', 'privacy', 'null', 'undefined', 'me', 'you', 'settings',
]);

export const AVATAR_DEFAULT = '/avatar.svg';
export const MAX_IMAGE_DIMENSION = 4096;
export const APP_NAME = 'Peace';
export const APP_TAGLINE = 'Obrolan ringan, ruang yang tenang.';
export const APP_VERSION = '1.0.0';

// Tagar yang dipetakan ke tiap topik untuk filter kategori di halaman Tren.
export const TOPIC_TAGS: Record<Topic, string[]> = {
  tech: ['tech', 'teknologi', 'ai', 'coding', 'programming', 'gadget', 'linux', 'opensource'],
  news: ['news', 'berita', 'breaking', 'update'],
  sports: ['sports', 'bola', 'sepakbola', 'badminton', 'nba', 'motogp', 'f1', 'bulutangkis'],
  entertainment: ['film', 'movie', 'series', 'drama', 'anime', 'entertainment', 'hiburan'],
  music: ['music', 'musik', 'lagu', 'spotify', 'playlist'],
  art: ['art', 'seni', 'design', 'desain', 'illustration', 'foto', 'photography'],
  gaming: ['gaming', 'game', 'gamer', 'valorant', 'minecraft', 'steam'],
  food: ['food', 'foodie', 'kuliner', 'masak', 'resep', 'coffee', 'kopi'],
  travel: ['travel', 'liburan', 'wisata', 'traveling', 'hotel', 'pantai'],
  science: ['science', 'sains', 'space', 'angkasa', 'riset', 'research'],
  politics: ['politik', 'politics', 'pemilu', 'election', 'pemerintah'],
  business: ['business', 'bisnis', 'startup', 'saham', 'investasi', 'ekonomi', 'umkm'],
};
