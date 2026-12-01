import React, { useMemo, useState } from 'react';
import { BookOpen, Clock, Flame, Gauge, Type } from 'lucide-react';
import { ActivityHeatmap } from './ActivityHeatmap';
import type { ImmersionLog } from '../types';

interface LibraryReadingStatsProps {
  logs: ImmersionLog[];
  dailyGoal: number;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function formatDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((part) => Number(part));
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  return `${d} ${MONTH_NAMES_ID[m - 1]?.slice(0, 3)} ${y} · ${DAY_NAMES_ID[date.getDay()]}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map((part) => Number(part));
  if (!y || !m) return monthKey;
  return `${MONTH_NAMES_ID[m - 1] ?? m} ${y}`;
}

const READING_CATEGORIES = new Set<string>([
  'light_novel',
  'book',
  'manga',
  'visual_novel',
  'reading',
]);

function formatDuration(totalMinutes: number): string {
  if (totalMinutes < 60) return `${Math.round(totalMinutes)} mnt`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = Math.round(totalMinutes % 60);
  return minutes ? `${hours} jam ${minutes} mnt` : `${hours} jam`;
}

export const LibraryReadingStats: React.FC<LibraryReadingStatsProps> = ({
  logs,
  dailyGoal,
}) => {
  const readingLogs = useMemo(
    () => logs.filter((log) => READING_CATEGORIES.has(log.category)),
    [logs]
  );

  const summary = useMemo(() => {
    const days = new Set<string>();
    const byBook = new Map<
      string,
      { title: string; minutes: number; chars: number; days: Set<string>; last: string }
    >();
    let totalMinutes = 0;
    let totalChars = 0;

    readingLogs.forEach((log) => {
      totalMinutes += log.duration_minutes || 0;
      totalChars += log.characters_read ?? 0;
      days.add(log.logged_date);

      const current = byBook.get(log.title) ?? {
        title: log.title,
        minutes: 0,
        chars: 0,
        days: new Set<string>(),
        last: '',
      };
      current.minutes += log.duration_minutes || 0;
      current.chars += log.characters_read ?? 0;
      current.days.add(log.logged_date);
      if (log.logged_date > current.last) current.last = log.logged_date;
      byBook.set(log.title, current);
    });

    const activeDays = days.size;
    const minutesPerDay = activeDays ? totalMinutes / activeDays : 0;
    const speed = totalMinutes > 0 ? totalChars / totalMinutes : 0;

    return {
      totalMinutes,
      totalChars,
      activeDays,
      minutesPerDay,
      speed,
      books: [...byBook.values()].sort((a, b) => b.minutes - a.minutes),
    };
  }, [readingLogs]);

  const [historyMode, setHistoryMode] = useState<
    'daily' | 'monthly' | 'yearly'
  >('monthly');

  const history = useMemo(() => {
    const daily = new Map<
      string,
      { key: string; minutes: number; chars: number; sessions: number }
    >();
    const monthly = new Map<
      string,
      {
        key: string;
        minutes: number;
        chars: number;
        sessions: number;
        days: Set<string>;
      }
    >();
    const yearly = new Map<
      string,
      {
        key: string;
        minutes: number;
        chars: number;
        sessions: number;
        days: Set<string>;
        months: Set<string>;
      }
    >();

    readingLogs.forEach((log) => {
      const minutes = log.duration_minutes || 0;
      const chars = log.characters_read ?? 0;

      const day =
        daily.get(log.logged_date) ??
        { key: log.logged_date, minutes: 0, chars: 0, sessions: 0 };
      day.minutes += minutes;
      day.chars += chars;
      day.sessions += 1;
      daily.set(log.logged_date, day);

      const monthKey = log.logged_date.slice(0, 7);
      const month =
        monthly.get(monthKey) ??
        { key: monthKey, minutes: 0, chars: 0, sessions: 0, days: new Set<string>() };
      month.minutes += minutes;
      month.chars += chars;
      month.sessions += 1;
      month.days.add(log.logged_date);
      monthly.set(monthKey, month);

      const yearKey = log.logged_date.slice(0, 4);
      const year =
        yearly.get(yearKey) ??
        {
          key: yearKey,
          minutes: 0,
          chars: 0,
          sessions: 0,
          days: new Set<string>(),
          months: new Set<string>(),
        };
      year.minutes += minutes;
      year.chars += chars;
      year.sessions += 1;
      year.days.add(log.logged_date);
      year.months.add(monthKey);
      yearly.set(yearKey, year);
    });

    return {
      daily: [...daily.values()].sort((a, b) => b.key.localeCompare(a.key)),
      monthly: [...monthly.values()].sort((a, b) => b.key.localeCompare(a.key)),
      yearly: [...yearly.values()].sort((a, b) => b.key.localeCompare(a.key)),
    };
  }, [readingLogs]);

  if (!readingLogs.length) {
    return (
      <div className="card-pro p-8 sm:p-10 text-center space-y-3 border-2 border-dashed border-slate-200">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
          <BookOpen className="w-7 h-7 text-rose-600" />
        </div>
        <h3 className="text-base font-extrabold text-slate-900">
          Belum ada statistik baca
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Catat sesi membaca dari Library, atau impor progress Yatsu lewat tombol
          “Impor Yatsu” di atas untuk melihat total waktu, karakter, dan
          kecepatan baca di sini.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card-pro p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Total Waktu Baca
            <Clock className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="text-xl font-extrabold font-mono text-slate-900">
            {formatDuration(summary.totalMinutes)}
          </div>
          <div className="text-[11px] text-slate-500">
            {summary.books.length} judul • {readingLogs.length} sesi
          </div>
        </div>

        <div className="card-pro p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Total Karakter
            <Type className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="text-xl font-extrabold font-mono text-slate-900">
            {summary.totalChars.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-500">
            dari data sesi &amp; impor Yatsu
          </div>
        </div>

        <div className="card-pro p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Hari Aktif
            <Flame className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="text-xl font-extrabold font-mono text-slate-900">
            {summary.activeDays} hari
          </div>
          <div className="text-[11px] text-slate-500">
            rata-rata {formatDuration(summary.minutesPerDay)}/hari
          </div>
        </div>

        <div className="card-pro p-4 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Kecepatan Baca
            <Gauge className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="text-xl font-extrabold font-mono text-slate-900">
            {Math.round(summary.speed).toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-500">karakter / menit</div>
        </div>
      </div>

      <div className="card-pro p-4">
        <div className="text-xs font-extrabold text-slate-900 mb-2">
          Aktivitas Baca
        </div>
        <ActivityHeatmap logs={readingLogs} dailyGoal={dailyGoal} />
      </div>

      <div className="card-pro p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div className="text-xs font-extrabold text-slate-900">
              Riwayat Baca
            </div>
            <div className="text-[11px] text-slate-500">
              {history.daily.length} hari • {history.monthly.length} bulan •{' '}
              {history.yearly.length} tahun tercatat
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHistoryMode('yearly')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                historyMode === 'yearly'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300'
              }`}
            >
              Tahunan
            </button>
            <button
              type="button"
              onClick={() => setHistoryMode('monthly')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                historyMode === 'monthly'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => setHistoryMode('daily')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                historyMode === 'daily'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300'
              }`}
            >
              Harian
            </button>
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1">
          {historyMode === 'yearly'
            ? history.yearly.map((year) => (
                <div
                  key={year.key}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Tahun {year.key}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {year.months.size} bulan • {year.days.size} hari •{' '}
                      {year.sessions} sesi •{' '}
                      {year.chars.toLocaleString('id-ID')} karakter
                    </div>
                  </div>
                  <div className="text-xs font-extrabold font-mono text-rose-600 shrink-0">
                    {formatDuration(year.minutes)}
                  </div>
                </div>
              ))
            : historyMode === 'monthly'
            ? history.monthly.map((month) => (
                <div
                  key={month.key}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      {formatMonthLabel(month.key)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {month.days.size} hari • {month.sessions} sesi •{' '}
                      {month.chars.toLocaleString('id-ID')} karakter
                    </div>
                  </div>
                  <div className="text-xs font-extrabold font-mono text-rose-600 shrink-0">
                    {formatDuration(month.minutes)}
                  </div>
                </div>
              ))
            : history.daily.map((day) => (
                <div
                  key={day.key}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      {formatDayLabel(day.key)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {day.sessions} sesi •{' '}
                      {day.chars.toLocaleString('id-ID')} karakter
                    </div>
                  </div>
                  <div className="text-xs font-extrabold font-mono text-rose-600 shrink-0">
                    {formatDuration(day.minutes)}
                  </div>
                </div>
              ))}
        </div>
      </div>

      <div className="card-pro p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-slate-900">
            Statistik per Buku
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            {summary.books.length} judul
          </span>
        </div>

        <div className="max-h-96 overflow-y-auto space-y-2 pr-1">
          {summary.books.map((book) => {
            const bookSpeed = book.minutes > 0 ? book.chars / book.minutes : 0;
            return (
              <div
                key={book.title}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {book.title}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {formatDuration(book.minutes)} •{' '}
                    {book.chars.toLocaleString('id-ID')} karakter • {book.days.size}{' '}
                    hari
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] font-extrabold text-rose-600 font-mono">
                    {Math.round(bookSpeed).toLocaleString('id-ID')} c/m
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {book.last || '—'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
