import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  BookOpen,
  Compass,
  Keyboard,
  LayoutDashboard,
  MessageSquare,
  MonitorSmartphone,
  Search,
  Settings,
  Trophy,
  User,
  X,
} from 'lucide-react';

interface GuideSection {
  id: string;
  title: string;
  tab?: string;
  icon: React.ReactNode;
  intro: string;
  steps: string[];
}

const SECTIONS: GuideSection[] = [
  {
    id: 'mulai',
    title: 'Mulai & Akun',
    icon: <User className="w-4 h-4" />,
    intro:
      'Login sekali, lalu pakai akun yang sama di HP dan PC supaya statistik menyatu.',
    steps: [
      'Buka philiatracker.my.id lalu login (email/Google/Discord).',
      'Buka Profil → Edit Profil untuk mengatur nama, foto, bio, bahasa target, dan media favorit.',
      'Foto profil mendukung gambar, GIF/WebP animasi, dan video pendek (MP4/WebM maks 8 MB).',
      'Foto profil hanya berubah kalau kamu ganti sendiri — tidak ditimpa akun Google/Discord.',
    ],
  },
  {
    id: 'overview',
    title: 'Overview & Timer',
    tab: 'overview',
    icon: <LayoutDashboard className="w-4 h-4" />,
    intro:
      'Halaman utama: ringkasan streak, target harian, dan timer aktivitas.',
    steps: [
      'Tekan Mulai saat mulai membaca/menonton, lalu Selesai saat berhenti.',
      'Timer memakai timestamp, jadi tetap akurat walau tab ditutup atau HP dikunci (minimal 10 menit/hari untuk streak).',
      'Lupa timer? Pakai Catat Sesi untuk mengisi manual (judul, kategori, menit, tanggal).',
    ],
  },
  {
    id: 'katalog',
    title: 'Katalog & Menonton',
    tab: 'catalog',
    icon: <Compass className="w-4 h-4" />,
    intro:
      'Cari anime, manga, novel, atau visual novel, lalu catat progresnya.',
    steps: [
      'Cari judul di Katalog atau lewat pencarian (Ctrl+K).',
      'Buka detail → diagram Timeline Episode: klik Putar untuk menonton, centang untuk menandai selesai.',
      'Episode otomatis ditandai selesai setelah durasinya terlewati (±90%).',
      'Tombol Daftar Saya menyimpan judul ke watchlist di halaman Library.',
    ],
  },
  {
    id: 'library',
    title: 'Library & Impor Yatsu',
    tab: 'library',
    icon: <BookOpen className="w-4 h-4" />,
    intro:
      'Tempat novel EPUB/TXT, riwayat baca, dan impor progres dari Yatsu.',
    steps: [
      'Tambah Novel untuk mengunggah EPUB/TXT; Reader Philia menyimpan posisi baca otomatis.',
      'Impor Yatsu: di Yatsu → Library → More library actions → Get complete local backup (.zip), lalu unggah di sini.',
      'Statistik Baca: total waktu, karakter, kecepatan, heatmap, dan riwayat Harian/Bulanan/Tahunan.',
    ],
  },
  {
    id: 'leaderboard',
    title: 'Leaderboard',
    tab: 'leaderboard',
    icon: <Trophy className="w-4 h-4" />,
    intro:
      'Peringkat immersion: total waktu Philia, khusus Reading, dan astraJLPT live.',
    steps: [
      'Tab Philia Tracker: peringkat total jam + streak + podium.',
      'Tab Reading: siapa paling banyak membaca (waktu, hari, sesi, karakter).',
      'Tab astraJLPT: live dari API astra (Ujian JLPT / Minggu Ini / Kartu Latihan, filter N5–N1).',
      'Gabungan menampilkan keduanya; di bawah ada Aktivitas Komunitas Terbaru (hanya media asli).',
    ],
  },
  {
    id: 'messages',
    title: 'Messages (Chat)',
    tab: 'messages',
    icon: <MessageSquare className="w-4 h-4" />,
    intro: 'Chat 1-on-1 dengan pengguna lain, lengkap dengan dashboard profil.',
    steps: [
      'Pilih user di daftar → dashboard profil muncul di kiri, chat di tengah, riwayat di kanan.',
      'Klik ikon gambar untuk kirim foto/video, atau tempel gambar dengan Ctrl+V lalu Kirim.',
      'Ikon tempat sampah menghapus riwayat chat; pesan baru memunculkan badge di menu Messages.',
      'Blokir/buka blokir lewat profil; chat nonaktif kalau salah satu memblokir.',
    ],
  },
  {
    id: 'stats',
    title: 'Stats, Goals & Achievement',
    icon: <BarChart3 className="w-4 h-4" />,
    intro: 'Lihat perkembangan dan atur target jangka panjang.',
    steps: [
      'Stats: grafik waktu, distribusi kategori, kartu Anki, dan konsistensi.',
      'Goals: buat target (mis. 20 jam/minggu) dan pantau progresnya.',
      'Achievements: badge yang terbuka otomatis dari aktivitasmu.',
      'Activity: riwayat sesi; bisa diedit atau dihapus.',
    ],
  },
  {
    id: 'texthooker',
    title: 'Texthooker',
    tab: 'texthooker',
    icon: <Keyboard className="w-4 h-4" />,
    intro:
      'Catat sesi membaca/visual novel dengan menempel teks Jepang, tanpa hitung manual.',
    steps: [
      'Buka tab Texthooker dari sidebar.',
      'Tempel teks dari game/novel atau clipboard texthooker — karakter terhitung otomatis.',
      'Tekan Mulai saat mulai membaca (timer tidak jalan sendiri), lalu Simpan Sesi saat selesai.',
      'Karakter tersimpan bersama sesi sehingga muncul di total karakter dan kecepatan baca.',
    ],
  },
  {
    id: 'devices',
    title: 'Devices & Agent PC',
    tab: 'devices',
    icon: <MonitorSmartphone className="w-4 h-4" />,
    intro:
      'Deteksi otomatis aplikasi immersion di Windows, plus koneksi AnkiConnect.',
    steps: [
      'Di PC: unduh Agent Windows (37 MB) di halaman Devices → ekstrak → klik start-hidden.vbs.',
      'Agent mengenali Anki, Fushi, MPV/VLC, Yatsu, Manatan, MangaDex, Bettermelon, YouTube, dll.',
      'Aplikasi terdeteksi muncul di daftar; nyalakan switch untuk direkam, atau pakai pin untuk fokus satu aplikasi.',
      'MPV paling akurat: tambahkan input-ipc-server=\\\\.\\pipe\\mpv-philia ke mpv.conf — sesi hanya dihitung saat video benar-benar diputar.',
      'Anki hanya dihitung saat ada kartu yang sedang direview (butuh add-on AnkiConnect kode 2055492159).',
      'AnkiConnect: buka Anki + add-on kode 2055492159; kalau ditolak, klik "Minta Izin Anki" atau tambahkan origin di webCorsOriginList.',
      'Ekstensi browser Philia (unduh di Devices) membuat sesi YouTube/Netflix akurat: hanya dihitung saat video diputar.',
      'Di HP tidak ada deteksi otomatis — gunakan timer di Overview atau Catat Sesi.',
    ],
  },
  {
    id: 'settings',
    title: 'Pengaturan',
    tab: 'settings',
    icon: <Settings className="w-4 h-4" />,
    intro: 'Preferensi tampilan, keamanan akun, dan data.',
    steps: [
      'Ubah tema terang/gelap dan background langsung dari header atau Settings.',
      'Kelola akun terhubung (Google/Discord) dan ganti password.',
      'Hapus akun permanen butuh mengetik HAPUS (tidak bisa dibatalkan).',
    ],
  },
];

interface WebGuideModalProps {
  open: boolean;
  onClose: () => void;
  onGoTo?: (tab: string) => void;
}

export const WebGuideModal: React.FC<WebGuideModalProps> = ({
  open,
  onClose,
  onGoTo,
}) => {
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState(SECTIONS[0].id);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SECTIONS;
    return SECTIONS.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.intro.toLowerCase().includes(q) ||
        s.steps.some((step) => step.toLowerCase().includes(q))
    );
  }, [query]);

  const active =
    filtered.find((s) => s.id === activeId) ?? filtered[0] ?? SECTIONS[0];

  if (!open) return null;

  return createPortal(
    <div
      data-app-surface="dashboard-portal"
      className="fixed inset-0 z-[260] flex items-center justify-center p-0 sm:p-6"
    >
      <div
        className="fixed inset-0 bg-[var(--bg-page,#131314)]/70 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative w-full h-[100dvh] sm:h-auto sm:max-h-[88vh] sm:max-w-4xl rounded-none sm:rounded-2xl bg-[var(--db-surface,#ffffff)] border-0 sm:border border-[var(--db-border,#e4e4e7)] shadow-2xl overflow-hidden flex flex-col animate-scale-in pb-[max(0px,env(safe-area-inset-bottom))] sm:pb-0">
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 pt-[max(16px,env(safe-area-inset-top))] sm:pt-4 pb-3.5 border-b border-[var(--db-border,#e4e4e7)]">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Panduan Philia Tracker
            </h2>
            <p className="text-[11px] text-slate-500">
              Pilih bagian di kiri untuk melihat langkah-langkahnya.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 grid md:grid-cols-[220px_1fr]">
          <div className="border-r border-slate-100 p-3 space-y-2 overflow-y-auto max-h-40 md:max-h-none">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari panduan…"
                className="w-full pl-8 pr-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] focus:outline-none focus:border-rose-500 focus:bg-white"
              />
            </div>
            <div className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible">
              {filtered.map((section) => (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveId(section.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                    active.id === section.id
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {section.icon}
                  {section.title}
                </button>
              ))}
              {filtered.length === 0 && (
                <p className="px-2 text-[11px] text-slate-400">
                  Tidak ada hasil.
                </p>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-5 overflow-y-auto max-h-[60vh] md:max-h-none space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
                {active.icon}
              </span>
              <h3 className="text-sm font-extrabold text-slate-900">
                {active.title}
              </h3>
            </div>
            <p className="text-xs text-slate-600">{active.intro}</p>
            <ul className="space-y-1.5">
              {active.steps.map((step, index) => (
                <li
                  key={index}
                  className="flex items-start gap-2 text-xs text-slate-600 leading-relaxed"
                >
                  <span className="w-4 h-4 rounded-full bg-rose-100 text-rose-700 text-[9px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ul>
            {active.tab && onGoTo && (
              <button
                type="button"
                onClick={() => {
                  onGoTo(active.tab as string);
                  onClose();
                }}
                className="btn-crimson px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                Buka {active.title}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
