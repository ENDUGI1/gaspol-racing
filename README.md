# 🏁 Gaspol Racing

Game balap mobil 3D yang jalan langsung di browser — bisa dimainkan di **desktop maupun HP** tanpa install apa pun.

## Fitur

- 🏎️ Fisika mobil sungguhan (raycast vehicle: suspensi, penggerak roda belakang, rem tangan)
- 🛣️ Sirkuit ala GP dengan trek lurus, tikungan cepat, dan hairpin
- 🧱 Dinding pembatas merah-putih di sepanjang lintasan
- 🌿 Keluar ke rumput? Mobil melambat — jaga racing line!
- ⏱️ Lap timer dengan checkpoint anti-curang (waktu berjalan, lap terakhir, lap terbaik)
- 🔊 Suara mesin dan musik latar (disintesis WebAudio, tanpa file aset)
- 📱 Kontrol otomatis menyesuaikan: keyboard di desktop, tombol sentuh di HP

## Kontrol

| Aksi | Desktop | HP |
|---|---|---|
| Gas | `W` / `↑` | tombol ▲ |
| Rem / mundur | `S` / `↓` | tombol ⏹ |
| Belok | `A`/`D` / `←`/`→` | tombol ◀ ▶ |
| Rem tangan | `Spasi` | — |
| Reset mobil | `R` | tombol ⟲ |

## Tech Stack

- [Three.js](https://threejs.org/) — rendering 3D
- [Rapier](https://rapier.rs/) — physics engine (WASM)
- [Vite](https://vitejs.dev/) + TypeScript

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
