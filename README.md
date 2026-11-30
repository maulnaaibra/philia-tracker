# Philia Tracker

Pelacak progres immersion bahasa Jepang — web, desktop, dan Android.

- **Web:** https://philiatracker.my.id
- **Repo:** https://github.com/maulnaaibra/philia-tracker
- **Release (installer & APK):** https://github.com/maulnaaibra/philia-tracker/releases

## Fitur

- Catat sesi immersion (anime, manga, novel, VN, podcast, Anki) + sesi tanpa media (nulis/ngoding)
- Statistik: total jam, streak, heatmap, grafik bulanan, level JLPT
- Leaderboard komunitas + integrasi astraJLPT (Philia Space)
- Profil publik (foto, banner, tema) dengan RLS Supabase
- Katalog 1.130+ media + reader novel
- Sinkronisasi Anki lewat AnkiConnect
- Windows Companion Agent (auto-track aplikasi)
- Antarmuka 3 bahasa: Indonesia, English, 日本語

## Teknologi

- React 19 + TypeScript + Vite + Tailwind
- Supabase (Auth, Postgres, RLS)
- Electron (desktop) & Capacitor (Android)
- GitHub Pages + GitHub Actions (deploy web & build APK)

## Pengembangan

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # build produksi ke dist/
```

## Desktop (Windows)

```bash
npm run desktop      # build web + jalankan Electron
npm run desktop:dist # buat installer di release/
```

Installer memuat aplikasi web di `127.0.0.1:5180`; AnkiConnect diizinkan untuk origin tersebut.

## Android

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

APK debug juga dibuat otomatis oleh workflow `Build Android APK` dan ditempel ke release.

## Deploy

- Web (GitHub Pages) otomatis dari branch `main` lewat workflow `deploy-pages.yml`.
- Domain kustom: `philiatracker.my.id` (atur di Settings → Pages repo).

## Catatan

- Kunci Supabase yang dipakai di frontend adalah **anon key** (aman dipublikasikan); akses data dibatasi Row Level Security.
- Jangan pernah menaruh `service_role` key di repo/client.
