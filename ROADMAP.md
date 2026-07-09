# 🗺️ Roadmap Gaspol Racing

Rencana pengembangan, urut dari yang paling berdampak. Centang `[x]` kalau sudah selesai.

---

## 🐛 Fase 0 — Bug & Fondasi

- [x] **Fix mobil getar saat digas** — interpolasi transform antara fixed timestep fisika (60 Hz) dan
      render (`prevPos/currPos` + lerp/slerp di `Car.visualSync`), damping suspensi dinaikkan,
      pergerakan visual roda diredam
- [x] **Pause otomatis** saat tab/aplikasi tidak aktif (nonaktif di mode `?dev` untuk keperluan testing)
- [x] **Loading screen** — tombol MULAI baru aktif setelah WASM Rapier siap
- [x] **Setelan kualitas grafis** — Tinggi/Rendah (bayangan + pixel ratio) di menu Setelan
- [x] **Auto-deteksi FPS** — kualitas otomatis turun kalau FPS < 38 selama 6 detik

## 🎮 Fase 1 — Feel & Feedback

- [x] **Speedometer analog** — jarum + busur gradien + angka digital + gear, digambar di canvas
- [x] **Suara ban berdecit** — white noise + bandpass, intensitas dari slip lateral
- [x] **Asap ban & partikel** — asap putih saat drift, debu coklat di rumput/pasir
- [x] **Skid marks** — ring buffer 700 quad bekas ban di aspal
- [x] **FOV dinamis** — melebar saat ngebut & nitro (bisa dimatikan di Setelan)
- [x] **Getar HP (Vibration API)** — saat tabrakan & countdown
- [x] **Suara tabrakan** — burst noise, intensitas dari perubahan kecepatan mendadak

## 📱 Fase 2 — UI/UX & Kontrol HP

- [x] **Main menu proper** — logo, Time Trial / Balapan / Garasi / Setelan / Papan Skor / Statistik
- [x] **Tombol HP redesign** — pedal gas/rem lebih besar, tombol nitro, opsi **tilt (gyroscope)** di Setelan
- [x] **Joystick analog** — opsi ketiga di Setelan (tombol / joystick / tilt)
- [ ] Posisi & ukuran tombol bisa digeser — *backlog*
- [x] **Countdown 3-2-1-GO!** dengan beep + mobil terkunci
- [x] **Papan hasil lap** — tabel waktu + delta ke lap terbaik (mode race: klasemen)
- [x] **Minimap** — bentuk sirkuit + titik pemain/bot/ghost
- [x] **Peringatan salah arah** ("PUTAR BALIK!" kedip merah)
- [x] **Setelan audio** — slider musik & SFX terpisah, tersimpan di localStorage

## 🎥 Fase 3 — Kamera

- [x] **Kamera FPP kokpit** — setir kanan (ala Indonesia) + dashboard, setir ikut berputar
- [x] **Multi-mode kamera** (tombol `C`): chase jauh → chase dekat → hood → kokpit
- [x] **Spion / look-back** — tahan `V`
- [x] **Kamera replay sinematik** — drone mengorbit mobil setelah finish

## 🏁 Fase 4 — Gameplay

- [x] **Ghost car** — lap terbaik terekam otomatis, tampil transparan biru di time trial
- [x] **Lawan AI** — 3 bot dengan skill berbeda, anti-nyangkut, klasemen real-time
- [x] **3 sirkuit** — GP Nusantara, Pantai Sunset, Pegunungan Hujan
- [x] **Garasi** — 3 mobil dengan karakter beda (Garuda GT / Bandit Drift / Lebah Grip)
- [x] **Medali time-trial** — target emas/perak/perunggu dihitung otomatis dari panjang sirkuit
- [x] **Nitro** — bar terisi saat drift, `Shift`/🔥 untuk boost

## 🌐 Fase 5 — Online (Supabase)

- [x] **Leaderboard global** — top 50 per sirkuit, auto-submit saat rekor baru
- [x] **Anti-cheat dasar** — constraint di database (waktu 15–600 detik, RLS insert-only)
- [x] **Ghost pemain lain** — tombol "👻 Lawan Juara Dunia" di Papan Skor: unduh ghost pemegang rekor #1 dan balapan lawan dia

## ✨ Fase 6 — Grafis Lanjutan

- [x] **Kerbs merah-putih** di sisi dalam tikungan tajam (otomatis dari kelengkungan)
- [x] **Tribun penonton + gapura start**
- [ ] Model mobil GLB eksternal — *backlog (mobil prosedural sudah oke)*
- [ ] Post-processing bloom — *backlog (hati-hati performa HP)*

## 🏆 Fase 7 — Mode & Progression

- [x] **Achievements** — 8 pencapaian + toast + halaman koleksi
- [x] **Daily challenge** — sirkuit + target waktu deterministik dari tanggal
- [x] **Statistik pemain** — jarak, lap, waktu main, top speed, balapan menang
- [x] **Mode Drift berskor** — combo multiplier, grade D–S, timer 2 menit, skor terbaik per sirkuit
- [x] **Tutorial interaktif** — hint bertahap saat pertama main (gas → belok → drift → nitro)
- [ ] Checkpoint rush, sistem lisensi — *backlog*

## 📲 Fase 8 — Platform & Kenyamanan

- [x] **PWA** — installable, main offline (vite-plugin-pwa + manifest + ikon)
- [x] **Fullscreen + kunci landscape** otomatis saat balapan di HP
- [x] **Gamepad** — stik kiri, trigger analog RT/LT, A=nitro, B=rem tangan, Y=kamera
- [x] **Wake Lock** — layar HP tidak tidur saat balapan
- [x] **Dua bahasa (ID/EN)** — semua UI menu & HUD
- [x] **Aksesibilitas** — opsi kurangi efek kamera (FOV/guncangan)
- [x] **Simpan progres** — setelan, statistik, medali, ghost di localStorage

## 🌧️ Fase 9 — Dunia yang Hidup

- [x] **Cuaca hujan** di Pegunungan — partikel hujan, aspal licin (grip 0.72), aspal mengkilap
- [x] **Ramp lompatan** di Pantai Sunset
- [x] **Kerucut lalu lintas fisik** — dynamic body, terpental saat ditabrak
- [x] **Fake gearbox 5-speed** — pitch mesin naik-turun per gear + indikator G1–G5 + blip suara pindah gigi
- [ ] Kerusakan visual bodi, sorak penonton — *backlog*

## 💼 Fase 10 — Rilis & Bisnis

- [x] **Meta & share card** — og:image papan catur, siap dishare di WA/X
- [x] **Vercel Analytics** — aktif otomatis di production
- [x] **CI GitHub Actions** — typecheck + build tiap push, badge di README
- [ ] **Nama domain sendiri** — *manual: beli via Vercel dashboard*
- [ ] **Error tracking (Sentry)** — *manual: butuh akun + DSN*
- [x] **GIF gameplay** di README (juga ter-deploy di `/gameplay.gif` — bisa dipakai langsung di web porto)
- [ ] **Rilis ke itch.io + share komunitas** — *manual*
- [ ] **Monetisasi ringan** — *nanti kalau sudah ramai*

---

**Status:** Fase 0–10 inti sudah tuntas ✅ (item *backlog/manual* di atas menunggu giliran).
