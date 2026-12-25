# Blueprint Redesign / Clone UI — [Nama Halaman / Section]

> **Status:** Menunggu Persetujuan Sebelum Edit (Fase 3 — Clarification Gate)  
> **Mode:** [Mode A: Full Page / Mode B: Section/Component / Mode C: Interaction Flow / Mode D: Visual Polish]  
> **Risiko:** [Rendah / Sedang / Tinggi]  
> **Referensi URL:** [URL lengkap atau "Tidak ada (Mode D)"]  
> **Artefak Inspeksi:** `.tmp-clone/ref/` (`report.json`, `dom-outline.md`, `tokens.css`, screenshots)

---

## 1. Design Token Mapping

> Jika redesign hanya untuk 1 halaman/section, semua token di bawah akan di-scope ke wrapper lokal (mis. `.wc-scope-<nama>`) agar tidak mengubah tema halaman lain.

| Token | Nilai Referensi | Nilai Philia Tracker | Catatan (Fallback Font / Kontras) |
| --- | --- | --- | --- |
| Canvas / Background | `#...` | `#...` | — |
| Surface / Card | `#...` | `#...` | — |
| Surface Elevated | `#...` | `#...` | — |
| Border / Hairline | `rgba(...)` | `rgba(...)` | — |
| Text Primary | `#...` | `#...` | Estimasi kontras: `... : 1` |
| Text Secondary | `#...` | `#...` | Estimasi kontras: `... : 1` |
| Accent Primary | `#...` | `#...` | — |
| Font Heading | `...` | `...` + `'Noto Sans JP', sans-serif` | [Padanan Google Font jika berbayar] |
| Font Body | `...` | `...` + `'Noto Sans JP', sans-serif` | `tabular-nums` untuk angka |
| Radius Dominant | `...px` | `...px` | — |
| Shadow / Elevation | `...` | `...` | — |

---

## 2. Peta Layout Lintas Breakpoint

- **Desktop (`1440x900` / `1280x720`):**
  - Container `max-width`: `...`
  - Struktur grid / kolom: `...`
  - Header / navigasi: `...`
- **Tablet (`768x1024`):**
  - Penyesuaian kolom & padding: `...`
- **Mobile (`390x844`):**
  - Stack 1 kolom, padding horizontal, navigasi mobile, proteksi overflow: `...`

---

## 3. Rencana File & Komponen

### File Baru
- `[path/to/new-component.tsx]` — [tanggung jawab singkat]

### File Diubah
- `[path/to/target-page.tsx]` — [perubahan yang dilakukan]

### Komponen Lama yang Di-Reuse
- `[path/to/existing-component.tsx]` — [dipakai kembali untuk ...]

---

## 4. Logika & Protected Boundaries yang Dijaga

- [ ] Hook & query Supabase tetap menggunakan data *live* (tanpa *mock/dummy* overwrite).
- [ ] Auth / Cloudflare Worker `philia-auth-worker` (`auth.philiatracker.my.id`) tidak disentuh.
- [ ] 3 tabel cache `service_role` (`reader_ai_usage`, `translation_cache`, `youtube_transcript_cache`) tidak disentuh.
- [ ] `.env*`, `opencode.json`, dan konfigurasi home server `ibrauhuy` tidak disentuh.
- [ ] Halaman di luar target tidak ikut berubah tema/layoutnya.

---

## 5. Acceptance Criteria (Diukur di Fase 5)

1. `npm run build` lulus tanpa error TypeScript maupun Vite.
2. Zero `pageerror`, zero `console.error` baru, dan zero broken images.
3. Zero horizontal overflow di `1440x900`, `1280x720`, `768x1024`, dan `390x844`.
4. Font ter-load (termasuk fallback Jepang `Noto Sans JP` jika ada Kanji/Kana).
5. Seluruh state interaktif (`loading`, `empty`, `error`, `hover`, `focus-visible`, `disabled`) tersedia dan rapi.
6. `.tmp-clone/` dihapus dan preview server dimatikan setelah verifikasi.

---

## 6. Pertanyaan Klarifikasi (Jika Ada)
- [Tulis hanya jika ada keputusan desain/scope yang benar-benar ambigu]
