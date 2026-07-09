# 🏁 Gaspol Racing

[![CI](https://github.com/ENDUGI1/gaspol-racing/actions/workflows/ci.yml/badge.svg)](https://github.com/ENDUGI1/gaspol-racing/actions)

![Gameplay Gaspol Racing](public/gameplay.gif)

Game balap mobil 3D yang jalan langsung di browser — bisa dimainkan di **desktop maupun HP** tanpa install apa pun. Bisa juga di-install sebagai aplikasi (PWA) dan dimainkan offline.

## Fitur

- 🏎️ Fisika mobil sungguhan (raycast vehicle: suspensi, penggerak roda belakang, rem tangan) dengan interpolasi render yang mulus di layar 60–120 Hz
- 🗺️ **3 sirkuit bertema**: GP Nusantara, Pantai Sunset (ada ramp lompatan!), Pegunungan Hujan (aspal licin)
- 🏆 **Balapan vs 3 AI** atau **Time Trial** lawan ghost lap terbaikmu sendiri
- 🥇 Sistem medali emas/perak/perunggu per sirkuit + tantangan harian
- 🔥 **Nitro** — ngedrift untuk mengisi bar, lepaskan untuk boost
- 💨 Asap ban, bekas ban di aspal, ban berdecit, guncangan kamera, FOV dinamis
- 🎥 4 mode kamera: chase jauh/dekat, hood cam, **kokpit dengan setir kanan** + spion (V)
- 📊 Speedometer analog, minimap, indikator posisi & gear, peringatan salah arah
- 🌐 **Leaderboard global** (Supabase) + papan skor lokal
- 🏅 8 achievements + statistik pemain
- 🔊 Suara mesin 5-speed, ban berdecit, musik latar — semua disintesis WebAudio tanpa file aset
- 📱 Kontrol fleksibel: keyboard, tombol sentuh, **tilt (miringkan HP)**, dan **gamepad**
- 🇮🇩🇬🇧 Dua bahasa: Indonesia & English

## Kontrol

| Aksi | Desktop | HP | Gamepad |
|---|---|---|---|
| Gas | `W` / `↑` | tombol ▲ | RT |
| Rem / mundur | `S` / `↓` | tombol ⏹ | LT |
| Belok | `A`/`D` / `←`/`→` | tombol ◀ ▶ / tilt | stik kiri |
| Nitro | `Shift` | tombol 🔥 | A |
| Rem tangan | `Spasi` | — | B |
| Ganti kamera | `C` | tombol 🎥 | Y |
| Spion | `V` (tahan) | — | — |
| Reset mobil | `R` | tombol ⟲ | X |
| Pause | `Esc` | tombol ⏸ | Start |

## Tech Stack

- [Three.js](https://threejs.org/) — rendering 3D
- [Rapier](https://rapier.rs/) — physics engine (WASM)
- [Vite](https://vitejs.dev/) + TypeScript + [vite-plugin-pwa](https://vite-pwa-org.netlify.app/)
- [Supabase](https://supabase.com/) — leaderboard global

## Menjalankan secara lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:5173`. Untuk main dari HP, pastikan satu WiFi dengan komputer lalu buka `http://<ip-komputer>:5173`.

## Build produksi

```bash
npm run build
```

Hasilnya di folder `dist/`, siap di-deploy ke hosting statis mana pun (Vercel, Netlify, GitHub Pages).

## Struktur kode

| File | Isi |
|---|---|
| `src/main.ts` | Orkestrasi: state machine, game loop, kamera, efek |
| `src/car.ts` | Fisika mobil + preset garasi (tuning di objek `CFG`) |
| `src/track.ts` | 3 definisi sirkuit + generator jalan/dinding/kerbs/dll |
| `src/bots.ts` | AI lawan |
| `src/ghost.ts` | Rekam & putar ghost lap terbaik |
| `src/menu.ts` | Semua layar menu |
| `src/hud.ts` | Speedometer, minimap, HUD balapan |
| `src/audio.ts` | Mesin, decit ban, musik (WebAudio) |
| `src/config.ts` | Setelan, statistik, progres, i18n |
