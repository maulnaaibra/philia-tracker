import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { MediaCover } from './MediaCover';
import { AppIcon } from './AppIcon';
import { parseLogSourceAndMeta } from '../lib/mediaLogos';
import { logXp } from '../utils/xp';
import {
  getCategoryMeta,
  type ImmersionLog,
  type SkillTrack,
} from '../types';
import {
  calculateLongestStreak,
  calculateStreak,
  getLocalDateString,
  getMilestoneProgress,
  getReadingListeningBalance,
} from '../utils/stats';

interface ChartsSectionProps {
  logs: ImmersionLog[];
}

function formatCompactChars(chars: number): string {
  if (chars >= 1000) {
    return `${(chars / 1000).toFixed(1).replace('.', ',')}k`;
  }
  return chars.toLocaleString('id-ID');
}

const CHART_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--db-surface)',
  borderColor: 'var(--db-border)',
  borderWidth: '1px',
  borderStyle: 'solid',
  borderRadius: '6px',
  color: 'var(--db-ink)',
  fontSize: '12px',
  padding: '8px 10px',
  boxShadow: '0 8px 20px -8px rgba(0, 0, 0, 0.2)',
};

export const ChartsSection: React.FC<ChartsSectionProps> = ({ logs }) => {
  const [range, setRange] = useState<7 | 30 | 90 | 'all'>(30);
  const [trackFilter, setTrackFilter] = useState<'all' | SkillTrack>('all');
  const [chartMetric, setChartMetric] = useState<
    'hours' | 'chars' | 'speed' | 'cards'
  >('hours');
  const [chartType, setChartType] = useState<'bar' | 'area'>('bar');
  const [pieMetric, setPieMetric] = useState<'minutes' | 'cards' | 'sessions'>(
    'minutes'
  );
  const [mediaCatFilter, setMediaCatFilter] = useState<string>('all');
  const [calcTargetHours, setCalcTargetHours] = useState<number>(600);
  const [calcDailyMinDraft, setCalcDailyMinDraft] = useState<number | null>(null);

  const filteredLogs = useMemo(() => {
    const today = new Date();
    const cutoffStr =
      range === 'all'
        ? null
        : (() => {
            const d = new Date(today);
            d.setDate(today.getDate() - (range - 1));
            return getLocalDateString(d);
          })();

    return logs.filter((l) => {
      if (cutoffStr && l.logged_date < cutoffStr) return false;
      if (trackFilter !== 'all') {
        return getCategoryMeta(l.category).track === trackFilter;
      }
      return true;
    });
  }, [logs, range, trackFilter]);

  const kpis = useMemo(() => {
    const totalMinutes = filteredLogs.reduce(
      (sum, l) => sum + l.duration_minutes,
      0
    );
    const totalHours = totalMinutes / 60;
    const totalCards = filteredLogs.reduce((sum, l) => sum + l.cards_mined, 0);
    const totalChars = filteredLogs.reduce(
      (sum, l) => sum + (l.characters_read ?? 0),
      0
    );
    const totalWords = filteredLogs.reduce(
      (sum, l) => sum + parseLogSourceAndMeta(l).wordsRead,
      0
    );
    const totalXp = filteredLogs.reduce((sum, l) => sum + logXp(l), 0);
    const readingMins = filteredLogs
      .filter((l) => (l.characters_read ?? 0) > 0)
      .reduce((s, l) => s + l.duration_minutes, 0);
    const avgCharsPerHour =
      totalChars > 0 && readingMins > 0
        ? Math.round((totalChars * 60) / readingMins)
        : 0;
    const activeDays = new Set(filteredLogs.map((l) => l.logged_date)).size;
    const spanDays = range === 'all' ? Math.max(1, activeDays) : range;
    const dailyAvgMinutes = Math.round(totalMinutes / Math.max(1, spanDays));

    const balance = getReadingListeningBalance(filteredLogs);
    const currentStreak = calculateStreak(logs);
    const longestStreak = calculateLongestStreak(logs);

    const allHours =
      logs.reduce((sum, l) => sum + l.duration_minutes, 0) / 60;
    const milestone = getMilestoneProgress(allHours);

    const last30Cutoff = (() => {
      const d = new Date();
      d.setDate(d.getDate() - 29);
      return getLocalDateString(d);
    })();
    const recent30Hours =
      logs
        .filter((l) => l.logged_date >= last30Cutoff)
        .reduce((s, l) => s + l.duration_minutes, 0) / 60;
    const avgHoursPerDay = recent30Hours / 30;
    const avgMinutes30d = Math.max(15, Math.round((recent30Hours * 60) / 30));
    const estDaysToNext =
      avgHoursPerDay > 0 && allHours < milestone.nextMilestone
        ? Math.ceil((milestone.nextMilestone - allHours) / avgHoursPerDay)
        : null;

    return {
      totalHours,
      totalCards,
      totalChars,
      totalWords,
      totalXp,
      avgCharsPerHour,
      logCount: filteredLogs.length,
      dailyAvgMinutes,
      balance,
      currentStreak,
      longestStreak,
      allHours,
      milestone,
      estDaysToNext,
      avgMinutes30d,
    };
  }, [filteredLogs, logs, range]);

  const timelineData = useMemo(() => {
    const minutesMap = new Map<string, number>();
    const cardsMap = new Map<string, number>();
    const charsMap = new Map<string, number>();
    const readingMinMap = new Map<string, number>();

    filteredLogs.forEach((l) => {
      minutesMap.set(
        l.logged_date,
        (minutesMap.get(l.logged_date) ?? 0) + l.duration_minutes
      );
      cardsMap.set(l.logged_date, (cardsMap.get(l.logged_date) ?? 0) + l.cards_mined);
      const ch = l.characters_read ?? 0;
      if (ch > 0) {
        charsMap.set(l.logged_date, (charsMap.get(l.logged_date) ?? 0) + ch);
        readingMinMap.set(
          l.logged_date,
          (readingMinMap.get(l.logged_date) ?? 0) + l.duration_minutes
        );
      }
    });

    if (range === 'all') {
      const monthMap = new Map<
        string,
        { minutes: number; cards: number; chars: number; readMin: number }
      >();
      filteredLogs.forEach((l) => {
        const monthKey = l.logged_date.slice(0, 7);
        const cur = monthMap.get(monthKey) ?? {
          minutes: 0,
          cards: 0,
          chars: 0,
          readMin: 0,
        };
        cur.minutes += l.duration_minutes;
        cur.cards += l.cards_mined;
        const ch = l.characters_read ?? 0;
        if (ch > 0) {
          cur.chars += ch;
          cur.readMin += l.duration_minutes;
        }
        monthMap.set(monthKey, cur);
      });
      return Array.from(monthMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([monthKey, val]) => ({
          label: monthKey,
          hours: Number((val.minutes / 60).toFixed(2)),
          cards: val.cards,
          chars: val.chars,
          speed:
            val.chars > 0 && val.readMin > 0
              ? Math.round((val.chars * 60) / val.readMin)
              : 0,
        }));
    }

    const result = [];
    const today = new Date();
    for (let i = range - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = getLocalDateString(d);
      const mins = minutesMap.get(key) ?? 0;
      const chars = charsMap.get(key) ?? 0;
      const rMins = readingMinMap.get(key) ?? 0;
      result.push({
        label: d.toLocaleDateString('id-ID', {
          day: '2-digit',
          month: 'short',
        }),
        hours: Number((mins / 60).toFixed(2)),
        cards: cardsMap.get(key) ?? 0,
        chars,
        speed: chars > 0 && rMins > 0 ? Math.round((chars * 60) / rMins) : 0,
      });
    }
    return result;
  }, [filteredLogs, range]);

  const mediaBreakdown = useMemo(() => {
    const grouped = new Map<
      string,
      {
        title: string;
        category: ImmersionLog['category'];
        appId: string;
        minutes: number;
        readMinutes: number;
        chars: number;
        words: number;
        cards: number;
        sessions: number;
        xp: number;
      }
    >();

    for (const l of filteredLogs) {
      const cleanTitle =
        l.title
          .replace(/\s*\((?:episode|eps?\.?|chapter|ch\.?|bab)\s*\d+\)\s*$/i, '')
          .trim() || l.title;
      const parsed = parseLogSourceAndMeta(l);
      const key = `${cleanTitle.toLowerCase()}::${l.category}`;
      const cur = grouped.get(key) ?? {
        title: cleanTitle,
        category: l.category,
        appId: parsed.appId || parsed.siteId || '',
        minutes: 0,
        readMinutes: 0,
        chars: 0,
        words: 0,
        cards: 0,
        sessions: 0,
        xp: 0,
      };
      cur.minutes += l.duration_minutes || 0;
      cur.cards += l.cards_mined || 0;
      cur.sessions += 1;
      cur.xp += logXp(l);
      const ch = l.characters_read ?? 0;
      if (ch > 0) {
        cur.chars += ch;
        cur.readMinutes += l.duration_minutes || 0;
      }
      cur.words += parsed.wordsRead;
      if (!cur.appId && (parsed.appId || parsed.siteId)) {
        cur.appId = parsed.appId || parsed.siteId;
      }
      grouped.set(key, cur);
    }

    return Array.from(grouped.values())
      .filter((m) => mediaCatFilter === 'all' || m.category === mediaCatFilter)
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 15);
  }, [filteredLogs, mediaCatFilter]);

  const mediaDistribution = useMemo(() => {
    const buckets = new Map<
      string,
      { name: string; color: string; minutes: number; cards: number; sessions: number }
    >();

    filteredLogs.forEach((l) => {
      const meta = getCategoryMeta(l.category);
      const existing = buckets.get(meta.label);
      if (existing) {
        existing.minutes += l.duration_minutes;
        existing.cards += l.cards_mined;
        existing.sessions += 1;
      } else {
        buckets.set(meta.label, {
          name: meta.label,
          color: meta.color,
          minutes: l.duration_minutes,
          cards: l.cards_mined,
          sessions: 1,
        });
      }
    });

    return Array.from(buckets.values())
      .map((item) => ({
        ...item,
        value:
          pieMetric === 'minutes'
            ? item.minutes
            : pieMetric === 'cards'
              ? item.cards
              : item.sessions,
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredLogs, pieMetric]);

  const totalPieValue = mediaDistribution.reduce((acc, c) => acc + c.value, 0);

  const metricColor =
    chartMetric === 'hours'
      ? 'var(--db-accent)'
      : chartMetric === 'chars'
        ? '#0ea5e9'
        : chartMetric === 'speed'
          ? '#64748b'
          : '#6366f1';

  const periodLabel =
    range === 'all' ? 'Semua waktu' : `${range} hari terakhir`;

  const reachedCount = kpis.milestone.milestones.filter(
    (m) => kpis.allHours >= m
  ).length;
  const milestoneTrackPct =
    kpis.milestone.milestones.length > 1
      ? Math.min(
          100,
          Math.max(
            0,
            ((reachedCount - 1 + kpis.milestone.progress / 100) /
              (kpis.milestone.milestones.length - 1)) *
              100
          )
        )
      : kpis.milestone.progress;

  return (
    <div className="db-page">
      {/* Header & clean underline period tabs */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="db-page-title">Statistik</h2>
            <p className="db-muted mt-0.5">
              Ringkasan {periodLabel.toLowerCase()}
              {trackFilter !== 'all' ? ` · ${trackFilter}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                { id: 'all', label: 'Semua tipe' },
                { id: 'listening', label: 'Listening' },
                { id: 'reading', label: 'Reading' },
                { id: 'study', label: 'Study' },
              ] as const
            ).map((tr) => (
              <button
                key={tr.id}
                type="button"
                data-active={trackFilter === tr.id ? 'true' : 'false'}
                onClick={() => setTrackFilter(tr.id)}
                className="db-filter-btn"
              >
                {tr.label}
              </button>
            ))}
          </div>
        </div>

        <div className="db-tabs">
          {(
            [
              { id: 7, label: '7 Hari' },
              { id: 30, label: '30 Hari' },
              { id: 90, label: '90 Hari' },
              { id: 'all', label: 'Semua' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-active={range === item.id ? 'true' : 'false'}
              onClick={() => setRange(item.id)}
              className="db-tab"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* Unified flat editorial stat strip */}
      <section className="space-y-4">
        <div className="db-stat-strip db-stat-strip-cols-4">
          <div className="db-stat-cell space-y-1">
            <div className="db-label">Total jam</div>
            <div className="db-metric-lg">
              {kpis.totalHours.toFixed(1).replace('.', ',')}{' '}
              <span
                className="text-base font-medium"
                style={{ color: 'var(--db-ink-muted)' }}
              >
                jam
              </span>
            </div>
            <div className="db-muted tabular-nums">
              {kpis.logCount} sesi · +{kpis.totalCards.toLocaleString('id-ID')} kartu
            </div>
          </div>

          <div className="db-stat-cell space-y-1">
            <div className="db-label">Rata-rata harian</div>
            <div className="db-metric-lg">
              {kpis.dailyAvgMinutes}{' '}
              <span
                className="text-base font-medium"
                style={{ color: 'var(--db-ink-muted)' }}
              >
                mnt/hari
              </span>
            </div>
            <div className="db-muted tabular-nums">
              +{kpis.totalXp.toLocaleString('id-ID')} EXP
            </div>
          </div>

          <div className="db-stat-cell space-y-1">
            <div className="db-label">Karakter dibaca</div>
            <div
              className="db-metric-lg"
              title={`${kpis.totalChars.toLocaleString('id-ID')} karakter`}
            >
              {formatCompactChars(kpis.totalChars)}
            </div>
            <div className="db-muted tabular-nums">
              {kpis.avgCharsPerHour > 0
                ? `${kpis.avgCharsPerHour.toLocaleString('id-ID')} kar/jam`
                : kpis.totalWords > 0
                  ? `~${kpis.totalWords.toLocaleString('id-ID')} kata`
                  : 'Belum ada data baca'}
            </div>
          </div>

          <div className="db-stat-cell space-y-1">
            <div className="db-label">Streak aktif</div>
            <div className="db-metric-lg">
              {kpis.currentStreak}{' '}
              <span
                className="text-base font-medium"
                style={{ color: 'var(--db-ink-muted)' }}
              >
                hari
              </span>
            </div>
            <div className="db-muted tabular-nums">
              Terbaik {kpis.longestStreak} hari
            </div>
          </div>
        </div>

        {/* Single calm input distribution bar + text summary */}
        <div className="space-y-2">
          <div className="db-progress-track flex">
            {kpis.balance.listeningPct > 0 && (
              <div
                className="h-full"
                style={{
                  width: `${kpis.balance.listeningPct}%`,
                  backgroundColor: 'var(--db-accent)',
                }}
              />
            )}
            {kpis.balance.readingPct > 0 && (
              <div
                className="h-full"
                style={{
                  width: `${kpis.balance.readingPct}%`,
                  backgroundColor: '#64748b',
                }}
              />
            )}
            {kpis.balance.studyPct > 0 && (
              <div
                className="h-full"
                style={{
                  width: `${kpis.balance.studyPct}%`,
                  backgroundColor: '#94a3b8',
                }}
              />
            )}
          </div>
          <div className="db-muted tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              Listening {(kpis.balance.listeningMin / 60).toFixed(1).replace('.', ',')} jam ({kpis.balance.listeningPct}%)
            </span>
            <span>·</span>
            <span>
              Reading {(kpis.balance.readingMin / 60).toFixed(1).replace('.', ',')} jam ({kpis.balance.readingPct}%)
            </span>
            <span>·</span>
            <span>
              Anki / Study {(kpis.balance.studyMin / 60).toFixed(1).replace('.', ',')} jam ({kpis.balance.studyPct}%)
            </span>
            <span>·</span>
            <span>
              Rasio L/R {kpis.balance.inputListeningPct}% / {kpis.balance.inputReadingPct}%
            </span>
          </div>
        </div>
      </section>

      {/* Progress Timeline */}
      <section className="db-section space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h3 className="db-section-title">Progress timeline</h3>
            <p className="db-muted mt-0.5">
              Tren{' '}
              {chartMetric === 'hours'
                ? 'jam immersion'
                : chartMetric === 'chars'
                  ? 'karakter Jepang dibaca'
                  : chartMetric === 'speed'
                    ? 'kecepatan baca (karakter/jam)'
                    : 'kartu Anki harian'}
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-0.5">
              {(
                [
                  { id: 'hours', label: 'Jam' },
                  { id: 'chars', label: 'Karakter' },
                  { id: 'speed', label: 'Kecepatan' },
                  { id: 'cards', label: 'Kartu' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-active={chartMetric === m.id ? 'true' : 'false'}
                  onClick={() => setChartMetric(m.id)}
                  className="db-filter-btn"
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div
              className="w-px h-4 hidden sm:block"
              style={{ backgroundColor: 'var(--db-border)' }}
            />
            <div className="flex items-center gap-0.5">
              {(
                [
                  { id: 'bar', label: 'Bar' },
                  { id: 'area', label: 'Area' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-active={chartType === t.id ? 'true' : 'false'}
                  onClick={() => setChartType(t.id)}
                  className="db-filter-btn"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'bar' ? (
              <BarChart data={timelineData}>
                <CartesianGrid
                  stroke="rgba(148, 163, 184, 0.14)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  stroke="#7c8b9e"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#7c8b9e"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  formatter={(val) => [
                    `${val ?? 0} ${
                      chartMetric === 'hours'
                        ? 'jam'
                        : chartMetric === 'chars'
                          ? 'karakter'
                          : chartMetric === 'speed'
                            ? 'kar/jam'
                            : 'kartu'
                    }`,
                    chartMetric === 'hours'
                      ? 'Durasi'
                      : chartMetric === 'chars'
                        ? 'Karakter'
                        : chartMetric === 'speed'
                          ? 'Kecepatan'
                          : 'Kartu Anki',
                  ]}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  itemStyle={{ color: 'var(--db-ink)' }}
                  labelStyle={{ color: 'var(--db-ink-muted)', marginBottom: 2 }}
                />
                <Bar
                  dataKey={chartMetric}
                  fill={metricColor}
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            ) : (
              <AreaChart data={timelineData}>
                <defs>
                  <linearGradient id="timelineFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={metricColor} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={metricColor} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="rgba(148, 163, 184, 0.14)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  stroke="#7c8b9e"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#7c8b9e"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                />
                <Tooltip
                  cursor={{ stroke: 'rgba(148, 163, 184, 0.28)', strokeWidth: 1 }}
                  formatter={(val) => [
                    `${val ?? 0} ${
                      chartMetric === 'hours'
                        ? 'jam'
                        : chartMetric === 'chars'
                          ? 'karakter'
                          : chartMetric === 'speed'
                            ? 'kar/jam'
                            : 'kartu'
                    }`,
                    chartMetric === 'hours'
                      ? 'Durasi'
                      : chartMetric === 'chars'
                        ? 'Karakter'
                        : chartMetric === 'speed'
                          ? 'Kecepatan'
                          : 'Kartu Anki',
                  ]}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  itemStyle={{ color: 'var(--db-ink)' }}
                  labelStyle={{ color: 'var(--db-ink-muted)', marginBottom: 2 }}
                />
                <Area
                  type="monotone"
                  dataKey={chartMetric}
                  stroke={metricColor}
                  strokeWidth={1.75}
                  fill="url(#timelineFill)"
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </section>

      {/* Media Distribution & Type Breakdown (open 2-col layout) */}
      <section className="db-section grid lg:grid-cols-2 gap-8">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="db-section-title">Distribusi media</h3>
            <div className="flex items-center gap-0.5">
              {(
                [
                  { id: 'minutes', label: 'Waktu' },
                  { id: 'cards', label: 'Kartu' },
                  { id: 'sessions', label: 'Sesi' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-active={pieMetric === m.id ? 'true' : 'false'}
                  onClick={() => setPieMetric(m.id)}
                  className="db-filter-btn"
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {mediaDistribution.length === 0 ? (
            <div className="h-56 flex items-center justify-center db-muted">
              Belum ada data pada filter ini.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={mediaDistribution}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={2}
                    stroke="none"
                  >
                    {mediaDistribution.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => [
                      `${val ?? 0} ${
                        pieMetric === 'minutes'
                          ? 'menit'
                          : pieMetric === 'cards'
                            ? 'kartu'
                            : 'sesi'
                      }`,
                      'Total',
                    ]}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={{ color: 'var(--db-ink)' }}
                    labelStyle={{ color: 'var(--db-ink-muted)', marginBottom: 2 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <h3 className="db-section-title">Rincian per tipe</h3>
          {mediaDistribution.length === 0 ? (
            <p className="db-muted py-12 text-center">Belum ada data media.</p>
          ) : (
            <div className="space-y-3.5">
              {mediaDistribution.map((item) => {
                const pct = totalPieValue
                  ? Math.round((item.value / totalPieValue) * 100)
                  : 0;
                return (
                  <div key={item.name} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className="inline-flex items-center gap-2 font-medium"
                        style={{ color: 'var(--db-ink)' }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.name}
                      </span>
                      <span className="db-muted tabular-nums">
                        {(item.minutes / 60).toFixed(1).replace('.', ',')} jam ·{' '}
                        {item.sessions} sesi ·{' '}
                        <span
                          className="font-semibold"
                          style={{ color: 'var(--db-ink)' }}
                        >
                          {pct}%
                        </span>
                      </span>
                    </div>
                    <div className="db-progress-track" style={{ height: '4px' }}>
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Peta jalan milestone — horizontal dot line (replaces 7 boxed cards) */}
      <section className="db-section space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <h3 className="db-section-title">Peta jalan milestone</h3>
            <p className="db-muted mt-0.5">
              {kpis.estDaysToNext
                ? `Dengan pace 30 hari terakhir, ${kpis.milestone.nextMilestone} jam tercapai dalam ~${kpis.estDaysToNext} hari.`
                : 'Terus tambah sesi immersion untuk membuka proyeksi berikutnya.'}
            </p>
          </div>
          <span
            className="text-sm font-semibold tabular-nums shrink-0"
            style={{ color: 'var(--db-ink)' }}
          >
            {kpis.allHours.toFixed(1).replace('.', ',')}{' '}
            <span className="font-normal" style={{ color: 'var(--db-ink-muted)' }}>
              / {kpis.milestone.nextMilestone} jam ({Math.round(kpis.milestone.progress)}%)
            </span>
          </span>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[440px] relative pt-2 pb-1">
            <div
              className="absolute left-3 right-3 top-[13px] h-[2px] rounded-full"
              style={{ backgroundColor: 'var(--db-border)' }}
            />
            <div
              className="absolute left-3 top-[13px] h-[2px] rounded-full transition-all"
              style={{
                width: `calc((100% - 24px) * ${milestoneTrackPct / 100})`,
                backgroundColor: 'var(--db-accent)',
              }}
            />
            <div className="relative flex items-start justify-between">
              {kpis.milestone.milestones.map((m) => {
                const reached = kpis.allHours >= m;
                const isNext = m === kpis.milestone.nextMilestone;
                return (
                  <div
                    key={m}
                    className="flex flex-col items-center gap-2 min-w-[48px]"
                  >
                    <span
                      className="w-3 h-3 rounded-full relative z-10"
                      style={{
                        backgroundColor: reached
                          ? 'var(--db-accent)'
                          : 'var(--db-surface)',
                        border: reached
                          ? '2px solid var(--db-accent)'
                          : isNext
                            ? '2px solid var(--db-accent)'
                            : '2px solid var(--db-border)',
                        boxShadow: isNext
                          ? '0 0 0 3px color-mix(in oklab, var(--db-accent) 18%, transparent)'
                          : 'none',
                      }}
                    />
                    <span
                      className="text-xs tabular-nums"
                      style={{
                        color: reached || isNext ? 'var(--db-ink)' : 'var(--db-ink-muted)',
                        fontWeight: isNext || reached ? 600 : 400,
                      }}
                    >
                      {m}j
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Statistik per media — clean ledger table */}
      <section className="db-section space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="db-section-title">
              Statistik per media ({mediaBreakdown.length})
            </h3>
            <p className="db-muted mt-0.5">
              Rincian jam, karakter, kecepatan baca, kartu, dan EXP per judul.
            </p>
          </div>
          <select
            value={mediaCatFilter}
            onChange={(e) => setMediaCatFilter(e.target.value)}
            className="db-select sm:w-44"
          >
            <option value="all">Semua kategori</option>
            <option value="anime">Anime</option>
            <option value="manga">Manga</option>
            <option value="light_novel">Light Novel</option>
            <option value="visual_novel">Visual Novel</option>
            <option value="video">Video</option>
            <option value="study">Anki / Study</option>
          </select>
        </div>

        {mediaBreakdown.length === 0 ? (
          <div className="db-ledger-list py-10 text-center">
            <p className="db-muted">Belum ada data media pada filter ini.</p>
          </div>
        ) : (
          <div className="db-ledger-list">
            {mediaBreakdown.map((item) => {
              const catMeta = getCategoryMeta(item.category);
              const speedHour =
                item.chars > 0 && item.readMinutes > 0
                  ? Math.round((item.chars * 60) / item.readMinutes)
                  : 0;
              return (
                <div
                  key={`${item.title}-${item.category}`}
                  className="db-ledger-item"
                >
                  <div className="db-ledger-row flex-col sm:flex-row sm:items-center items-stretch">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <MediaCover
                        title={item.title}
                        category={item.category}
                        className="w-9 h-12 rounded-[6px] shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div
                          className="text-sm font-semibold truncate"
                          style={{ color: 'var(--db-ink)' }}
                        >
                          {item.title}
                        </div>
                        <div className="db-muted flex items-center gap-1.5 flex-wrap tabular-nums">
                          <span>{catMeta.shortLabel}</span>
                          {item.appId && (
                            <AppIcon
                              processName={item.appId}
                              title={item.title}
                              sizeClass="w-3.5 h-3.5"
                              roundedClass="rounded-xs"
                            />
                          )}
                          <span>·</span>
                          <span>{item.sessions} sesi</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap sm:justify-end tabular-nums text-xs shrink-0 pl-12 sm:pl-0">
                      <span
                        className="text-sm font-semibold"
                        style={{ color: 'var(--db-ink)' }}
                      >
                        {(item.minutes / 60).toFixed(1).replace('.', ',')} jam
                      </span>
                      {item.chars > 0 && (
                        <span className="db-muted">
                          · {formatCompactChars(item.chars)} kar
                          {speedHour > 0
                            ? ` (${speedHour.toLocaleString('id-ID')}/j)`
                            : ''}
                        </span>
                      )}
                      {item.cards > 0 && (
                        <span className="db-muted">· +{item.cards} kartu</span>
                      )}
                      <span className="db-muted">
                        · +{item.xp.toLocaleString('id-ID')} EXP
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Kalkulator target — open layout without card box */}
      <section className="db-section space-y-5">
        <div>
          <h3 className="db-section-title">Kalkulator target</h3>
          <p className="db-muted mt-0.5">
            Simulasikan jam target dan ritme harian untuk memperkirakan tanggal selesai.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <div className="text-xs font-medium" style={{ color: 'var(--db-ink)' }}>
              Target total:{' '}
              <span className="font-semibold tabular-nums">
                {calcTargetHours.toLocaleString('id-ID')} jam
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {[
                { h: 300, label: '300j (N4)' },
                { h: 600, label: '600j (N3)' },
                { h: 1200, label: '1.200j (N2)' },
                { h: 2200, label: '2.200j (N1)' },
                { h: 3000, label: '3.000j (Native)' },
              ].map((preset) => (
                <button
                  key={preset.h}
                  type="button"
                  data-active={calcTargetHours === preset.h ? 'true' : 'false'}
                  onClick={() => setCalcTargetHours(preset.h)}
                  className="db-filter-btn"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {(() => {
              const dailyMins = calcDailyMinDraft ?? kpis.avgMinutes30d;
              const remainingHours = Math.max(0, calcTargetHours - kpis.allHours);
              const hoursPerDay = Math.max(1, dailyMins) / 60;
              const estDays = Math.ceil(remainingHours / hoursPerDay);
              const targetDate = new Date();
              targetDate.setDate(targetDate.getDate() + estDays);
              const dateLabel =
                remainingHours <= 0
                  ? 'Target sudah tercapai'
                  : targetDate.toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    });

              return (
                <>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span style={{ color: 'var(--db-ink)' }}>
                      Komitmen harian:{' '}
                      <strong className="font-semibold">{dailyMins} mnt/hari</strong>
                    </span>
                    <span className="db-muted">
                      {hoursPerDay.toFixed(1).replace('.', ',')} jam/hari
                    </span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={360}
                    step={15}
                    value={dailyMins}
                    onChange={(e) => setCalcDailyMinDraft(Number(e.target.value))}
                    className="db-range w-full"
                  />
                  <div className="db-muted tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
                    <span>
                      Sisa{' '}
                      <strong style={{ color: 'var(--db-ink)' }}>
                        {remainingHours.toFixed(1).replace('.', ',')} jam
                      </strong>{' '}
                      ({estDays.toLocaleString('id-ID')} hari lagi)
                    </span>
                    <span>·</span>
                    <span>
                      Estimasi{' '}
                      <strong style={{ color: 'var(--db-ink)' }}>
                        {dateLabel}
                      </strong>
                    </span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      </section>
    </div>
  );
};
