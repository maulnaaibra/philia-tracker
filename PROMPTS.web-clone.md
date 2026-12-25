# Prompt Siap Pakai — `web-clone-architect` (Philia Tracker)

Koleksi prompt ini dirancang untuk langsung disalin ke **Antigravity** atau **OpenCode** saat mengerjakan redesign/clone UI di repositori Philia Tracker.

---

## 1. Antigravity — Bedah & Tiru 1 Halaman / Section dari URL Referensi

```text
Aktifkan skill `web-clone-architect` (baca `.agent/skills/web-clone-architect/SKILL.md`).

Target redesign di Philia Tracker:
- Halaman/file target: [contoh: src/pages/DashboardPage.tsx]
- URL referensi: [tempel URL lengkap]
- Mode: [Mode A: Full Page / Mode B: Section/Component]
- Bagian referensi yang ingin diadaptasi: [jelaskan singkat, mis. hero, kartu statistik, sidebar, tabel progres]

Aturan eksekusi:
1. Jalankan Fase 1 (Audit Repo read-only) dan tandai Protected Boundaries (Supabase hooks, auth `auth.philiatracker.my.id`, dan 3 tabel cache `service_role`).
2. Jalankan Fase 2 langsung menggunakan browser agent bawaan (JANGAN minta screenshot manual). Simpan screenshot desktop (1440x900) dan mobile (390x844) serta ekstrak computed styles ke `.tmp-clone/ref/`.
3. Berhenti di Fase 3 dan tampilkan Blueprint lengkap sesuai `templates/audit-plan-template.md` sebelum mengubah kode.
4. Setelah saya setujui, kerjakan Fase 4–6 sampai `npm run build` lulus, audit 4 breakpoint (`1440`, `1280`, `768`, `390`) bersih, dan `.tmp-clone/` sudah dibersihkan.
```

---

## 2. OpenCode — Bedah & Tiru 1 Halaman / Section dari URL Referensi

```text
Gunakan skill `web-clone-architect` dari `.opencode/skills/web-clone-architect/SKILL.md`.

Target redesign di Philia Tracker:
- Halaman/file target: [contoh: src/pages/LibraryPage.tsx]
- URL referensi: [tempel URL lengkap]
- Mode: [Mode A: Full Page / Mode B: Section/Component]
- Catatan khusus: [mis. pertahankan tema dark mode dan font Jepang Noto Sans JP]

Aturan eksekusi:
1. Jangan ubah `opencode.json`, Supabase, `philia-auth-worker`, RLS, atau `.env`.
2. Lakukan Fase 1 (Audit Repo read-only).
3. Lakukan Fase 2 dengan menjalankan:
   `npx -y -p playwright node .opencode/skills/web-clone-architect/scripts/inspect-reference.mjs --url "<URL>" --out .tmp-clone/ref`
   (jika terblokir login wall/Cloudflare, pakai panduan di `references/reference-fallbacks.md`).
4. Berhenti di Fase 3 dan tampilkan Blueprint (Design Token Mapping, peta layout, file terdampak, acceptance criteria).
5. Setelah saya setujui, lanjutkan Fase 4–6 termasuk `npm run build`, `verify-local.mjs`, `extract-diff.mjs`, cleanup `.tmp-clone/`, dan laporan akhir sesuai `templates/verification-report-template.md`.
```

---

## 3. Lanjutan Section Berikutnya (Tanpa Audit Ulang Global)

```text
Lanjutkan skill `web-clone-architect` di branch/sesi saat ini untuk section berikutnya.
Jangan ulangi audit global repo atau inspeksi URL referensi jika `.tmp-clone/ref/` masih valid (sebutkan jika perlu inspeksi ulang).

- Section/komponen berikutnya: [contoh: Filter Bar & Kartu Grid di src/pages/LibraryPage.tsx]
- Token yang wajib diikuti: gunakan design token yang sudah di-scope pada wrapper halaman sebelumnya.
- Batasan: jangan sentuh halaman lain, hook Supabase, auth, atau tabel cache `service_role`.

Langsung buat rencana ringkas (file berubah + risiko), implementasikan Fase 4, lalu verifikasi dengan `npm run build` dan cek 4 breakpoint (`1440`, `1280`, `768`, `390`).
```

---

## 4. Mode D — Visual Polish & Anti-Generic Refactor (Tanpa URL Referensi)

```text
Aktifkan skill `web-clone-architect` dalam **Mode D: Visual Polish** (tanpa URL referensi).

Area target: [contoh: src/pages/ReaderPage.tsx / src/components/Navbar.tsx]
Masalah visual yang ingin dirapikan: [mis. hirarki tipografi lemah, spacing kurang konsisten, overflow di 390px, kontras teks sekunder rendah]

Ikuti checklist di `references/design-audit-checklist.md`:
1. Periksa tipografi (+ fallback `Noto Sans JP` dan `tabular-nums`), spacing, surface layering dark mode, kontras WCAG ≥ 4.5:1, alignment, truncation (`min-w-0`), serta seluruh interactive states (loading/empty/error/hover/focus-visible/disabled).
2. Pastikan transisi halus `150–250ms ease-out` dan hormati `prefers-reduced-motion`.
3. Jangan mengubah logika bisnis, API, auth, atau data live.
4. Sajikan ringkasan rencana singkat, lalu terapkan perubahan, jalankan `npm run build`, verifikasi 4 breakpoint dengan `verify-local.mjs`, bersihkan `.tmp-clone/`, dan laporkan hasilnya.
```

---

## 5. Serah-Terima Antara OpenCode dan Antigravity

```text
Serah-terima pekerjaan `web-clone-architect` dari [OpenCode / Antigravity] ke [Antigravity / OpenCode].
Pastikan agent sebelumnya sudah berhenti mengedit file.

Status terakhir:
- Halaman/file yang sudah diubah: [daftar file]
- Referensi URL / artefak: [URL referensi, atau catatan apakah `.tmp-clone/` sudah dibersihkan]
- Hasil build & verifikasi terakhir: [`npm run build` PASS/FAIL, catatan breakpoint `1440/1280/768/390`]
- Sisa pekerjaan / blocker: [daftar poin yang belum selesai]

Langkah berikutnya:
1. Cek `git status` dan `git diff --stat` untuk memastikan kondisi repo bersih dan sesuai daftar di atas.
2. Lanjutkan langsung dari sisa pekerjaan tanpa merusak perubahan yang sudah terverifikasi.
3. Setelah selesai, jalankan Fase 5–6 (`npm run build`, `verify-local.mjs`, cleanup `.tmp-clone/`, laporan verifikasi).
```
