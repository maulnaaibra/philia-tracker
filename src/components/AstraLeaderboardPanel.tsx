import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ExternalLink,
  Flame,
  Link2,
  RefreshCw,
  Sparkles,
  Timer,
  Trophy,
} from 'lucide-react';
import { UserAvatar } from './UserAvatar';
import type { CommunityLearner } from '../lib/publicShowcase';
import { fetchAvatarFrames } from '../lib/avatarFramesData';
import {
  ASTRA_JLPT_LEVELS,
  ASTRA_LEADERBOARD_URL,
  type AstraExamEntry,
  type AstraJlptLevel,
  type AstraKnownCardsEntry,
  type AstraLeaderboardCategory,
  type AstraWeeklyEntry,
} from '../lib/astraLeaderboard';

export interface AstraLeaderboardData {
  examsByLevel: Record<AstraJlptLevel, AstraExamEntry[]>;
  weekly: AstraWeeklyEntry[];
  knownCards: AstraKnownCardsEntry[];
}

interface AstraLeaderboardPanelProps {
  view: 'astra' | 'combined';
  data: AstraLeaderboardData;
  users: CommunityLearner[];
  lastSyncedAt?: string;
  onOpenConnect: () => void;
}

const rankClasses = (idx: number) =>
  idx === 0
    ? 'bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950'
    : idx === 1
      ? 'bg-gradient-to-br from-slate-300 to-slate-500 text-slate-950'
      : idx === 2
        ? 'bg-gradient-to-br from-orange-400 to-rose-600 text-white'
        : 'bg-slate-100 text-slate-600';

const linkedPill = (username?: string | null) =>
  username ? (
    <Link
      to={`/u/${encodeURIComponent(username)}`}
      className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-white border border-rose-200 text-[10px] font-mono font-bold text-rose-700 hover:bg-rose-600 hover:text-white transition"
      title="Buka profil Philia Tracker"
    >
      @{username}
    </Link>
  ) : null;

const discordPill = (handle?: string | null) =>
  handle ? (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-[#5865F2]/10 border border-[#5865F2]/30 text-[10px] font-mono font-bold text-[#4752C4]"
      title="Akun Discord terhubung"
    >
      <Link2 className="w-2.5 h-2.5" />
      {handle}
    </span>
  ) : null;

const jlptPill = (level?: string | null) =>
  level ? (
    <span className="px-1.5 py-0.2 rounded bg-rose-50 border border-rose-200 text-[10px] font-mono font-bold text-rose-700">
      {level}
    </span>
  ) : null;

export const AstraLeaderboardPanel: React.FC<AstraLeaderboardPanelProps> = ({
  view,
  data,
  users,
  lastSyncedAt,
  onOpenConnect,
}) => {
  const [category, setCategory] = useState<AstraLeaderboardCategory>('jlpt_exam');
  const [level, setLevel] = useState<AstraJlptLevel>('N4');
  const [frames, setFrames] = useState<Record<string, string | null>>({});

  useEffect(() => {
    void fetchAvatarFrames(users.map((item) => item.id)).then(setFrames);
  }, [users]);

  const examRows = data.examsByLevel[level] ?? [];
  const linkedCount = useMemo(
    () =>
      users.filter((u) => u.discordHandle || u.astraDisplayName || u.astraExam)
        .length,
    [users]
  );

  const combinedRows = useMemo(
    () =>
      [...users].sort(
        (a, b) =>
          b.totalHours - a.totalHours ||
          (b.streak ?? 0) - (a.streak ?? 0) ||
          (b.totalCards ?? 0) - (a.totalCards ?? 0)
      ),
    [users]
  );

  const categoryTabs: Array<{
    id: AstraLeaderboardCategory;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'jlpt_exam', label: 'JLPT exam', icon: Trophy },
    { id: 'this_week', label: 'This week', icon: CalendarDays },
    { id: 'known_cards', label: 'Known cards', icon: BookOpen },
  ];

  return (
    <div className="space-y-4">
      {/* astraJLPT brand header */}
      <div className="card-pro p-5 sm:p-6 space-y-4 border-[#5865F2]/25">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#5865F2] to-[#3f48c4] text-white flex items-center justify-center shadow-md shadow-[#5865F2]/25 shrink-0">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                  astraJLPT
                  <span className="text-slate-400 font-bold"> • Philia Space</span>
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-[#5865F2]/10 border border-[#5865F2]/25 text-[10px] font-mono font-bold text-[#4752C4]">
                  {linkedCount} akun terhubung
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                The Philia Space community ranking — Terhubung dengan
                Philia Tracker.
                {lastSyncedAt ? ` Sinkron terakhir ${lastSyncedAt}.` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenConnect}
              className="px-3 py-1.5 rounded-xl bg-[#5865F2] hover:bg-[#4a55d8] text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              Hubungkan Discord / astraJLPT
            </button>
            <a
              href={ASTRA_LEADERBOARD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 transition"
            >
              Buka Leaderboard Asli
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {view === 'astra' ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
              {categoryTabs.map((tab) => {
                const Icon = tab.icon;
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategory(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {category === 'jlpt_exam' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {ASTRA_JLPT_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevel(lvl)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer ${
                      level === lvl
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">
              Gabungan {combinedRows.length} pelajar: jam immersion Philia Tracker
              + skor ujian & kartu dikenal dari astraJLPT.
            </p>
            <button
              type="button"
              onClick={onOpenConnect}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-700 hover:text-rose-700 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              Sinkronkan Skor Saya
            </button>
          </div>
        )}
      </div>

      {view === 'combined' ? (
        <div className="card-pro p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm text-slate-900">
              Gabungan Immersion + astraJLPT ({combinedRows.length})
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              Urut Total Jam
            </span>
          </div>
          {combinedRows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
              Belum ada pelajar terdaftar.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {combinedRows.map((member, idx) => {
                const exam = member.astraExam;
                return (
                  <div
                    key={`combined-${member.id}`}
                    className={`py-3 px-3 rounded-xl flex items-center justify-between gap-3 ${
                      member.isSelf
                        ? 'bg-rose-50/80 border border-rose-200 my-1'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono font-extrabold shrink-0 ${rankClasses(idx)}`}
                      >
                        #{idx + 1}
                      </span>
                      <UserAvatar
                        name={member.name}
                        avatarUrl={member.avatarUrl}
                        frame={frames[member.id] ?? null}
                        profileHandle={member.name}
                        sizeClass="w-11 h-11"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5 flex-wrap">
                          <span className="truncate">{member.name}</span>
                          {member.isSelf && (
                            <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                              Anda
                            </span>
                          )}
                          {linkedPill(member.username)}
                          {discordPill(member.discordHandle)}
                          {jlptPill(exam?.level || member.stageCode || member.jlptTarget)}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {member.totalHours.toLocaleString('id-ID')} jam •{' '}
                          {member.totalSessions ?? 0} sesi • +
                          {(member.totalCards ?? 0).toLocaleString('id-ID')} kartu
                          {exam
                            ? ` • Ujian ${exam.level}: ${exam.correct}/${exam.total} (${exam.percentage}%)`
                            : ' • Belum hubungkan skor astraJLPT'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-mono font-bold text-rose-600 inline-flex items-center gap-1">
                          <Flame className="w-3 h-3" />
                          {member.streak} hari
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {exam ? `${exam.percentage}% ujian` : '— ujian'}
                        </div>
                      </div>
                      <Link
                        to={
                          member.isSelf
                            ? '/dashboard?tab=profile'
                            : `/u/${encodeURIComponent(member.username || member.id)}`
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-600 hover:text-white border border-slate-200 text-xs font-bold text-rose-600 transition inline-flex items-center gap-1"
                      >
                        Profil
                        <ArrowUpRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : category === 'jlpt_exam' ? (
        <div className="card-pro p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm text-slate-900">
              JLPT exam — {level} ({examRows.length})
            </h3>
            <span className="text-[11px] font-mono text-slate-500 inline-flex items-center gap-1">
              <Timer className="w-3 h-3" />
              Urut Skor &amp; Waktu
            </span>
          </div>

          {examRows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70 space-y-2">
              <p>Belum ada data ujian {level} yang tersinkron.</p>
              <button
                type="button"
                onClick={onOpenConnect}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Tempel hasil ujian astraJLPT
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {examRows.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`py-3 px-3 rounded-xl flex items-center justify-between gap-3 ${
                    entry.isCurrentUser
                      ? 'bg-rose-50/80 border border-rose-200 my-1'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono font-extrabold shrink-0 ${rankClasses(idx)}`}
                    >
                      #{idx + 1}
                    </span>
                    <UserAvatar
                      name={entry.name}
                      avatarUrl={entry.avatarUrl}
                      profileHandle={entry.name}
                      sizeClass="w-11 h-11"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">{entry.name}</span>
                        {discordPill(entry.discordHandle)}
                        {linkedPill(entry.linkedUsername)}
                        {entry.isCurrentUser && (
                          <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                            Anda
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">
                        {entry.correctCount}/{entry.totalQuestions} right ·{' '}
                        {entry.durationText} · {entry.examDate}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {entry.source === 'linked_account'
                          ? 'Dihubungkan dari profil Philia Tracker'
                          : 'astraJLPT • Philia Space'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="text-base font-mono font-extrabold text-slate-900">
                        {entry.percentage}%
                      </div>
                      <div className="text-[10px] font-mono text-rose-600">
                        {entry.correctCount}/{entry.totalQuestions}
                      </div>
                    </div>
                    {entry.linkedUsername && (
                      <Link
                        to={`/u/${encodeURIComponent(entry.linkedUsername)}`}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-600 hover:text-white border border-slate-200 text-xs font-bold text-rose-600 transition inline-flex items-center gap-1"
                      >
                        Profil
                        <ArrowUpRight className="w-3 h-3" />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : category === 'this_week' ? (
        <div className="card-pro p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm text-slate-900">
              This week ({data.weekly.length})
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              7 Hari Terakhir
            </span>
          </div>
          {data.weekly.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
              Belum ada aktivitas minggu ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.weekly.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`py-3 px-3 rounded-xl flex items-center justify-between gap-3 ${
                    entry.isCurrentUser
                      ? 'bg-rose-50/80 border border-rose-200 my-1'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono font-extrabold shrink-0 ${rankClasses(idx)}`}
                    >
                      #{idx + 1}
                    </span>
                    <UserAvatar
                      name={entry.name}
                      avatarUrl={entry.avatarUrl}
                      profileHandle={entry.name}
                      sizeClass="w-11 h-11"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">{entry.name}</span>
                        {discordPill(entry.discordHandle)}
                        {linkedPill(entry.linkedUsername)}
                        {jlptPill(entry.jlptLevel)}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {entry.sessionsThisWeek} sesi minggu ini
                        {entry.examAttemptsThisWeek > 0
                          ? ` · ${entry.examAttemptsThisWeek} attempt ujian`
                          : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-mono font-extrabold text-slate-900">
                      {entry.minutesThisWeek.toLocaleString('id-ID')} mnt
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      {(entry.minutesThisWeek / 60).toFixed(1)} jam
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="card-pro p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-extrabold text-sm text-slate-900">
              Known cards ({data.knownCards.length})
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              Total Kartu Dikenal
            </span>
          </div>
          {data.knownCards.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
              Belum ada data kartu dikenal.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.knownCards.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`py-3 px-3 rounded-xl flex items-center justify-between gap-3 ${
                    entry.isCurrentUser
                      ? 'bg-rose-50/80 border border-rose-200 my-1'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono font-extrabold shrink-0 ${rankClasses(idx)}`}
                    >
                      #{idx + 1}
                    </span>
                    <UserAvatar
                      name={entry.name}
                      avatarUrl={entry.avatarUrl}
                      profileHandle={entry.name}
                      sizeClass="w-11 h-11"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">{entry.name}</span>
                        {discordPill(entry.discordHandle)}
                        {linkedPill(entry.linkedUsername)}
                        {jlptPill(entry.jlptLevel)}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {entry.source === 'linked_account'
                          ? 'Kartu Anki dari Philia Tracker'
                          : 'astraJLPT • Philia Space'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-base font-mono font-extrabold text-slate-900">
                      {entry.knownCards.toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      kartu
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="card-pro p-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-slate-500 inline-flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5 text-rose-500" />
          Data astraJLPT disinkronkan dari halaman leaderboard resmi. Hubungkan
          Discord agar skormu muncul otomatis di sini.
        </p>
        <button
          type="button"
          onClick={onOpenConnect}
          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-600 hover:text-white border border-slate-200 text-[11px] font-bold text-slate-700 transition cursor-pointer"
        >
          Kelola Koneksi Discord
        </button>
      </div>
    </div>
  );
};
