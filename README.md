# 🏁 Gaspol Racing

[![CI](https://github.com/ENDUGI1/gaspol-racing/actions/workflows/ci.yml/badge.svg)](https://github.com/ENDUGI1/gaspol-racing/actions)

![Balapan di Neon Malam](docs/neon-malam.jpg)

| Garasi 3D | Kokpit | Siaran TV setelah finis |
|---|---|---|
| ![Garasi](docs/garasi.jpg) | ![Kokpit](docs/kokpit.jpg) | ![Hasil balapan](docs/pantai.jpg) |

| Hujan di Neon Malam | Podium kejuaraan |
|---|---|
| ![Hujan malam](docs/hujan-malam.jpg) | ![Podium](docs/podium.jpg) |

Game balap mobil 3D yang jalan langsung di browser — bisa dimainkan di **desktop maupun HP** tanpa install apa pun. Bisa juga di-install sebagai aplikasi (PWA) dan dimainkan offline.

## Fitur

- 🏎️ Fisika mobil sungguhan (raycast vehicle: suspensi, penggerak roda belakang, rem tangan drift) dengan interpolasi render yang mulus di layar 60–120 Hz
- 🚙 **Model 3D asli** — 5 mobil pemain + bot polisi/warga (roda berputar & belok), tribun, pit, billboard, lampu jalan dari Kenney Racing Kit
- 🗺️ **4 dunia berbeda**: taman GP Nusantara, pulau Pantai Sunset (laut, palem, ramp lompatan), Pegunungan Hujan (aspal basah, kabut, pinus), dan kota **Neon Malam** (gedung menyala, papan LED)
- 👑 **Mode Kejuaraan**: 5 seri dengan poin 10-6-4-2, grid terbalik menurut klasemen, podium di akhir musim; progres musim tersimpan
- 🌦️ **Cuaca dinamis**: hujan bisa turun dan reda di tengah balapan; aspal membasah lalu mengering perlahan, cengkeraman dan gaya AI ikut berubah
- ⟲ **Sirkuit terbalik**: keempat sirkuit bisa dilaju ke arah sebaliknya, dengan rekor sendiri
- ⏱️ **Waktu sektor S1/S2/S3** ala F1 (ungu = rekor, hijau = tercepat sesi ini)
- 🌅 **Rendering HDR**: langit & awan shader, pantulan lingkungan per sirkuit, cat mobil clearcoat, bloom, tone mapping ACES, blur kecepatan. Semua tekstur dibuat prosedural, tanpa unduhan gambar
- 🎬 **Kamera siaran TV**: demo balapan di latar menu dan tayangan setelah finis (kamera pinggir trek, dolly, helikopter, moncong)
- 🎨 **Garasi 3D**: panggung berputar dengan lantai memantul dan 11 warna cat per mobil
- 📊 **Papan klasemen langsung** dengan selisih waktu, plus pelat nama di atas mobil lawan
- 🏆 **Balapan vs 3 AI** dengan **kualifikasi**, pilihan lap (1/3/5), kesulitan (Mudah/Sedang/Sulit), **slipstream/drafting**, dan delta antar-lap ala F1
- 💨 **Mode Drift** berskor (grade D–S) dan **Checkpoint Rush** (kejar gerbang waktu)
- 🎖 **Karir Rookie → Pro → Legend** — 9 tantangan berjenjang; kelima mobil (termasuk Hyper F1 & Rajawali 4x4 offroad) terbuka sejak awal
- ⚡ **Mini-turbo** ala kart — drift dengan rem tangan, lepas tepat di tikungan untuk dorongan ekstra
- 🚦 **Start lampu ala F1** — lima lampu merah menyala lalu padam serentak, plus lampu rem mobil yang benar-benar menyala
- 🏁 **Time Trial** lawan ghost sendiri atau **unduh ghost juara dunia** dari leaderboard
- 🥇 Medali emas/perak/perunggu per sirkuit + tantangan harian + 10 achievements
- 🔥 **Nitro** dari drift, asap ban, bekas ban, bodi penyok saat tabrakan, sorak penonton
- 🔧 **Track editor** — gambar sirkuitmu sendiri, bagikan via link
- 📷 **Foto mode** — kamera bebas + unduh screenshot
- 🎥 4 mode kamera termasuk kokpit setir kanan dengan **kaca spion yang benar-benar memantulkan lawan** di belakang
- 🌐 **Leaderboard global** (Supabase) dengan anti-cheat
- 🔊 Mesin 5-speed dengan karakter suara per mobil + doppler lawan — semua disintesis WebAudio
- 📱 Kontrol fleksibel: keyboard, tombol sentuh (posisi bisa digeser), joystick, **tilt**, dan **gamepad**
- 🇮🇩🇬🇧 Dua bahasa: Indonesia & English • PWA installable & offline (model 3D ikut tersimpan)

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

## Arsitektur

Kode disusun per tanggung jawab (prinsip SOLID). Setiap mode permainan adalah
kelas `GameMode` tersendiri (*Strategy pattern*) — menambah mode baru cukup
membuat satu file di `src/game/modes/` dan mendaftarkannya di `createMode.ts`,
tanpa menyentuh game loop.

```
src/
├── main.ts                 bootstrap (13 baris)
├── core/                   utilitas murni: storage, i18n, format waktu, konstanta, link sirkuit
├── data/                   data pemain yang tersimpan: setelan, progres, achievement, karir, kejuaraan, daily
├── entities/
│   ├── Car.ts              fisika kendaraan (gas, setir, drift, nitro, mini-turbo)
│   ├── CarVisual.ts        tampilan mobil (model 3D, roda, lampu rem, penyok)
│   ├── carPaint.ts         material PBR & warna cat
│   ├── Cockpit.ts          interior kamera kokpit
│   ├── carTuning.ts        semua angka handling di satu tempat
│   ├── carPresets.ts       daftar mobil
│   ├── Bot.ts, ghost.ts    AI lawan & rekaman ghost
├── world/                  sirkuit (TrackData, trackBuilder, trackside, obstacles), alam (sky, weather, atmosphere, terrain,
│                           vegetation, city), tekstur prosedural, model 3D, partikel, gerbang rush
├── game/
│   ├── Game.ts             state machine + game loop (orkestrator)
│   ├── RaceSession.ts      dunia satu balapan: fisika, sirkuit, mobil, bot, efek
│   ├── RenderPipeline.ts   renderer HDR, bloom, lensa, resolusi dinamis
│   ├── CameraRig.ts        kamera pemain: chase/dekat/kap/kokpit
│   ├── TvDirector.ts       sutradara siaran TV (menu & setelah finis)
│   ├── Showroom.ts         ruang pamer garasi
│   ├── Podium.ts           panggung juara di akhir musim
│   ├── MirrorView.ts       pemandangan belakang untuk kaca spion
│   ├── PhotoMode.ts, LapTimer.ts, types.ts
│   ├── modes/              GameMode (interface) + TimeTrial, RaceVsAi, Championship, Qualifying, Drift, Rush
│   └── systems/            Countdown (lampu F1), AudioDirector, VehicleFx, ProgressTracker,
│                           Tutorial, QualityGovernor, DeviceComfort, Telemetry
├── ui/                     HUD, menu, input (keyboard/sentuh/gamepad/tilt), editor sirkuit & tombol
└── services/               audio (WebAudio) & leaderboard (Supabase)
```

## Kredit

Dibuat oleh **DREZANTARA** (anfauzan_). Properti sirkuit & mobil formula: [Kenney Racing Kit](https://kenney.nl) (CC0). Mobil lainnya: car pack low-poly pihak ketiga.
