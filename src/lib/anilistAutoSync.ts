/**
 * Auto-log dari AniList (tanpa OAuth).
 *
 * Cara kerja (mengikuti pendekatan NihongoTracker): daftar anime publik di
 * akun AniList dibaca lewat GraphQL, lalu setiap kenaikan `progress` (episode
 * yang ditandai "watched") diubah menjadi log immersion. Durasi memakai
 * `duration` dari AniList; kalau tidak ada, dipakai 24 menit per episode.
 *
 * Idempoten: episode yang sudah ada di log (judul `Judul (Episode N)`) tidak
 * dibuat ulang.
 */

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

const QUERY = `
  query ($userName: String) {
    MediaListCollection(userName: $userName, type: ANIME) {
      lists {
        name
        entries {
          id
          status
          progress
          updatedAt
          media {
            id
            duration
            episodes
            title {
              romaji
              english
            }
          }
        }
      }
    }
  }
`;

export interface AniListEntry {
  status: string | null;
  progress: number;
  updatedAt: number;
  durationMinutes: number;
  episodes: number | null;
  romaji: string;
  english: string | null;
}

export interface AniListFetchResult {
  ok: boolean;
  error?: string;
  entries: AniListEntry[];
}

export async function fetchAniListAnime(
  userName: string
): Promise<AniListFetchResult> {
  const name = userName.trim();
  if (!name) return { ok: false, error: 'Username kosong', entries: [] };
  try {
    const res = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { userName: name } }),
    });
    const json = (await res.json()) as {
      data?: {
        MediaListCollection?: {
          lists?: Array<{
            entries?: Array<{
              status?: string | null;
              progress?: number | null;
              updatedAt?: number | null;
              media?: {
                duration?: number | null;
                episodes?: number | null;
                title?: { romaji?: string | null; english?: string | null };
              } | null;
            }>;
          }>;
        } | null;
      };
      errors?: Array<{ message?: string }>;
    };

    if (json.errors?.length) {
      return {
        ok: false,
        error: json.errors[0]?.message ?? 'AniList error',
        entries: [],
      };
    }

    const lists = json.data?.MediaListCollection?.lists ?? [];
    const entries: AniListEntry[] = [];
    for (const list of lists) {
      for (const entry of list.entries ?? []) {
        const romaji = entry.media?.title?.romaji?.trim();
        const progress = Number(entry.progress ?? 0);
        if (!romaji || !Number.isFinite(progress) || progress <= 0) continue;
        entries.push({
          status: entry.status ?? null,
          progress,
          updatedAt: Number(entry.updatedAt ?? 0) * 1000,
          durationMinutes: Number(entry.media?.duration ?? 0) || 0,
          episodes: entry.media?.episodes ?? null,
          romaji,
          english: entry.media?.title?.english ?? null,
        });
      }
    }

    return { ok: true, entries };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Gagal menghubungi AniList',
      entries: [],
    };
  }
}

const EPISODE_SUFFIX = /\s*\((?:episode|eps?\.?|chapter|ch\.?|bab)\s*(\d+)\)\s*$/i;

function baseTitle(title: string): string {
  return title.replace(EPISODE_SUFFIX, '').trim();
}

function localDateOf(ms: number): string {
  const d = ms > 0 ? new Date(ms) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface AniListLogDraft {
  title: string;
  duration_minutes: number;
  logged_date: string;
  notes: string;
}

/**
 * Hitung log yang perlu dibuat dari daftar AniList, tanpa menyentuh database.
 * `loggedTitles` adalah semua judul log yang sudah ada (format `Judul (Episode N)`).
 */
export function buildAniListLogs(
  entries: AniListEntry[],
  loggedTitles: string[],
  options: { withinDays?: number; maxPerTitle?: number; maxTotal?: number } = {}
): AniListLogDraft[] {
  const withinDays = options.withinDays ?? 14;
  const maxPerTitle = options.maxPerTitle ?? 12;
  const maxTotal = options.maxTotal ?? 50;
  const cutoff = Date.now() - withinDays * 24 * 60 * 60 * 1000;

  const loggedMax = new Map<string, number>();
  for (const title of loggedTitles) {
    const match = EPISODE_SUFFIX.exec(title);
    if (!match) continue;
    const key = baseTitle(title).toLowerCase();
    const ep = Number(match[1]);
    if (!Number.isFinite(ep)) continue;
    loggedMax.set(key, Math.max(loggedMax.get(key) ?? 0, ep));
  }

  const drafts: AniListLogDraft[] = [];
  for (const entry of entries) {
    if (entry.updatedAt && entry.updatedAt < cutoff) continue;
    const key = entry.romaji.toLowerCase();
    const already = loggedMax.get(key) ?? 0;
    if (entry.progress <= already) continue;

    const from = Math.max(already + 1, entry.progress - maxPerTitle + 1);
    const duration = entry.durationMinutes > 0 ? entry.durationMinutes : 24;
    const loggedDate = localDateOf(entry.updatedAt);

    for (let ep = from; ep <= entry.progress; ep += 1) {
      drafts.push({
        title: `${entry.romaji} (Episode ${ep})`,
        duration_minutes: Math.max(1, Math.min(240, Math.round(duration))),
        logged_date: loggedDate,
        notes: 'AniList auto-sync',
      });
      if (drafts.length >= maxTotal) return drafts;
    }
  }

  return drafts;
}
