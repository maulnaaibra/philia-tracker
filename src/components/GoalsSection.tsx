import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import type { CustomGoal, ImmersionLog, SkillTrack } from '../types';
import { getGoalProgress, getLocalDateString } from '../utils/stats';

interface GoalsSectionProps {
  logs: ImmersionLog[];
  dailyGoal: number;
  goals: CustomGoal[];
  onAddGoal: (goal: Omit<CustomGoal, 'id'>) => void;
  onDeleteGoal: (id: string) => void;
}

function trackLabel(track: 'all' | SkillTrack): string {
  if (track === 'listening') return 'Listening';
  if (track === 'reading') return 'Reading';
  if (track === 'study') return 'Anki / Study';
  return 'Semua media';
}

export const GoalsSection: React.FC<GoalsSectionProps> = ({
  logs,
  dailyGoal,
  goals,
  onAddGoal,
  onDeleteGoal,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [targetHours, setTargetHours] = useState(30);
  const [track, setTrack] = useState<'all' | SkillTrack>('all');
  const [deadline, setDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return getLocalDateString(d);
  });

  const todayStr = getLocalDateString();
  const todayMinutes = logs
    .filter((l) => l.logged_date === todayStr)
    .reduce((sum, l) => sum + l.duration_minutes, 0);
  const dailyPct = Math.min(
    100,
    Math.round((todayMinutes / Math.max(1, dailyGoal)) * 100)
  );
  const dailyRemaining = Math.max(0, dailyGoal - todayMinutes);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddGoal({
      title: title.trim(),
      targetHours: Math.max(1, Number(targetHours)),
      track,
      startDate: todayStr,
      deadline,
    });
    setTitle('');
    setTargetHours(30);
    setTrack('all');
    setShowForm(false);
  };

  return (
    <div className="db-page">
      {/* Target harian — sits directly on canvas, zero bordered card */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1.5">
            <h2 className="db-page-title">Target</h2>
            <div className="db-label">Target harian</div>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="db-metric-lg">
                {todayMinutes}{' '}
                <span
                  className="text-lg font-medium"
                  style={{ color: 'var(--db-ink-muted)' }}
                >
                  / {dailyGoal} menit
                </span>
              </span>
              <span className="db-muted tabular-nums">{dailyPct}%</span>
            </div>
          </div>

          <Link to="/dashboard?tab=profile" className="db-btn-text self-start sm:self-end">
            Ubah target harian →
          </Link>
        </div>

        <div className="db-progress-track">
          <div
            className="db-progress-fill"
            data-tone={dailyRemaining === 0 ? 'ok' : undefined}
            style={{ width: `${dailyPct}%` }}
          />
        </div>

        <p className="db-muted">
          {dailyRemaining === 0
            ? 'Target harian tercapai. Pertahankan ritme belajarmu.'
            : `Butuh ${dailyRemaining} menit lagi hari ini untuk mencapai target.`}
        </p>
      </section>

      {/* Target jangka panjang — clean ledger list */}
      <section className="db-section space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="db-section-title">Target jangka panjang</h3>
            <p className="db-muted mt-0.5">
              Pantau kecepatan belajarmu agar target selesai tepat waktu.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="db-btn-outline self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah target</span>
          </button>
        </div>

        {showForm && (
          <form onSubmit={handleCreate} className="db-panel space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="db-label block">Nama target</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: 50 Jam Reading VN"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="db-input w-full"
                />
              </div>
              <div className="space-y-1">
                <label className="db-label block">Target jam</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={5000}
                  value={targetHours}
                  onChange={(e) => setTargetHours(Number(e.target.value))}
                  className="db-input w-full"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="db-label block">Kategori progres</label>
                <select
                  value={track}
                  onChange={(e) => setTrack(e.target.value as 'all' | SkillTrack)}
                  className="db-select w-full"
                >
                  <option value="all">Semua aktivitas</option>
                  <option value="listening">Listening (Anime/Video/Audio)</option>
                  <option value="reading">Reading (Manga/VN/LN/Buku)</option>
                  <option value="study">Anki / Study</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="db-label block">Deadline</label>
                <input
                  type="date"
                  required
                  min={todayStr}
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="db-input w-full"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="db-btn-text"
              >
                Batal
              </button>
              <button type="submit" className="db-btn-outline">
                Simpan target
              </button>
            </div>
          </form>
        )}

        {goals.length === 0 ? (
          <div className="db-ledger-list py-10 text-center">
            <p className="db-muted">
              Belum ada target kustom. Klik{' '}
              <strong style={{ color: 'var(--db-ink)' }}>Tambah target</strong>{' '}
              untuk membuat target jam belajarmu.
            </p>
          </div>
        ) : (
          <div className="db-ledger-list">
            {goals.map((goal) => {
              const p = getGoalProgress(goal, logs);
              const tone =
                p.status === 'completed' || p.status === 'ahead'
                  ? 'ok'
                  : p.status === 'behind'
                    ? 'warn'
                    : 'accent';

              const statusText =
                p.status === 'completed'
                  ? 'Tercapai'
                  : p.status === 'ahead'
                    ? 'Lebih cepat'
                    : p.status === 'behind'
                      ? 'Tertinggal pace'
                      : 'On track';

              return (
                <div key={goal.id} className="db-ledger-item py-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <h4
                          className="text-sm font-semibold"
                          style={{ color: 'var(--db-ink)' }}
                        >
                          {goal.title}
                        </h4>
                        <span className="db-muted">
                          · {trackLabel(goal.track)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className="text-sm font-semibold tabular-nums"
                        style={{ color: 'var(--db-ink)' }}
                      >
                        {p.loggedHours.toFixed(1)}{' '}
                        <span
                          className="font-normal"
                          style={{ color: 'var(--db-ink-muted)' }}
                        >
                          / {goal.targetHours} jam · {p.progressPct}%
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteGoal(goal.id)}
                        title="Hapus target"
                        aria-label={`Hapus target ${goal.title}`}
                        className="db-icon-btn w-7 h-7"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="db-progress-track" style={{ height: '4px' }}>
                    <div
                      className="db-progress-fill"
                      data-tone={tone === 'accent' ? undefined : tone}
                      style={{ width: `${p.progressPct}%` }}
                    />
                  </div>

                  <div className="flex items-center gap-2 flex-wrap db-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="db-status-dot"
                        data-tone={tone === 'ok' ? undefined : tone}
                      />
                      <span style={{ color: 'var(--db-ink)' }}>{statusText}</span>
                    </span>
                    <span>·</span>
                    {p.status === 'completed' ? (
                      <span>Selesai sebelum {goal.deadline}</span>
                    ) : (
                      <span>
                        {p.daysLeft} hari lagi · {p.requiredDailyMinutes} mnt/hari
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
