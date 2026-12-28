import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { MediaCover } from '../MediaCover';
import { UserAvatar } from '../UserAvatar';
import type { CommunityFeedItem, CommunityLearner } from '../../lib/publicShowcase';

interface ImmersionCommunitySectionProps {
  leaderboard: CommunityLearner[];
  activityFeed: CommunityFeedItem[];
  loadingCommunity: boolean;
  currentUserId?: string;
  sectionTitle: string;
  topLearnersLabel: string;
  recentActivityLabel: string;
  ctaQuestion: string;
  discordLabel: string;
}

const FLOATING_KANA = [
  { char: '語', left: '6%', size: 'clamp(36px, 5vw, 72px)', dur: '22s', delay: '-4s', o: '0.09' },
  { char: '読', left: '19%', size: 'clamp(28px, 4vw, 56px)', dur: '26s', delay: '-11s', o: '0.07' },
  { char: '聴', left: '34%', size: 'clamp(34px, 4.5vw, 66px)', dur: '24s', delay: '-7s', o: '0.08' },
  { char: '書', left: '54%', size: 'clamp(30px, 4vw, 60px)', dur: '28s', delay: '-15s', o: '0.07' },
  { char: '漢', left: '72%', size: 'clamp(38px, 5.2vw, 78px)', dur: '23s', delay: '-2s', o: '0.08' },
  { char: '本', left: '86%', size: 'clamp(30px, 4vw, 58px)', dur: '25s', delay: '-9s', o: '0.09' },
  { char: '夢', left: '93%', size: 'clamp(26px, 3.6vw, 48px)', dur: '27s', delay: '-18s', o: '0.06' },
];

function formatHoursId(hours: number): string {
  return hours.toLocaleString('id-ID', {
    minimumFractionDigits: hours % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  });
}

function isListeningAction(action: string): boolean {
  return /menyimak|menonton|mendengarkan|watch|listen/i.test(action);
}

function AnimatedHours({
  value,
  active,
  reduced,
}: {
  value: number;
  active: boolean;
  reduced: boolean;
}) {
  const [display, setDisplay] = useState(reduced ? value : 0);

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      return;
    }
    if (!active) {
      setDisplay(0);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const duration = 1350;
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - t0) / duration));
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(value * eased);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, active, reduced]);

  return <>{formatHoursId(display)} j</>;
}

function renderEditorialSplitTitle(raw: string): React.ReactNode {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  let charIdx = 0;
  return (
    <span aria-hidden="true">
      {words.map((word, wIdx) => {
        const isLast = words.length > 1 && wIdx === words.length - 1;
        const letters = Array.from(word).map((ch, lIdx) => {
          const idx = charIdx++;
          return (
            <span
              key={`c-${wIdx}-${lIdx}`}
              className="im-ch"
              style={{ '--i': idx } as React.CSSProperties}
            >
              {ch}
            </span>
          );
        });
        return (
          <React.Fragment key={`w-${wIdx}`}>
            {isLast ? (
              <em className="im-w">{letters}</em>
            ) : (
              <span className="im-w">{letters}</span>
            )}
            {wIdx < words.length - 1 ? ' ' : null}
          </React.Fragment>
        );
      })}
    </span>
  );
}

export const ImmersionCommunitySection: React.FC<ImmersionCommunitySectionProps> = ({
  leaderboard,
  activityFeed,
  loadingCommunity,
  currentUserId,
  sectionTitle,
  topLearnersLabel,
  recentActivityLabel,
  ctaQuestion,
  discordLabel,
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const podiumRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const deckWrapperRef = useRef<HTMLDivElement>(null);
  const dragActiveRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragDistanceRef = useRef(0);
  const suppressClickRef = useRef(false);

  const reduced = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    []
  );

  const [podiumGo, setPodiumGo] = useState(reduced);
  const [rowsGo, setRowsGo] = useState<Record<string, boolean>>({});
  const [deckIndex, setDeckIndex] = useState(0);
  const [playing, setPlaying] = useState(!reduced);
  const [isDraggingDeck, setIsDraggingDeck] = useState(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isMobileDeck, setIsMobileDeck] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 600 : false
  );

  const playingRef = useRef(!reduced);
  const hoverRef = useRef(false);
  const visibleRef = useRef(true);
  const feedLenRef = useRef(activityFeed.length);
  const timerRef = useRef<number>(0);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    feedLenRef.current = activityFeed.length;
  }, [activityFeed.length]);

  const restartCarouselTimer = useMemo(
    () => () => {
      window.clearInterval(timerRef.current);
      if (reduced || !playingRef.current || feedLenRef.current <= 1) return;
      timerRef.current = window.setInterval(() => {
        if (document.hidden || !visibleRef.current || hoverRef.current || dragActiveRef.current) return;
        const len = feedLenRef.current;
        if (len <= 1) return;
        setDeckIndex((prev) => (prev + 1) % len);
      }, 2600);
    },
    [reduced]
  );

  useEffect(() => {
    const onResize = () => setIsMobileDeck(window.innerWidth < 600);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Replayable IntersectionObserver for podium + ranks #4-#10
  useEffect(() => {
    if (reduced) {
      setPodiumGo(true);
      const all: Record<string, boolean> = {};
      for (const m of leaderboard) all[m.id] = true;
      setRowsGo(all);
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target;
          if (el === podiumRef.current) {
            if (entry.intersectionRatio >= 0.25) setPodiumGo(true);
            else if (!entry.isIntersecting) setPodiumGo(false);
          } else {
            const id = el.getAttribute('data-im-row-id');
            if (!id) continue;
            if (entry.intersectionRatio >= 0.25) {
              setRowsGo((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
            } else if (!entry.isIntersecting) {
              setRowsGo((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
            }
          }
        }
      },
      { threshold: [0, 0.25] }
    );

    if (podiumRef.current) io.observe(podiumRef.current);
    rowRefs.current.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [leaderboard, reduced]);

  // Observe section headings for per-character reveal
  useEffect(() => {
    const root = sectionRef.current;
    if (!root) return;
    const headings = root.querySelectorAll<HTMLElement>('.im-h2');
    if (reduced) {
      headings.forEach((h) => h.classList.add('on'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          entry.target.classList.toggle('on', entry.isIntersecting);
        }
      },
      { rootMargin: '0px 0px -8% 0px' }
    );
    headings.forEach((h) => io.observe(h));
    return () => io.disconnect();
  }, [reduced]);

  // Observe activity carousel visibility (low threshold so it reliably triggers)
  useEffect(() => {
    const el = deckWrapperRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        visibleRef.current = Boolean(entry?.isIntersecting);
      },
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [activityFeed.length]);

  // Reset deck index if activity list changes
  useEffect(() => {
    if (deckIndex >= activityFeed.length) {
      setDeckIndex(0);
    }
  }, [activityFeed.length, deckIndex]);

  // Single stable 2.6s auto-advance timer (never reset by unrelated re-renders)
  useEffect(() => {
    restartCarouselTimer();
    return () => window.clearInterval(timerRef.current);
  }, [playing, activityFeed.length, restartCarouselTimer]);

  const stepDeck = (delta: number) => {
    if (activityFeed.length === 0) return;
    setDeckIndex((prev) => (prev + delta + activityFeed.length) % activityFeed.length);
    restartCarouselTimer();
  };

  // Global window pointer listeners so mouse drag works smoothly even outside .im-deck
  // without breaking side-card click events (no setPointerCapture retargeting).
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!dragActiveRef.current || e.pointerId !== dragPointerIdRef.current) return;
      const rawDx = e.clientX - dragStartXRef.current;
      const dist = Math.abs(rawDx);
      if (dist > dragDistanceRef.current) {
        dragDistanceRef.current = dist;
      }
      setDragOffsetX(Math.max(-110, Math.min(110, Math.round(rawDx * 0.45))));
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (!dragActiveRef.current || e.pointerId !== dragPointerIdRef.current) return;
      const dx = e.clientX - dragStartXRef.current;
      const moved = Math.max(dragDistanceRef.current, Math.abs(dx));

      dragActiveRef.current = false;
      dragPointerIdRef.current = null;
      setIsDraggingDeck(false);
      setDragOffsetX(0);

      if (e.type === 'pointerup' && Math.abs(dx) >= 35) {
        const len = feedLenRef.current;
        if (len > 0) {
          suppressClickRef.current = true;
          const delta = dx < 0 ? 1 : -1;
          setDeckIndex((prev) => (prev + delta + len) % len);
          restartCarouselTimer();
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 0);
        }
      } else if (moved >= 8) {
        suppressClickRef.current = true;
        restartCarouselTimer();
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };
  }, [restartCarouselTimer]);

  const handleDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'mouse') {
      e.preventDefault();
    }
    dragActiveRef.current = true;
    dragPointerIdRef.current = e.pointerId;
    dragStartXRef.current = e.clientX;
    dragDistanceRef.current = 0;
    suppressClickRef.current = false;
    setDragOffsetX(0);
    setIsDraggingDeck(true);
  };

  const podiumOrder = [1, 0, 2].filter((i) => Boolean(leaderboard[i]));
  const restLeaders = leaderboard.slice(3, 10);
  const maxRestHours = Math.max(
    1,
    ...restLeaders.map((m) => Number(m.totalHours) || 0)
  );

  const carouselRadius = isMobileDeck ? 410 : 600;

  return (
    <section
      id="komunitas"
      ref={sectionRef}
      className="im-community-band"
    >
      {/* Ambient background: subtle sky-blue aura only, perspective floor grid, floating kana */}
      <div className="im-k-bg" aria-hidden="true">
        <span className="im-aura a" />
        <span className="im-floor" />
        {FLOATING_KANA.map((k) => (
          <span
            key={k.char}
            className="im-kana"
            style={
              {
                left: k.left,
                fontSize: k.size,
                animationDuration: k.dur,
                animationDelay: k.delay,
                '--o': k.o,
              } as React.CSSProperties
            }
          >
            {k.char}
          </span>
        ))}
      </div>

      {/* Top Pelajar Aktif: Podium #2, #1, #3 */}
      <div className="im-view">
        <div className="im-eyebrow">{topLearnersLabel}</div>
        <h2 className="im-h2" aria-label={sectionTitle}>
          {renderEditorialSplitTitle(sectionTitle)}
        </h2>

        {loadingCommunity && leaderboard.length === 0 ? (
          <div className="im-podium go mt-12">
            {[1, 0, 2].map((i) => (
              <div
                key={i}
                className={`im-champ ${i === 0 ? 'im-champ-first' : ''} animate-pulse`}
                style={{ opacity: 0.45, transform: 'none', animation: 'none', minHeight: i === 0 ? 220 : 185 }}
              />
            ))}
          </div>
        ) : leaderboard.length === 0 ? (
          <p className="mt-10 text-sm" style={{ color: 'var(--k-mute)' }}>
            Belum ada pelajar publik tercatat. Daftar atau masuk untuk menampilkan progresmu di peringkat komunitas.
          </p>
        ) : (
          <div ref={podiumRef} className={`im-podium ${podiumGo ? 'go' : ''}`}>
            {podiumOrder.map((idx) => {
              const member = leaderboard[idx];
              const isFirst = idx === 0;
              return (
                <Link
                  key={member.id}
                  to={`/u/${encodeURIComponent(member.username || member.id)}`}
                  style={{ '--d': `${(2 - idx) * 0.22}s` } as React.CSSProperties}
                  className={`im-champ ${isFirst ? 'im-champ-first' : ''}`}
                >
                  <UserAvatar
                    name={member.name}
                    avatarUrl={member.avatarUrl}
                    sizeClass={isFirst ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-11 h-11 sm:w-14 sm:h-14'}
                    textSizeClass={isFirst ? 'text-xl' : 'text-base'}
                    ringClass="border border-white/20"
                  />
                  <b className="im-champ-name">{member.name}</b>
                  <span className="im-champ-meta">
                    #{idx + 1} · {member.stageCode || 'N5'}
                  </span>
                  <span className="im-champ-media">
                    @{member.username || 'learner'} · {member.favoriteMedia}
                  </span>
                  <div className="im-hours">
                    <AnimatedHours
                      value={Number(member.totalHours) || 0}
                      active={podiumGo}
                      reduced={reduced}
                    />
                  </div>
                  <div className="im-streak">{member.streak}h streak</div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Ranks #4 - #10 */}
      {restLeaders.length > 0 && (
        <div className="im-list">
          {restLeaders.map((member, i) => {
            const rank = i + 4;
            const isSelf = Boolean(currentUserId && currentUserId === member.id);
            const active = Boolean(rowsGo[member.id]);
            const pct = Math.max(
              3,
              Math.min(100, ((Number(member.totalHours) || 0) / maxRestHours) * 100)
            );
            return (
              <div
                key={member.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(member.id, el);
                  else rowRefs.current.delete(member.id);
                }}
                data-im-row-id={member.id}
                className={`im-line ${active ? 'go' : ''}`}
              >
                <Link
                  to={`/u/${encodeURIComponent(member.username || member.id)}`}
                  data-self={isSelf ? 'true' : undefined}
                  style={
                    {
                      '--d': `${(i % 3) * 0.08}s`,
                      '--x': i % 2 ? '48px' : '-48px',
                      '--r': i % 2 ? '-16deg' : '16deg',
                      '--w': `${pct}%`,
                    } as React.CSSProperties
                  }
                  className="im-row"
                >
                  <span className="im-rank">#{rank}</span>
                  <UserAvatar
                    name={member.name}
                    avatarUrl={member.avatarUrl}
                    sizeClass="w-10 h-10 shrink-0"
                    textSizeClass="text-sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                      {member.name}
                      {isSelf && (
                        <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">
                          · Anda
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] truncate">
                      {member.stageCode || 'N5'} · @{member.username || 'learner'} ·{' '}
                      {member.favoriteMedia}
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      <AnimatedHours
                        value={Number(member.totalHours) || 0}
                        active={active}
                        reduced={reduced}
                      />
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">{member.streak}h</div>
                  </div>
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {/* 3D Activity Carousel */}
      <div
        ref={deckWrapperRef}
        className="im-view"
        style={{ paddingTop: 'clamp(40px, 6vw, 72px)' }}
      >
        <div className="im-eyebrow">{recentActivityLabel}</div>
        <h2 className="im-h2" aria-label="Lagi pada ngapain?">
          {renderEditorialSplitTitle('Lagi pada ngapain?')}
        </h2>

        {loadingCommunity && activityFeed.length === 0 ? (
          <div className="im-deck flex items-center justify-center">
            <div
              className="im-act cur animate-pulse"
              style={{ transform: 'none', opacity: 0.45 }}
            />
          </div>
        ) : activityFeed.length === 0 ? (
          <p className="mt-8 text-sm" style={{ color: 'var(--k-mute)' }}>
            Belum ada catatan sesi terbaru dari komunitas.
          </p>
        ) : (
          <>
            <div
              className={`im-deck ${isDraggingDeck ? 'dragging' : ''}`}
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              onMouseDown={(e) => {
                if (e.button === 0) e.preventDefault();
              }}
              onPointerDown={handleDeckPointerDown}
            >
              {activityFeed.map((item, i) => {
                const n = activityFeed.length;
                let d = ((i - deckIndex) % n + n) % n;
                if (d > n / 2) d -= n;
                const angle = d * 0.62;
                const far = Math.abs(d);
                const isCur = d === 0;
                const opacity = far > 2.5 ? 0 : Math.max(0, 1.22 - Math.max(0.22, far * 0.36));
                const tx = Math.sin(angle) * carouselRadius;
                const ty = far * 14;
                const tz = (Math.cos(angle) - 1) * carouselRadius;
                const ry = angle * 38;
                const listening = isListeningAction(item.action);

                const cardTransform = isCur
                  ? isDraggingDeck
                    ? `translate3d(${dragOffsetX}px, 0px, 0px)`
                    : 'translate3d(0px, 0px, 0px)'
                  : `translate3d(${Math.round(tx + (isDraggingDeck ? dragOffsetX * 0.65 : 0))}px, ${Math.round(ty)}px, ${Math.round(tz)}px) rotateY(${ry.toFixed(1)}deg)`;

                return (
                  <article
                    key={item.id}
                    draggable={false}
                    onDragStart={(e) => e.preventDefault()}
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse') hoverRef.current = true;
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'mouse') {
                        hoverRef.current = false;
                        restartCarouselTimer();
                      }
                    }}
                    onClick={() => {
                      if (suppressClickRef.current || dragDistanceRef.current >= 8) return;
                      if (!isCur) {
                        setDeckIndex(i);
                        restartCarouselTimer();
                      }
                    }}
                    style={{
                      transform: cardTransform,
                      opacity,
                      zIndex: Math.floor(100 - far * 10),
                      pointerEvents: far > 2.5 ? 'none' : 'auto',
                    }}
                    className={`im-act ${isCur ? 'cur' : ''}`}
                  >
                    <div className="im-thumb">
                      <MediaCover
                        title={item.title}
                        category={item.category}
                        source={item.sourceUrl ?? ''}
                        className="w-full h-full object-cover"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(to top, rgba(var(--bg-page-rgb), 0.72), transparent 55%)',
                        }}
                      />
                      {listening && (
                        <span className="im-eq" aria-hidden="true">
                          {[0, 1, 2, 3, 4].map((bar) => (
                            <i
                              key={bar}
                              style={{ animationDelay: `-${bar * 0.23}s` }}
                            />
                          ))}
                        </span>
                      )}
                    </div>
                    <div className="im-act-body">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          name={item.userName}
                          avatarUrl={item.avatarUrl}
                          sizeClass="w-5 h-5 shrink-0"
                          textSizeClass="text-[9px]"
                          ringClass=""
                        />
                        <span className="text-xs text-[var(--text-muted)] truncate">
                          {item.userName} {item.action}
                        </span>
                      </div>
                      <b className="im-act-title">{item.title}</b>
                      <small className="text-xs text-[var(--text-muted)] tabular-nums">
                        +{item.minutes} mnt · {item.timeAgo}
                      </small>
                    </div>
                  </article>
                );
              })}
            </div>

            {activityFeed.length > 1 && (
              <div className="im-ctrl">
                <button
                  type="button"
                  onClick={() => stepDeck(-1)}
                  aria-label="Aktivitas sebelumnya"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  aria-pressed={!playing}
                >
                  {playing ? 'Jeda' : 'Putar'}
                </button>
                <button
                  type="button"
                  onClick={() => stepDeck(1)}
                  aria-label="Aktivitas berikutnya"
                >
                  →
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Join CTA */}
      <div className="im-join">
        <h2 className="im-h2" aria-label={ctaQuestion}>
          {renderEditorialSplitTitle(ctaQuestion)}
        </h2>
        <p>
          Buat akun gratis dengan Google atau email untuk menyimpan riwayat
          belajar, jam immersion, dan target harian di cloud.
        </p>
        <div className="im-join-actions">
          <Link to="/login?mode=signup" className="im-btn-blue">
            <span>Gabung &amp; Buat Akun Gratis</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link to="/login" className="im-btn-ghost">
            Masuk
          </Link>
        </div>

        <div>
          <a
            href="https://discord.gg/9ZbwNtxe"
            target="_blank"
            rel="noopener noreferrer"
            className="im-discord-link"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
              <path
                fill="currentColor"
                d="M20.317 4.369A19.79 19.79 0 0 0 15.432 3c-.21.375-.45.88-.63 1.283a18.27 18.27 0 0 0-5.601 0A12.8 12.8 0 0 0 8.57 3a19.74 19.74 0 0 0-4.886 1.369C.558 8.843-.25 13.2.154 17.492a19.9 19.9 0 0 0 6.019 3.045c.485-.66.918-1.362 1.29-2.1-.71-.267-1.388-.595-2.026-.983.17-.123.336-.252.496-.383 3.9 1.8 8.12 1.8 11.975 0 .162.132.328.26.497.383-.638.388-1.318.716-2.03.985.372.737.804 1.44 1.29 2.1a19.87 19.87 0 0 0 6.023-3.045c.474-4.984-.812-9.307-3.364-13.125ZM8.02 14.89c-1.18 0-2.15-1.085-2.15-2.42 0-1.334.95-2.42 2.15-2.42 1.21 0 2.17 1.095 2.15 2.42 0 1.335-.95 2.42-2.15 2.42Zm7.96 0c-1.18 0-2.15-1.085-2.15-2.42 0-1.334.95-2.42 2.15-2.42 1.21 0 2.17 1.095 2.15 2.42 0 1.335-.94 2.42-2.15 2.42Z"
              />
            </svg>
            <span>{discordLabel}</span>
          </a>
        </div>
      </div>
    </section>
  );
};
