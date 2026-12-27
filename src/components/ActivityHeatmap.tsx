import React, { useMemo, useState } from 'react';
import type { ImmersionLog } from '../types';
import { ACTIVE_DAY_MIN_MINUTES, getLocalDateString } from '../utils/stats';

interface ActivityHeatmapProps {
  logs: ImmersionLog[];
  dailyGoal: number;
}

interface DayCell {
  dateStr: string;
  minutes: number;
  sessions: number;
  monthLabel: string | null;
}

function getIntensityStyle(mins: number, dailyGoal: number): React.CSSProperties {
  if (mins === 0) {
    return {
      backgroundColor: 'var(--db-surface-subtle)',
      border: '1px solid var(--db-border)',
    };
  }
  const ratio = mins / Math.max(1, dailyGoal);
  const pct = ratio < 0.35 ? 24 : ratio < 0.7 ? 48 : ratio < 1 ? 74 : 100;
  return {
    backgroundColor: `color-mix(in oklab, var(--db-accent) ${pct}%, var(--db-surface-subtle))`,
    border: '1px solid transparent',
  };
}

export const ActivityHeatmap: React.FC<ActivityHeatmapProps> = ({
  logs,
  dailyGoal,
}) => {
  const [selectedDay, setSelectedDay] = useState<DayCell | null>(null);

  const { weeks, weekMonthLabels, activeDays, totalHours } = useMemo(() => {
    const minutesMap = new Map<string, number>();
    const sessionsMap = new Map<string, number>();

    logs.forEach((l) => {
      minutesMap.set(
        l.logged_date,
        (minutesMap.get(l.logged_date) ?? 0) + l.duration_minutes
      );
      sessionsMap.set(l.logged_date, (sessionsMap.get(l.logged_date) ?? 0) + 1);
    });

    const cells: DayCell[] = [];
    const today = new Date();
    let prevMonth = -1;
    let activeCount = 0;
    let totalMins = 0;

    for (let i = 363; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dateStr = getLocalDateString(d);
      const minutes = minutesMap.get(dateStr) ?? 0;
      const sessions = sessionsMap.get(dateStr) ?? 0;

      if (minutes > 0) {
        totalMins += minutes;
        if (minutes >= ACTIVE_DAY_MIN_MINUTES) activeCount++;
      }

      const month = d.getMonth();
      const monthLabel =
        month !== prevMonth
          ? d.toLocaleDateString('id-ID', { month: 'short' })
          : null;
      prevMonth = month;

      cells.push({ dateStr, minutes, sessions, monthLabel });
    }

    const columns: DayCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      columns.push(cells.slice(i, i + 7));
    }

    const rawLabels = columns.map(
      (week) => week.find((c) => c.monthLabel)?.monthLabel ?? null
    );
    const labels: Array<string | null> = rawLabels.map(() => null);
    let lastShownIdx = -10;

    for (let idx = 0; idx < rawLabels.length; idx++) {
      const label = rawLabels[idx];
      if (!label) continue;
      const nextSoon =
        idx === 0 && rawLabels.slice(1, 3).some((l) => l !== null);
      if (nextSoon || idx - lastShownIdx < 3) {
        continue;
      }
      labels[idx] = label;
      lastShownIdx = idx;
    }

    return {
      weeks: columns,
      weekMonthLabels: labels,
      activeDays: activeCount,
      totalHours: totalMins / 60,
    };
  }, [logs]);

  return (
    <section className="db-section space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h3 className="db-section-title">Aktivitas tahunan</h3>
          <p className="db-muted mt-0.5 tabular-nums">
            {activeDays} hari aktif · {totalHours.toFixed(1).replace('.', ',')} jam dalam 364 hari terakhir
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {selectedDay && (
            <span className="db-muted tabular-nums">
              <strong style={{ color: 'var(--db-ink)' }}>
                {selectedDay.dateStr}
              </strong>
              : {selectedDay.minutes} mnt · {selectedDay.sessions} sesi
            </span>
          )}
          <div className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--db-ink-faint)' }}>
            <span>Kurang</span>
            {[0, 0.2, 0.5, 0.8, 1.2].map((r, i) => (
              <span
                key={i}
                className="w-3 h-3 rounded-[2px]"
                style={getIntensityStyle(r * 60, 60)}
              />
            ))}
            <span>Target</span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1 min-w-max">
          <div className="flex gap-1 pl-7 text-[10px] h-4" style={{ color: 'var(--db-ink-faint)' }}>
            {weekMonthLabels.map((label, idx) => (
              <div key={idx} className="w-3.5 shrink-0 whitespace-nowrap">
                {label ?? ''}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <div className="grid grid-rows-7 gap-1 text-[10px] pr-1" style={{ color: 'var(--db-ink-faint)' }}>
              <span className="h-3.5 leading-[14px]" />
              <span className="h-3.5 leading-[14px]">Sen</span>
              <span className="h-3.5 leading-[14px]" />
              <span className="h-3.5 leading-[14px]">Rab</span>
              <span className="h-3.5 leading-[14px]" />
              <span className="h-3.5 leading-[14px]">Jum</span>
              <span className="h-3.5 leading-[14px]" />
            </div>

            <div className="flex gap-1">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-1">
                  {week.map((day) => (
                    <button
                      key={day.dateStr}
                      type="button"
                      onClick={() => setSelectedDay(day)}
                      onMouseEnter={() => setSelectedDay(day)}
                      title={`${day.dateStr}: ${day.minutes} menit (${day.sessions} sesi)`}
                      style={getIntensityStyle(day.minutes, dailyGoal)}
                      className="w-3.5 h-3.5 rounded-[2px] cursor-pointer hover:opacity-80 transition-opacity"
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
