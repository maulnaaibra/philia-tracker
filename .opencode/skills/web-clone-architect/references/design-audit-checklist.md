# Design Audit Checklist — Philia Tracker

Gunakan checklist ini saat meninjau referensi (Fase 2), menyusun blueprint (Fase 3), mengeksekusi UI (Fase 4), dan melakukan Visual Polish (Mode D).

---

## 1. Macro Layout & Grid
- [ ] Struktur semantik jelas: `<header>`, `<nav>`, `<main>`, `<section>`, `<aside>` (jika ada), `<footer>`.
- [ ] Lebar container (`max-w-*`) konsisten di seluruh halaman dan tidak menempel ke tepi layar pada `1440px` / `1280px`.
- [ ] Jarak vertikal antar section terasa lega dan berirama (tidak terlalu rapat dan tidak terlalu kosong).
- [ ] Kartu dalam satu baris grid menggunakan tinggi yang seimbang (*equal-height cards* dengan `flex flex-col` + `mt-auto` pada footer/aksi kartu).
- [ ] Tidak ada *nested card* berlebihan (hindari kotak di dalam kotak di dalam kotak dengan border tebal).

## 2. Tipografi & Teks Bahasa Jepang
- [ ] Hierarki jelas: `h1 > h2 > h3 > body > meta/caption` dengan perbedaan ukuran dan ketebalan yang nyata.
- [ ] Panjang baris teks paragraf nyaman dibaca (~55–75 karakter untuk teks panjang).
- [ ] `line-height` proporsional: tight (`1.1–1.25`) untuk heading besar, normal (`1.5–1.7`) untuk body.
- [ ] **Fallback Jepang:** menyertakan `'Noto Sans JP', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif` untuk teks Kanji/Kana agar glyph tidak pecah atau berubah bobot.
- [ ] **Furigana (`<ruby>`/`<rt>`):** memiliki `line-height` cukup longgar agar `<rt>` tidak bertabrakan dengan baris di atasnya.
- [ ] **Angka sejajar:** gunakan `tabular-nums` pada timer, skor JLPT, statistik streak, progress bar %, dan kolom angka tabel.

## 3. Surface Layering & Dark Mode
- [ ] Pisahkan kedalaman layar secara halus: `canvas` (paling gelap) → `surface` (kartu) → `elevated` (popover/modal/dropdown) → `inset` (input/code block).
- [ ] Gunakan hairline border tipis & halus (mis. `rgba(255,255,255,0.08–0.12)`) ketimbang border putih terang atau bayangan hitam pekat.
- [ ] Batasi jumlah warna aksen (1 warna utama + warna semantik status: sukses/warning/error/info).

## 4. Kontras & Aksesibilitas (WCAG)
- [ ] Kontras teks normal terhadap background ≥ `4.5:1`.
- [ ] Kontras teks besar (≥ `18px` bold atau `24px` regular) dan komponen UI penting ≥ `3:1`.
- [ ] Semua tombol yang hanya berisi ikon memiliki `aria-label` (atau teks `sr-only`).
- [ ] Fokus keyboard terlihat jelas (`focus-visible:ring-2` atau outline kontras tinggi).
- [ ] Transisi `150–250ms ease-out` dan menghormati `prefers-reduced-motion`.

## 5. Interactive States & Edge Cases
- [ ] **Loading state:** skeleton atau indikator halus yang menjaga tinggi layout (menghindari layout shift).
- [ ] **Empty state:** ikon/ilustrasi bersih + penjelasan singkat + aksi utama (mis. "Tambah Deck", "Reset Filter").
- [ ] **Error state:** pesan ramah dalam bahasa Indonesia + tombol coba lagi jika relevan.
- [ ] **Hover / Active / Disabled:** feedback visual jelas dan konsisten.
- [ ] **Truncation safety:** semua child flex/grid yang memuat teks dinamis memakai `min-w-0` dan `truncate` / `line-clamp-*` agar judul Jepang/Inggris panjang tidak memicu horizontal overflow.

## 6. Matriks Responsivitas 4 Breakpoint

| Breakpoint | Ukuran Uji | Fokus Pemeriksaan |
| --- | --- | --- |
| Desktop Wide | `1440x900` | Proporsi `max-width`, keseimbangan ruang kosong, grid 3–4 kolom, header tidak terlalu melar |
| Laptop Standar | `1280x720` | *Above-the-fold* (hero/CTA/ringkasan utama terlihat tanpa scroll berlebihan), sidebar tidak memakan terlalu banyak lebar |
| Tablet | `768x1024` | Grid turun mulus ke 2 kolom, navigasi tidak menumpuk atau terpotong, touch target memadai |
| Mobile | `390x844` | 1 kolom bersih, padding samping `16px–20px`, zero horizontal overflow, tombol minimal ~`40px–44px` tinggi, navigasi mobile mudah dijangkau |

## 7. Media & Ikon
- [ ] Semua gambar memiliki `aspect-*` atau dimensi eksplisit untuk mencegah *cumulative layout shift* (CLS).
- [ ] Tidak ada gambar pecah (`naturalWidth === 0`) atau SVG terdistorsi.
- [ ] Ikon berasal dari satu keluarga (`lucide-react`) dengan ukuran & ketebalan garis (`strokeWidth`) seragam.

## 8. Anti-AI-Slop Check
- [ ] Tidak ada gradasi neon ungu-biru generik yang tidak sesuai referensi atau brand Philia Tracker.
- [ ] Tidak ada glassmorphism berlebihan yang menurunkan keterbacaan teks.
- [ ] Tidak ada copy/badge kosong seperti "AI Powered ✨", "Next-Gen Solution", atau *lorem ipsum*.
- [ ] Tidak ada dekorasi floating blur/orb acak yang tidak melayani hierarki informasi.
- [ ] Setiap elemen di layar memiliki alasan fungsional yang jelas bagi pembelajar bahasa Jepang.
