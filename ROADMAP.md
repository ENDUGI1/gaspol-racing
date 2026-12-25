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
- [x] Posisi & ukuran tombol bisa diatur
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
- [x] **Post-processing bloom** — UnrealBloomPass halus, hanya aktif di kualitas Tinggi
- [ ] Model mobil GLB eksternal — *butuh file aset .glb (pilihan model + lisensi dari user); taruh di `public/models/` nanti tinggal di-wire*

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
- [x] **Kerusakan visual bodi** — penyok kumulatif saat tabrakan keras, pulih saat reset
- [x] **Sorak penonton** — swell suara kerumunan saat melintas dekat tribun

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

## 🚀 v0.5+ — Rencana Berikutnya (dibuat 2026-07-10)

> **Catatan istilah:** *backlog* = pekerjaan yang sengaja ditunda dan dicatat (bukan lupa/setengah jadi) —
> antrian "nanti dikerjakan". *Manual* = butuh tindakan user (akun/biaya), bukan kode.

### Prioritas tinggi (dampak terasa langsung)
- [x] **Kualifikasi & grid posisi** — lap kualifikasi solo menentukan posisi start (opsional di setup)
- [x] **Pilihan jumlah lap (1/3/5) & tingkat kesulitan AI** (Mudah/Sedang/Sulit) di layar setup balapan
- [x] **Slipstream/drafting** — di belakang lawan (3–15 m, sejajar) = mesin +25%
- [x] **Mini hasil antar-lap** — banner delta hijau/merah tiap lewat garis
- [x] **Skybox & awan** — kubah langit gradient + awan low-poly (malam: bintang + bulan)

### Gameplay baru
- [x] **Checkpoint Rush** — kejar gerbang menyala, +7 detik per gerbang, rekor per sirkuit
- [x] **Sistem lisensi/karir** — Rookie → Pro → Legend, 3 tantangan per tier, dievaluasi otomatis
- [x] **Mobil ke-4 & ke-5** — Hyper F1 (terkunci lisensi Pro) & Rajawali 4x4 offroad kebal rumput (terkunci Rookie)
- [x] **Sirkuit malam "Neon Malam"** — headlight fungsional, lampu jalan glow, bintang & bulan
- [x] **Track editor** — gambar titik di kanvas, mainkan, bagikan via link `?track=`

### Online & sosial
- [ ] **Multiplayer realtime ringan** — 1v1 via WebRTC/Supabase Realtime (ambisius tapi keren)
- [ ] **Duel ghost via link** — bagikan URL berisi ghost-mu, teman balapan lawan ghost itu
- [ ] **Nama + negara di leaderboard** + moderasi kata kasar

### Polesan
- [x] **Model 3D asli** — mobil dari aset user (car pack OBJ + Kenney Racing Kit): roda berputar & belok,
      bot pakai mobil polisi/sipil, tribun/pit/billboard/bendera/tenda/lampu jalan/pylon/pohon dari kit
- [x] **Suara mesin beda per mobil** (pitch per preset) + suara lawan terdekat dengan doppler
- [x] **Foto mode** — dari pause: kamera orbit bebas + unduh PNG
- [x] **Posisi tombol HP bisa digeser** — layout editor di Setelan, tersimpan permanen

---

## 💅 v0.6 — Polesan Tampilan & Gameplay (kandidat berikutnya)

### Tampilan
- [x] **Lampu rem & sein** — taillight menyala terang saat ngerem (bloom sudah siap)
- [x] **Efek kecepatan layar** — vignette + garis kecepatan tipis di tepi layar saat >100 km/h / nitro
- [x] **Countdown lampu F1** — 5 lampu merah padam serentak, bukan angka
- [ ] **Confetti + fireworks** saat menang balapan / rekor baru
- [x] **Livery/warna mobil bisa diganti** di garasi (tint material bodi)
- [x] **Transisi layar** — wipe papan catur antar menu ↔ balapan
- [x] **Preview 3D mobil di garasi** (turntable kecil)

### Gameplay
- [x] **Mini-turbo ala kart** — drift makin lama, lepas rem tangan = boost singkat (mekanik paling nagih)
- [ ] **Rolling start & formation lap** opsional
- [ ] **Bot punya nama & warna konsisten + statistik rival** ("Dika menang 3x lawanmu")
- [ ] **Sektor waktu (S1/S2/S3)** dengan delta per sektor ala F1
- [ ] **Cuaca dinamis** — hujan bisa turun/berhenti di tengah balapan
- [ ] **Mode cermin (mirror)** — sirkuit dibalik, gratis konten 2x

---

## 🎬 v0.7 — Perombakan Grafis & Presentasi

- [x] **Empat dunia berbeda** — medan, langit, vegetasi, kota malam, semuanya prosedural & ter-instancing
- [x] **Render HDR** — pantulan lingkungan, cat clearcoat, bloom, ACES, blur kecepatan
- [x] **Resolusi dinamis** — resolusi turun bertahap saat FPS jatuh, naik lagi saat longgar
- [x] **Kamera kejar baru** mengikuti arah gerak + sapuan pembuka saat lampu start
- [x] **HUD baru** — klasemen langsung dengan selisih, gugus kecepatan/gigi/nitro, pelat nama lawan
- [x] **Garasi 3D** dengan 11 warna cat, **demo balapan** di latar menu, **siaran TV** setelah finis
- [x] **Kokpit baru** — dashboard, setir, speedometer jarum yang hidup, pilar, spion, kap mesin
- [x] **Hasil balapan** menampilkan waktu & selisih, bukan DNF
- [x] **Penyok tanpa sobekan** — bodi terdorong ke dalam di titik benturan
- [x] **Offline sungguhan** — model 3D ikut di-precache; library dipisah dari kode game

## 👑 v0.8 — Alasan Buat Terus Main

- [x] **Mode Kejuaraan** — 5 seri, poin, grid terbalik, kalender, podium + konfeti; musim tersimpan
- [x] **Cuaca dinamis** — cerah / berubah / hujan; aspal basah & kering bertahap, AI ikut menyesuaikan
- [x] **Sirkuit terbalik** — 4 tata letak tambahan dengan rekor & ghost sendiri
- [x] **Waktu sektor** S1/S2/S3 dengan warna ala F1
- [x] **Spion kokpit sungguhan** (kualitas Tinggi)
- [x] **Perayaan** — konfeti & fanfare saat menang atau memecahkan rekor
- [x] **Rekor lawan rival**, gelar juara, dan 2 achievement baru
- [x] Tombol ULANGI memakai pengaturan balapan yang sama

## 🎨 v0.9 — Punya Karakter Sendiri

- [x] **Handling arcade baru** — drift yang bisa ditahan & diatur sudutnya, dorongan saat keluar drift, girboks 6 percepatan, bodi limbung, kamera lebih hidup
- [x] **8 mobil buatan sendiri** lewat kode (5 pemain, 3 lawan) dengan livery, pelat nomor, velg, dan api nitro dari knalpotnya
- [x] **Bangunan buatan sendiri** — tribun, pit, warung kopi, billboard, lampu, umbul-umbul berkibar
- [x] **Aset unduhan dikeluarkan** dari game
- [x] **Identitas UI baru** bergaya spanduk warung: font, warna, ikon, HUD, semua layar menu, tata letak HP tegak & rebah
- [x] **Papan skor global untuk semua sirkuit** — Neon Malam & keempat sirkuit terbalik ikut dilombakan
- [x] **Rekor dimulai dari nol** — fisika berubah, waktu lama tidak sebanding (data lama tidak dihapus)

### Kandidat berikutnya
- [ ] Rekam ulang `public/gameplay.gif` dengan grafis baru
- [x] Elevasi lintasan (tanjakan & turunan) — v1.1

---

## 🚨 v1.0 — Kabur dari Patroli

- [x] **Mode kejar-kejaran** — 5 level siaga selama 2,5 menit; patroli bertambah dari 1 ke 3 unit, makin cepat dan makin sering menyeruduk
- [x] **AI pemburu** (`entities/Patrol.ts`) — membidik posisi buronan ke depan, ikut putar balik, mengepung dari jalur berbeda, mundur kalau terjepit
- [x] **Blokade jalan** — mobil melintang + palang belang yang terpental, selalu ada satu celah; hanya di ruas yang terlihat dari jauh
- [x] **Patroli bisa mogok** karena benturan (gerak lambat + bonus), lalu diganti unit baru
- [x] **Skor = denda rupiah**, dirinci di surat tilang bercap saat selesai; rekor per sirkuit
- [x] **Sirene** — suara meraung/menyalak menurut jarak, kilat di atap, aspal, dan tepi layar

---

## ⛰️ v1.1 — Lintasan Berbukit

- [x] **Tanjakan, turunan, dan puncak bukit** di keempat sirkuit dan versi terbaliknya; beda tinggi 4–13 m
- [x] **Lompatan sungguhan** di Pantai Sunset: hitungan waktu melayang, debu & bunyi pendaratan, bonus nitro, pencapaian baru
- [x] **Satu rumus ketinggian** (`TrackData.surfaceHeight`) untuk aspal, kerb, dinding, medan, dan fisika
- [x] **Dinding dalam tikungan tajam** tidak lagi terlipat dan menjorok ke jalan (`world/edge.ts`)
- [x] **Mobil lebih stabil** — kerucut tidak lagi dianggap tanah oleh roda, senggolan & puncak bukit tidak memutar mobil seperti gasing
- [x] **AI** mengerem sebelum puncak yang menyambung ke tikungan, tidak menyalip di sisi dalam tikungan tajam, mengalah saat mobil depannya tersangkut, mundur dari tembok
- [x] **Kartu sirkuit** memuat siluet bukit dan beda tinggi
- [x] **Musim rekor baru** — waktu di sirkuit datar tidak sebanding (data lama tidak dihapus)

---

## 🚦 v1.2 — Balapan yang Rapi

- [x] **AI membaca lalu lintas** (`entities/traffic.ts`) — jaga jarak rem, hanya pindah ke jalur yang kosong, memberi ruang mobil di samping, sabar kalau tidak muat
- [x] **AI di lompatan** — ancang-ancang ke sisi dalam dan lebih pelan di tikungan pendaratan
- [x] **Reset ke tempat kosong** — berlaku untuk pemain dan AI; dulu bisa muncul di atas mobil lain
- [x] **Start bergulir** — barisan dipandu, lampu merah ditahan sampai mobil terdepan mendekati garis
- [x] **Simulator balapan** (`npm run sim`) — 144 balapan: reset 112 → 2, waktu macet 4,5 → 0,1 detik per balapan, jumlah menyalip tetap

---

## 📻 v1.3 — Lawan yang Punya Karakter

- [x] **Karakter lawan** (`entities/temperament.ts`) — Rio gugup dan melebar kalau ditempel, Sena menutup jalur sekali lalu memberi kesempatan, Dika mengerem telat dan ngotot menyalip
- [x] **Nitro untuk lawan** — diisi dari slipstream seperti pemain, hanya dinyalakan di jalan lurus, dengan api knalpot
- [x] **Radio lawan** — komentar pendek saat disalip, disenggol, ditempel, dan di lap terakhir; bisa dimatikan
- [x] **Kejuaraan** — seri 2 dan 4 memakai start bergulir
- [x] **Balapan hujan diukur** di semua sirkuit; pendaratan lompatan di aspal basah dibuat lebih hati-hati
- [x] **HP tegak** — lampu start tidak lagi menutupi papan klasemen

---

## 🎬 v1.4 — Tayangan Ulang Momen Terbaik

- [x] **Perekam balapan** (`game/replay/Recording.ts`) — posisi semua mobil 30 kali per detik, maksimal 10 menit
- [x] **Penilai momen** — salipan, merebut posisi 1, lompatan, drift, benturan, finis tipis, lolos/tertangkap patroli; paling banyak 4 klip yang beragam
- [x] **Kamera sinematik + gerak lambat** di puncak tiap kejadian, lengkap dengan asap, api nitro, dan suara mesin yang ikut melambat
- [x] **Simpan video** — klip direkam langsung di perangkat (MP4 atau WebM), tidak diunggah ke mana pun
- [x] **Perbaikan posisi balapan** — mobil tidak lagi terbaca mundur satu putaran sesaat di garis finis

---

## 🧠 v1.5 — Lawan yang Ingat

- [x] **Ingatan lawan** (`data/rivalry.ts`) — disalip di lap terakhir atau diseruduk berkali-kali menjadi dendam; menang terus membuat jumawa; kalah terus membuat penasaran; dendam yang dikalahkan dengan bersih berubah jadi respek
- [x] **Mengubah cara mengemudi, bukan kecepatan mobil** — diukur di 480 balapan simulasi: yang dendam menutup jalur 14 kali per balapan (biasanya 6), yang jumawa dua kali lebih sering gugup, laju rata-rata sama
- [x] **Terlihat dan terdengar** — sapaan di grid, ikon di papan klasemen, reaksi di layar hasil, suasana hati di kejuaraan dan Statistik
- [x] **Perbaikan** — posisi pemain terbaca satu putaran lebih maju tepat saat lap baru dimulai, sehingga klip finis tipis tidak pernah muncul

## 📱 v1.6 — Enak di HP

- [x] **Lebih ringan dengan gambar yang sama** — biaya gambar per frame turun 16–31% (diukur di laptop dengan GPU terintegrasi, 1600×900): dunia dipotong per wilayah supaya yang di belakang kamera tidak digambar, bloom dan lensa digabung dalam satu pass, langit dan tanah digambar terakhir. Selisih gambar paling besar 1 dari 255 per piksel
- [x] **Pengatur kualitas lebih cerdas** — ketajaman dikembalikan kalau menurunkannya tidak menaikkan FPS (HP mode hemat baterai yang dibatasi 30 FPS)
- [x] **Setir miring baru** (`ui/controls/TiltSteering.ts`) — dihitung dari arah gravitasi, jadi benar di kedua arah landscape dan tidak peduli HP dipegang tegak atau rebah; titik lurus menyesuaikan diri selama hitung mundur; kepekaan bisa diatur
- [x] **Tombol yang memaafkan jempol** (`ui/controls/TouchControls.ts`) — daerah tekan lebih luas dari gambarnya, gas tetap tertahan saat jempol meluncur ke drift atau nitro, joystick muncul di bawah jempol, gas otomatis, ukuran bisa diatur
- [x] **Layar penuh landscape** — sejak ketukan pertama, termasuk di menu; ajakan memutar HP kalau layarnya tegak
- [ ] Belum diuji di HP sungguhan
- [ ] Kandidat berikutnya: bukit di editor sirkuit

---

**Status:** v1.6 ✅. Riwayat sebelumnya ada di log git.
