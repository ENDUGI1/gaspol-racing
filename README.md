# 🏁 Gaspol Racing

[![CI](https://github.com/ENDUGI1/gaspol-racing/actions/workflows/ci.yml/badge.svg)](https://github.com/ENDUGI1/gaspol-racing/actions)

![Start di GP Nusantara](docs/gp-start.jpg)

![Tayangan ulang lompatan di Pantai Sunset](docs/tayangan-ulang.jpg)

![Sena yang dendam menutup jalur, ikon api di papan klasemen](docs/lawan-ingat.jpg)

![Menyetir dengan memiringkan HP: rem dan drift di kiri, gas dan nitro di kanan](docs/kontrol-miring.jpg)

| Lompatan di Pantai Sunset | Tanjakan Pegunungan Hujan | Bukit kota Neon Malam |
|---|---|---|
| ![Mobil melayang](docs/lompat.jpg) | ![Tanjakan basah](docs/tanjakan-gunung.jpg) | ![Bukit kota](docs/bukit-malam.jpg) |

| Kabur dari patroli | Blokade jalan | Surat tilang di akhir |
|---|---|---|
| ![Dikejar patroli](docs/kejar-patroli.jpg) | ![Blokade di Neon Malam](docs/blokade.jpg) | ![Surat tilang](docs/surat-tilang.jpg) |

| Garasi 3D | Kokpit | Time trial lawan ghost |
|---|---|---|
| ![Garasi](docs/garasi.jpg) | ![Kokpit](docs/kokpit.jpg) | ![Pantai Sunset](docs/pantai.jpg) |

| Drift di Neon Malam | Hujan di Neon Malam | Podium kejuaraan |
|---|---|---|
| ![Drift malam](docs/neon-malam.jpg) | ![Hujan malam](docs/hujan-malam.jpg) | ![Podium](docs/podium.jpg) |

Game balap mobil 3D yang jalan langsung di browser — bisa dimainkan di **desktop maupun HP** tanpa install apa pun. Bisa juga di-install sebagai aplikasi (PWA) dan dimainkan offline.

## Fitur

- 🏎️ **Handling arcade yang berkarakter**: ketuk rem tangan untuk masuk drift, tahan sudutnya dengan gas dan setir, lepas untuk dorongan ekstra. Girboks 6 percepatan, bodi limbung mengikuti beban, di atas fisika raycast vehicle Rapier
- ⛰️ **Lintasan berbukit**: tanjakan, turunan, dan puncak bukit di keempat sirkuit, sampai beda tinggi 13 m di pegunungan. Mobil benar-benar melayang di Pantai Sunset, dan lompatan panjang dihadiahi nitro
- 📻 **Tiga lawan dengan karakter**: Rio gugup kalau ditempel, Sena menutup jalur, Dika mengerem paling telat. Mereka memakai nitro dan berkomentar lewat radio (bisa dimatikan di Setelan)
- 🧠 **Lawan yang ingat**: salip di lap terakhir atau seruduk mereka, dan balapan berikutnya mereka menutup jalurmu. Kalahkan yang dendam dengan bersih, mereka jadi respek. Kecepatan mobilnya tidak berubah, hanya cara mengemudinya
- 🚦 **Dua cara start**: diam di grid dengan lampu ala F1, atau **bergulir**, barisan sudah melaju saat lampu padam
- 🚨 **Kabur dari Patroli**: bertahan 5 level siaga dari regu patroli yang mengejar, mengepung, dan memasang blokade. Skornya denda, hasilnya selembar surat tilang
- 🚙 **Semua model dibuat sendiri lewat kode**: 5 mobil pemain, 3 mobil lawan (Patroli, Angkot 07, Badak V8), tribun, pit, warung kopi, billboard, umbul-umbul. Nol unduhan model 3D
- 🎨 **Identitas visual spanduk warung**: huruf lukis, waktu lap di pelat nomor, tiket tantangan harian, ikon gambar sendiri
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
- 🚦 **Start lampu ala F1** — lima lampu merah menyala lalu padam serentak, plus lampu rem mobil yang benar-benar menyala
- 🏁 **Time Trial** lawan ghost sendiri atau **unduh ghost juara dunia** dari leaderboard
- 🥇 Medali emas/perak/perunggu per sirkuit + tantangan harian + 12 achievements
- 🔥 **Nitro** dari drift, asap ban, bekas ban, bodi penyok saat tabrakan, sorak penonton
- 🔧 **Track editor** — gambar sirkuitmu sendiri, bagikan via link
- 🎬 **Tayangan ulang momen terbaik** — salipan, lompatan, drift, dan finis tipis dipilih otomatis lalu diputar dari kamera sinematik dengan gerak lambat; bisa disimpan jadi video
- 📷 **Foto mode** — kamera bebas + unduh screenshot
- 🎥 4 mode kamera termasuk kokpit setir kanan dengan **kaca spion yang benar-benar memantulkan lawan** di belakang
- 🌐 **Leaderboard global** (Supabase) dengan anti-cheat
- 🔊 Mesin 6 percepatan dengan karakter suara per mobil + doppler lawan — semua disintesis WebAudio
- 📱 **Tiga cara menyetir di HP**: miringkan HP seperti setir (titik lurusnya menyesuaikan cara pegangmu), tombol, atau joystick yang muncul di bawah jempol. Ada gas otomatis, ukuran dan posisi tombol bisa diatur, dan tombol nitro sekaligus tabungnya
- 🖥️ **Layar penuh landscape** otomatis di HP, `F` di desktop. Di iPhone lewat Tambah ke Layar Utama
- 🎮 Keyboard dan **gamepad** juga didukung
- 🇮🇩🇬🇧 Dua bahasa: Indonesia & English • PWA installable & offline

## Kontrol

| Aksi | Desktop | HP | Gamepad |
|---|---|---|---|
| Gas | `W` / `↑` | tombol ▲ | RT |
| Rem / mundur | `S` / `↓` | tombol ⏹ | LT |
| Belok | `A`/`D` / `←`/`→` | miringkan HP, tombol ◀ ▶, atau joystick | stik kiri |
| Nitro | `Shift` | tombol 🔥 | A |
| Drift (rem tangan) | `Spasi` | tombol Drift | B |
| Ganti kamera | `C` | tombol 🎥 | Y |
| Spion | `V` (tahan) | — | — |
| Reset mobil | `R` | tombol ⟲ | X |
| Pause | `Esc` | tombol ⏸ | Start |
| Layar penuh | `F` | otomatis, atau dari menu Jeda | — |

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

Buka `http://localhost:5173`. Untuk main dari HP, pastikan satu WiFi dengan komputer lalu buka `http://<ip-komputer>:5173`. Sensor miring hanya aktif di alamat HTTPS, jadi mode miring dicoba lewat versi yang sudah di-deploy.

## Build produksi

```bash
npm run build
```

Hasilnya di folder `dist/`, siap di-deploy ke hosting statis mana pun (Vercel, Netlify, GitHub Pages).

## Mengukur AI

```bash
npm run sim -- --seeds 6 --spots
```

Menjalankan 144 balapan tanpa layar secara paralel (sekitar satu menit), lalu melaporkan benturan, waktu macet, reset, dan jumlah menyalip per sirkuit. Tambahkan `--start rolling`, `--weather rain`, atau `--tracks gp,malam` untuk mempersempit, dan `--without defence` (atau `nerves`, `braking`, `boldness`, `semua`) untuk mematikan satu sifat dan melihat pengaruhnya.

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
│   ├── Car.ts              fisika kendaraan (gas, setir, nitro)
│   ├── DriftController.ts  masuk, menahan, dan keluar dari drift
│   ├── Gearbox.ts          perpindahan gigi & putaran mesin
│   ├── body/               bentuk mobil prosedural: penampang bodi, velg, mobil formula
│   ├── CarVisual.ts        perakitan mobil (bodi, roda, limbung, lampu rem, penyok)
│   ├── carPaint.ts         material PBR, warna cat & livery
│   ├── Cockpit.ts          interior kamera kokpit
│   ├── carTuning.ts        semua angka handling di satu tempat
│   ├── carPresets.ts       daftar mobil
│   ├── Bot.ts, ghost.ts    AI lawan & rekaman ghost
│   ├── temperament.ts      karakter & suasana hati lawan: gugup saat ditempel, menutup jalur
│   ├── traffic.ts          membaca lalu lintas: kapan menyalip, kapan sabar, tempat kosong untuk reset
├── world/                  sirkuit (TrackData, elevation, edge, trackBuilder, trackside, obstacles), alam (sky, weather, atmosphere, terrain,
│                           vegetation, city), structures/ (tribun, pit, warung, umbul-umbul), tekstur prosedural, partikel, gerbang rush, partition (potong dunia per wilayah)
├── game/
│   ├── Game.ts             state machine + game loop (orkestrator)
│   ├── RaceSession.ts      dunia satu balapan: fisika, sirkuit, mobil, bot, efek
│   ├── RenderPipeline.ts   renderer HDR, bloom, lensa, resolusi dinamis
│   ├── PostStack.ts        buffer HDR, bloom & efek lensa dalam satu pass ke layar
│   ├── CameraRig.ts        kamera pemain: chase/dekat/kap/kokpit
│   ├── TvDirector.ts       sutradara siaran TV (menu & setelah finis)
│   ├── replay/             Recording (posisi semua mobil), Highlights (penilai momen), ReplayCamera, Replay (pemutar)
│   ├── Showroom.ts         ruang pamer garasi
│   ├── Podium.ts           panggung juara di akhir musim
│   ├── MirrorView.ts       pemandangan belakang untuk kaca spion
│   ├── PhotoMode.ts, LapTimer.ts, types.ts
│   ├── modes/              GameMode (interface) + TimeTrial, RaceVsAi, Championship, Qualifying, Drift, Rush
│   └── systems/            Countdown (lampu F1), Formation (barisan start bergulir), RivalRadio (celetukan lawan), RivalWitness (perlakuan pemain ke tiap lawan), AudioDirector, VehicleFx, ProgressTracker,
│                           Tutorial, QualityGovernor, DeviceComfort, Telemetry
├── ui/                     style.css, ikon SVG, HUD, menu, editor sirkuit, controls/ (Input, TouchControls, TiltSteering, editor tombol)
└── services/               audio (WebAudio), perekam video, leaderboard (Supabase)
```

## Kredit

Dibuat oleh **DREZANTARA** (anfauzan_). Mobil, bangunan, tekstur, ikon, dan suara dibuat sendiri lewat kode. Font: [Anybody](https://fonts.google.com/specimen/Anybody) dan [Overpass](https://fonts.google.com/specimen/Overpass) (SIL OFL).
