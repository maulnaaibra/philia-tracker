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
import { Calculator } from 'lucide-react';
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

  return (
    <div className="space-y-6">
      <div className="card-pro p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 7, label: '7 Hari' },
              { id: 30, label: '30 Hari' },
              { id: 90, label: '90 Hari' },
              { id: 'all', label: 'Semua Waktu' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                range === item.id
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: 'Semua Tipe' },
              { id: 'listening', label: 'Listening' },
              { id: 'reading', label: 'Reading' },
              { id: 'study', label: 'Study' },
            ] as const
          ).map((tr) => (
            <button
              key={tr.id}
              type="button"
              onClick={() => setTrackFilter(tr.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                trackFilter === tr.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {tr.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card-pro p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-4">
            Totals (Periode Dipilih)
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-500">Total Jam</div>
              <div className="text-xl font-extrabold font-mono text-rose-600 mt-1 tabular-nums">
                {kpis.totalHours.toFixed(1)}j
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Total EXP</div>
              <div className="text-xl font-bold font-mono text-amber-600 mt-1 tabular-nums">
                {kpis.totalXp.toLocaleString('id-ID')}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Rata-rata / Hari</div>
              <div className="text-xl font-bold font-mono text-emerald-600 mt-1 tabular-nums">
                {kpis.dailyAvgMinutes}m
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Karakter / Kata</div>
              <div className="text-base font-bold font-mono text-sky-700 mt-1 tabular-nums">
                {kpis.totalChars.toLocaleString('id-ID')}k
                {kpis.totalWords > 0 && (
                  <span className="text-xs font-normal text-slate-500 ml-1">
                    (~{kpis.totalWords.toLocaleString('id-ID')}w)
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Kecepatan Baca</div>
              <div className="text-base font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {kpis.avgCharsPerHour > 0
                  ? `${kpis.avgCharsPerHour.toLocaleString('id-ID')} kar/j`
                  : '-'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Kartu &amp; Sesi</div>
              <div className="text-base font-bold font-mono text-slate-900 mt-1 tabular-nums">
                +{kpis.totalCards.toLocaleString()} • {kpis.logCount} sesi
              </div>
            </div>
          </div>
        </div>

        <div className="card-pro p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Distribusi Input & Konsistensi
            </p>
            <span className="text-xs font-mono font-bold text-slate-700">
              L/R: {kpis.balance.inputListeningPct}% /{' '}
              {kpis.balance.inputReadingPct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 overflow-hidden flex">
            {kpis.balance.listeningPct > 0 && (
              <div
                className="h-full bg-sky-400"
                style={{ width: `${kpis.balance.listeningPct}%` }}
              />
            )}
            {kpis.balance.readingPct > 0 && (
              <div
                className="h-full bg-indigo-400"
                style={{ width: `${kpis.balance.readingPct}%` }}
              />
            )}
            {kpis.balance.studyPct > 0 && (
              <div
                className="h-full bg-emerald-400"
                style={{ width: `${kpis.balance.studyPct}%` }}
              />
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-400" />
                Listening
              </div>
              <div className="text-xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {(kpis.balance.listeningMin / 60).toFixed(1)}j{' '}
                <span className="text-xs font-normal text-slate-500">
                  ({kpis.balance.listeningPct}%)
                </span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-400" />
                Reading
              </div>
              <div className="text-xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {(kpis.balance.readingMin / 60).toFixed(1)}j{' '}
                <span className="text-xs font-normal text-slate-500">
                  ({kpis.balance.readingPct}%)
                </span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Anki / Study
              </div>
              <div className="text-xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {(kpis.balance.studyMin / 60).toFixed(1)}j{' '}
                <span className="text-xs font-normal text-slate-500">
                  ({kpis.balance.studyPct}%)
                </span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Streak Terbaik</div>
              <div className="text-xl font-bold font-mono text-rose-600 mt-1 tabular-nums">
                {kpis.longestStreak}h
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="card-pro p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="font-semibold text-slate-900">Progress Timeline</h3>
            <p className="text-xs text-slate-500">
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
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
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
                  onClick={() => setChartMetric(m.id)}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    chartMetric === m.id
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
              {(
                [
                  { id: 'bar', label: 'Bar' },
                  { id: 'area', label: 'Area' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setChartType(t.id)}
                  className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
                    chartType === t.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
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
                <CartesianGrid stroke="rgba(148, 179, 214, 0.16)" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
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
                  contentStyle={{
                    backgroundColor: '#111c2d',
                    borderColor: 'rgba(148, 179, 214, 0.24)',
                    borderRadius: '12px',
                    color: '#f3f7fc',
                    boxShadow: '0 10px 24px rgba(4, 9, 17, 0.45)',
                  }}
                  itemStyle={{ color: '#e6edf6' }}
                  labelStyle={{ color: '#8ea0b5' }}
                />
                <Bar
                  dataKey={chartMetric}
                  fill={
                    chartMetric === 'hours'
                      ? '#38bdf8'
                      : chartMetric === 'chars'
                        ? '#10b981'
                        : chartMetric === 'speed'
                          ? '#f43f5e'
                          : '#818cf8'
                  }
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            ) : (
              <AreaChart data={timelineData}>
                <defs>
                  <linearGradient id="timelineFill" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={
                        chartMetric === 'hours'
                          ? '#38bdf8'
                          : chartMetric === 'chars'
                            ? '#10b981'
                            : chartMetric === 'speed'
                              ? '#f43f5e'
                              : '#818cf8'
                      }
                      stopOpacity={0.34}
                    />
                    <stop
                      offset="95%"
                      stopColor={
                        chartMetric === 'hours'
                          ? '#38bdf8'
                          : chartMetric === 'chars'
                            ? '#10b981'
                            : chartMetric === 'speed'
                              ? '#f43f5e'
                              : '#818cf8'
                      }
                      stopOpacity={0}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(148, 179, 214, 0.16)" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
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
                  contentStyle={{
                    backgroundColor: '#111c2d',
                    borderColor: 'rgba(148, 179, 214, 0.24)',
                    borderRadius: '12px',
                    color: '#f3f7fc',
                    boxShadow: '0 10px 24px rgba(4, 9, 17, 0.45)',
                  }}
                  itemStyle={{ color: '#e6edf6' }}
                  labelStyle={{ color: '#8ea0b5' }}
                />
                <Area
                  type="monotone"
                  dataKey={chartMetric}
                  stroke={
                    chartMetric === 'hours'
                      ? '#38bdf8'
                      : chartMetric === 'chars'
                        ? '#10b981'
                        : chartMetric === 'speed'
                          ? '#f43f5e'
                          : '#818cf8'
                  }
                  strokeWidth={2}
                  fill="url(#timelineFill)"
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card-pro p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="font-semibold text-slate-900">Distribusi Media</h3>
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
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
                  onClick={() => setPieMetric(m.id)}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    pieMetric === m.id
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {mediaDistribution.length === 0 ? (
            <div className="flex-1 min-h-56 flex items-center justify-center text-sm text-slate-400">
              Belum ada data pada filter ini.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={mediaDistribution}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={58}
                    outerRadius={88}
                    paddingAngle={3}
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
                    contentStyle={{
                      backgroundColor: '#111c2d',
                      borderColor: 'rgba(148, 179, 214, 0.24)',
                      borderRadius: '12px',
                      color: '#f3f7fc',
                      boxShadow: '0 10px 24px rgba(4, 9, 17, 0.45)',
                    }}
                    itemStyle={{ color: '#e6edf6' }}
                    labelStyle={{ color: '#8ea0b5' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card-pro p-5">
          <h3 className="font-semibold text-slate-900 mb-4">
            Rincian per Tipe Media
          </h3>
          {mediaDistribution.length === 0 ? (
            <p className="text-sm text-slate-400 py-12 text-center">
              Belum ada data media.
            </p>
          ) : (
            <div className="space-y-3">
              {mediaDistribution.map((item) => {
                const pct = totalPieValue
                  ? Math.round((item.value / totalPieValue) * 100)
                  : 0;
                return (
                  <div key={item.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-slate-800 font-medium">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.name}
                      </span>
                      <span className="text-slate-500 font-mono tabular-nums">
                        {(item.minutes / 60).toFixed(1)}j • {item.sessions} sesi •{' '}
                        <span className="text-slate-900 font-semibold">
                          {pct}%
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full animate-bar"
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
      </div>

      <div className="card-pro p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-semibold text-slate-900">
              Peta Jalan Milestone ({kpis.allHours.toFixed(1)}j /{' '}
              {kpis.milestone.nextMilestone}j)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {kpis.estDaysToNext
                ? `Dengan pace 30 hari terakhirmu, milestone ${kpis.milestone.nextMilestone} jam tercapai dalam ~${kpis.estDaysToNext} hari.`
                : 'Terus tambah sesi immersion untuk membuka proyeksi menuju milestone berikutnya.'}
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-rose-600">
            {Math.round(kpis.milestone.progress)}% menuju{' '}
            {kpis.milestone.nextMilestone}j
          </span>
        </div>

        <div className="h-2 rounded-full bg-slate-100 overflow-hidden mb-5">
          <div
            className="h-full bg-gradient-to-r from-rose-600 to-rose-400 rounded-full animate-bar"
            style={{ width: `${kpis.milestone.progress}%` }}
          />
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
          {kpis.milestone.milestones.map((m) => {
            const reached = kpis.allHours >= m;
            return (
              <div
                key={m}
                className={`p-2.5 rounded-xl border text-center transition ${
                  reached
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : m === kpis.milestone.nextMilestone
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'bg-slate-50 border-slate-200 text-slate-400'
                }`}
              >
                <div className="text-sm font-bold font-mono">{m}j</div>
                <div className="text-[10px] mt-0.5">
                  {reached
                    ? 'Tercapai'
                    : m === kpis.milestone.nextMilestone
                      ? 'Target'
                      : 'Terkunci'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Statistik Per Media (NihongoTracker MediaStats parity) */}
      <div className="card-pro p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-900">
              Statistik Per Media ({mediaBreakdown.length})
            </h3>
            <p className="text-xs text-slate-500">
              Rincian jam, karakter, kata, kecepatan baca, dan EXP per judul media.
            </p>
          </div>
          <select
            value={mediaCatFilter}
            onChange={(e) => setMediaCatFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700"
          >
            <option value="all">Semua Kategori</option>
            <option value="anime">Anime</option>
            <option value="manga">Manga</option>
            <option value="light_novel">Light Novel</option>
            <option value="visual_novel">Visual Novel</option>
            <option value="video">Video</option>
            <option value="study">Anki / Study</option>
          </select>
        </div>

        {mediaBreakdown.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            Belum ada data media pada filter ini.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {mediaBreakdown.map((item) => {
              const catMeta = getCategoryMeta(item.category);
              const speedHour =
                item.chars > 0 && item.readMinutes > 0
                  ? Math.round((item.chars * 60) / item.readMinutes)
                  : 0;
              return (
                <div
                  key={`${item.title}-${item.category}`}
                  className="py-2.5 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <MediaCover
                      title={item.title}
                      category={item.category}
                      className="w-10 h-14 rounded-lg"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                        {item.title}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[11px] text-slate-500">
                        <span className="px-2 py-0.2 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-semibold">
                          {catMeta.shortLabel}
                        </span>
                        {item.appId && (
                          <AppIcon
                            processName={item.appId}
                            title={item.title}
                            sizeClass="w-4 h-4"
                            roundedClass="rounded-xs"
                          />
                        )}
                        <span className="font-mono">{item.sessions} sesi</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 font-mono text-xs shrink-0">
                    <span className="font-extrabold text-rose-600">
                      {(item.minutes / 60).toFixed(1)}j
                    </span>
                    {item.chars > 0 && (
                      <span className="text-sky-700 font-semibold">
                        {item.chars.toLocaleString('id-ID')}k
                        {speedHour > 0 ? ` (${speedHour.toLocaleString('id-ID')}/j)` : ''}
                      </span>
                    )}
                    {item.cards > 0 && (
                      <span className="text-emerald-700 font-semibold">
                        +{item.cards} kartu
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                      +{item.xp} EXP
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Kalkulator & Prediksi Target Immersion (ImmersionCalculator parity) */}
      <div className="card-pro p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-rose-600" />
            <div>
              <h3 className="font-semibold text-slate-900">
                Kalkulator Target &amp; Estimasi Tanggal Selesai
              </h3>
              <p className="text-xs text-slate-500">
                Simulasikan jam target dan ritme harian untuk melihat perkiraan
                tanggal tercapainya target JLPT / kefasihan.
              </p>
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700">
              Target Total Jam: {calcTargetHours.toLocaleString('id-ID')} jam
            </div>
            <div className="flex flex-wrap gap-1.5">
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
                  onClick={() => setCalcTargetHours(preset.h)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    calcTargetHours === preset.h
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {(() => {
              const dailyMins = calcDailyMinDraft ?? kpis.avgMinutes30d;
              const remainingHours = Math.max(0, calcTargetHours - kpis.allHours);
              const hoursPerDay = Math.max(1, dailyMins) / 60;
              const estDays = Math.ceil(remainingHours / hoursPerDay);
              const targetDate = new Date();
              targetDate.setDate(targetDate.getDate() + estDays);
              const dateLabel =
                remainingHours <= 0
                  ? 'Target Sudah Tercapai!'
                  : targetDate.toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    });

              return (
                <>
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Komitmen Harian: {dailyMins} mnt/hari</span>
                    <span className="font-mono text-rose-600">
                      ({hoursPerDay.toFixed(1)} jam/hari)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={360}
                    step={15}
                    value={dailyMins}
                    onChange={(e) => setCalcDailyMinDraft(Number(e.target.value))}
                    className="w-full accent-rose-600"
                  />
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      Sisa{' '}
                      <strong className="font-mono text-slate-900">
                        {remainingHours.toFixed(1)} jam
                      </strong>{' '}
                      ({estDays.toLocaleString('id-ID')} hari lagi)
                    </span>
                    <span className="font-bold text-emerald-700">{dateLabel}</span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
};
