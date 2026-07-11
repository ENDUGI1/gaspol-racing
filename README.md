# 🏁 Gaspol Racing

[![CI](https://github.com/ENDUGI1/gaspol-racing/actions/workflows/ci.yml/badge.svg)](https://github.com/ENDUGI1/gaspol-racing/actions)

![Gameplay Gaspol Racing](public/gameplay.gif)

Game balap mobil 3D yang jalan langsung di browser — bisa dimainkan di **desktop maupun HP** tanpa install apa pun. Bisa juga di-install sebagai aplikasi (PWA) dan dimainkan offline.

## Fitur

- 🏎️ Fisika mobil sungguhan (raycast vehicle: suspensi, penggerak roda belakang, rem tangan drift) dengan interpolasi render yang mulus di layar 60–120 Hz
- 🚙 **Model 3D asli** — 5 mobil pemain + bot polisi/warga (roda berputar & belok), tribun, pit, billboard, lampu jalan dari Kenney Racing Kit
- 🗺️ **4 sirkuit bertema**: GP Nusantara, Pantai Sunset (ramp lompatan), Pegunungan Hujan (aspal licin), **Neon Malam** (headlight + lampu jalan + bintang)
- 🏆 **Balapan vs 3 AI** dengan **kualifikasi**, pilihan lap (1/3/5), kesulitan (Mudah/Sedang/Sulit), **slipstream/drafting**, dan delta antar-lap ala F1
- 💨 **Mode Drift** berskor (grade D–S) dan **Checkpoint Rush** (kejar gerbang waktu)
- 🎖 **Karir Rookie → Pro → Legend** — tantangan berjenjang membuka mobil Hyper F1 & Rajawali 4x4 offroad
- 🏁 **Time Trial** lawan ghost sendiri atau **unduh ghost juara dunia** dari leaderboard
- 🥇 Medali emas/perak/perunggu per sirkuit + tantangan harian + 8 achievements
- 🔥 **Nitro** dari drift, asap ban, bekas ban, bodi penyok saat tabrakan, sorak penonton
- 🔧 **Track editor** — gambar sirkuitmu sendiri, bagikan via link
- 📷 **Foto mode** — kamera bebas + unduh screenshot
- 🎥 4 mode kamera termasuk kokpit setir kanan + spion (V)
- 🌐 **Leaderboard global** (Supabase) dengan anti-cheat
- 🔊 Mesin 5-speed dengan karakter suara per mobil + doppler lawan — semua disintesis WebAudio
- 📱 Kontrol fleksibel: keyboard, tombol sentuh (posisi bisa digeser), joystick, **tilt**, dan **gamepad**
- 🇮🇩🇬🇧 Dua bahasa: Indonesia & English • PWA installable & offline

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
