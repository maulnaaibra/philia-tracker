export type SocialPlatformId =
  | 'discord'
  | 'instagram'
  | 'x'
  | 'tiktok'
  | 'youtube'
  | 'github'
  | 'telegram'
  | 'whatsapp'
  | 'facebook'
  | 'threads'
  | 'twitch'
  | 'spotify'
  | 'reddit'
  | 'linkedin'
  | 'pinterest'
  | 'line'
  | 'website';

export interface ProfileSocialLink {
  platform: SocialPlatformId;
  value: string;
}

export interface SocialPlatformMeta {
  id: SocialPlatformId;
  label: string;
  icon: string;
  placeholder: string;
  darkInvert?: boolean;
  buildHref: (raw: string) => string | null;
}

const iconUrl = (file: string) =>
  `${import.meta.env.BASE_URL}social-icons/${file}`;

export const PROFILE_META_ICONS = {
  language: iconUrl('language.png'),
  location: iconUrl('location.png'),
  target: iconUrl('target.png'),
  calendar: iconUrl('calendar.png'),
  discord: iconUrl('discord.png'),
} as const;

function stripAt(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

function asExplicitHttpsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed;
  return null;
}

function makeHandleUrl(
  raw: string,
  template: (cleanHandle: string) => string
): string | null {
  const explicit = asExplicitHttpsUrl(raw);
  if (explicit) return explicit;
  const clean = stripAt(raw);
  if (!clean) return null;
  return template(encodeURIComponent(clean));
}

export const SOCIAL_PLATFORMS: SocialPlatformMeta[] = [
  {
    id: 'discord',
    label: 'Discord',
    icon: iconUrl('discord.png'),
    placeholder: '@username atau link invite',
    buildHref: (raw) => asExplicitHttpsUrl(raw),
  },
  {
    id: 'instagram',
    label: 'Instagram',
    icon: iconUrl('instagram.png'),
    placeholder: '@username',
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://instagram.com/${h}`),
  },
  {
    id: 'x',
    label: 'X / Twitter',
    icon: iconUrl('x.png'),
    placeholder: '@username',
    darkInvert: true,
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://x.com/${h}`),
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    icon: iconUrl('tiktok.png'),
    placeholder: '@username',
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://www.tiktok.com/@${h}`),
  },
  {
    id: 'youtube',
    label: 'YouTube',
    icon: iconUrl('youtube.png'),
    placeholder: '@channel atau URL',
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://www.youtube.com/@${h}`),
  },
  {
    id: 'github',
    label: 'GitHub',
    icon: iconUrl('github.png'),
    placeholder: 'username',
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://github.com/${h}`),
  },
  {
    id: 'telegram',
    label: 'Telegram',
    icon: iconUrl('telegram.png'),
    placeholder: '@username',
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://t.me/${h}`),
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    icon: iconUrl('whatsapp.png'),
    placeholder: '6281234567890 atau link',
    buildHref: (raw) => {
      const explicit = asExplicitHttpsUrl(raw);
      if (explicit) return explicit;
      const digits = raw.replace(/[^\d]/g, '');
      return digits.length >= 6 ? `https://wa.me/${digits}` : null;
    },
  },
  {
    id: 'facebook',
    label: 'Facebook',
    icon: iconUrl('facebook.png'),
    placeholder: 'username atau link profil',
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://facebook.com/${h}`),
  },
  {
    id: 'threads',
    label: 'Threads',
    icon: iconUrl('threads.png'),
    placeholder: '@username',
    darkInvert: true,
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://www.threads.net/@${h}`),
  },
  {
    id: 'twitch',
    label: 'Twitch',
    icon: iconUrl('twitch.png'),
    placeholder: 'username',
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://www.twitch.tv/${h}`),
  },
  {
    id: 'spotify',
    label: 'Spotify',
    icon: iconUrl('spotify.png'),
    placeholder: 'link profil Spotify',
    buildHref: (raw) =>
      asExplicitHttpsUrl(raw) ||
      makeHandleUrl(raw, (h) => `https://open.spotify.com/user/${h}`),
  },
  {
    id: 'reddit',
    label: 'Reddit',
    icon: iconUrl('reddit.png'),
    placeholder: 'username',
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://www.reddit.com/u/${h}`),
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    icon: iconUrl('linkedin.png'),
    placeholder: 'username atau URL',
    buildHref: (raw) =>
      makeHandleUrl(raw, (h) => `https://www.linkedin.com/in/${h}`),
  },
  {
    id: 'pinterest',
    label: 'Pinterest',
    icon: iconUrl('pinterest.png'),
    placeholder: 'username',
    buildHref: (raw) => makeHandleUrl(raw, (h) => `https://pinterest.com/${h}`),
  },
  {
    id: 'line',
    label: 'LINE',
    icon: iconUrl('line.png'),
    placeholder: 'ID LINE atau link',
    buildHref: (raw) => asExplicitHttpsUrl(raw),
  },
  {
    id: 'website',
    label: 'Website / Lainnya',
    icon: iconUrl('globe.png'),
    placeholder: 'https://...',
    buildHref: (raw) => {
      const explicit = asExplicitHttpsUrl(raw);
      if (explicit) return explicit;
      const t = raw.trim();
      if (t && /^[^\s]+\.[^\s]+$/.test(t)) return `https://${t}`;
      return null;
    },
  },
];

const PLATFORM_BY_ID = new Map<SocialPlatformId, SocialPlatformMeta>(
  SOCIAL_PLATFORMS.map((p) => [p.id, p])
);

export function getSocialPlatformMeta(id: string): SocialPlatformMeta {
  return (
    PLATFORM_BY_ID.get(id as SocialPlatformId) ??
    PLATFORM_BY_ID.get('website')!
  );
}

export function sanitizeSocialLinks(input: unknown): ProfileSocialLink[] {
  if (!Array.isArray(input)) return [];
  const out: ProfileSocialLink[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const rawPlat = String((item as { platform?: unknown }).platform || '').toLowerCase();
    const platform: SocialPlatformId = PLATFORM_BY_ID.has(
      rawPlat as SocialPlatformId
    )
      ? (rawPlat as SocialPlatformId)
      : 'website';
    const value = String((item as { value?: unknown }).value || '')
      .replace(/[\[\]\r\n]/g, '')
      .trim()
      .slice(0, 120);
    if (!value) continue;
    out.push({ platform, value });
  }
  return out;
}

export function formatSocialDisplayValue(link: ProfileSocialLink): string {
  const v = link.value.trim();
  if (/^https?:\/\//i.test(v)) {
    try {
      const u = new URL(v);
      const path = u.pathname.replace(/\/+$/, '');
      if (path && path !== '/') {
        const last = path.split('/').filter(Boolean).pop() || u.hostname;
        return decodeURIComponent(last);
      }
      return u.hostname.replace(/^www\./, '');
    } catch {
      return v;
    }
  }
  return v;
}
