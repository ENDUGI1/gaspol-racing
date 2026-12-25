import * as THREE from 'three';
import { heightProfile } from './elevation';
import { TRACKS, type TrackDef } from './tracks';

/** Jumlah titik sampel sepanjang lintasan. */
export const TRACK_SAMPLES = 512;
export const UP = new THREE.Vector3(0, 1, 0);
const N = TRACK_SAMPLES;
/** Sampel ke depan & belakang yang ikut menentukan tinggi permukaan (~45 m). */
const SURFACE_WINDOW = 40;
const SURFACE_SOFTNESS_M = 2.5;
/** Selepas ramp mobil melayang lurus lalu mendarat miring: sejauh ini tikungan harus diambil lebih pelan. */
const FLIGHT_M = 60;
const FLIGHT_CONTROL = 0.72;
/** Dipakai ulang: dipanggil puluhan ribu kali saat sirkuit dibangun. */
const gaps = new Float64Array(SURFACE_WINDOW * 2 + 1);

export class TrackData {
  samples: THREE.Vector3[] = [];
  /** Arah laju, selalu mendatar; kemiringannya ada di `slopes`. */
  tangents: THREE.Vector3[] = [];
  /** Kemiringan jalan searah lintasan (m naik per m maju). */
  slopes: number[] = [];
  /** Kelengkungan tegak (1/m): + = puncak, - = lembah. */
  crests: number[] = [];
  /** Bagian cengkeraman menikung yang bisa diandalkan (1 = penuh); berkurang di ruas lompatan. */
  control: number[] = new Array(N).fill(1);
  startPos: THREE.Vector3;
  startYaw: number;
  lapLength = 0;
  def: TrackDef;
  grandstandPos = new THREE.Vector3(9999, 0, 9999); // untuk trigger sorak (jauh = tidak ada tribun)
  /** Titik duduk penonton di tribun (diisi saat tribun dibangun). */
  standSeats: { pos: THREE.Vector3; yaw: number }[] = [];
  /** Lingkaran yang sudah dipakai bangunan; vegetasi, kota & penonton menghindarinya. */
  occupied: { x: number; y: number; z: number; r: number }[] = [];

  /** Cengkeraman aspal saat ini; turun saat hujan. */
  grip: number;

  constructor(def: TrackDef) {
    this.def = def;
    this.grip = def.theme.gripMul;
    const curve = new THREE.CatmullRomCurve3(
      def.points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      'centripetal'
    );
    const pts = curve.getSpacedPoints(N);
    pts.pop(); // titik terakhir == titik pertama
    this.samples = pts;
    for (let i = 0; i < N; i++) {
      const prev = this.samples[(i - 1 + N) % N];
      const next = this.samples[(i + 1) % N];
      this.tangents.push(next.clone().sub(prev).normalize());
      this.lapLength += this.samples[i].distanceTo(this.samples[(i + 1) % N]);
    }
    // Tinggi dipasang terakhir: panjang lap & arah tetap dihitung dari denah datarnya
    const profile = heightProfile(def.heights ?? [], N, this.lapLength / N);
    this.slopes = profile.slopes;
    this.crests = profile.crests;
    this.samples.forEach((s, i) => { s.y = profile.heights[i]; });

    for (const at of def.rampsAt ?? []) {
      const reach = Math.round((FLIGHT_M / this.lapLength) * N);
      for (let k = 0; k < reach; k++) this.control[(Math.round(at * N) + k) % N] = FLIGHT_CONTROL;
    }

    const si = N - 6;
    const tan = this.tangents[si];
    this.startPos = this.samples[si].clone().add(new THREE.Vector3(0, 0.8, 0));
    this.startYaw = Math.atan2(tan.x, tan.z);
  }

  get halfWidth() { return this.def.halfWidth; }
  /** Punya tanjakan? Sirkuit buatan pemain selalu datar. */
  get hilly(): boolean { return (this.def.heights?.length ?? 0) > 0; }
  /** Selisih titik tertinggi & terendah (m). */
  get climb(): number {
    const ys = this.samples.map((s) => s.y);
    return Math.max(...ys) - Math.min(...ys);
  }

  /** Tinggi permukaan jalan (diteruskan ke samping sampai luar dinding) di titik ini. */
  roadHeightAt(x: number, z: number): number {
    if (!this.hilly) return 0;
    return this.surfaceHeight(x, z, this.nearestIndex(new THREE.Vector3(x, 0, z)));
  }

  /**
   * Seperti `roadHeightAt` untuk titik yang diketahui berada di sekitar sampel `near`.
   * Rata-rata sampel sekitar, berbobot jarak: di sisi dalam hairpin, tempat beberapa bagian jalan
   * dengan tinggi berbeda sama dekatnya, permukaannya tetap mulus dan tidak patah.
   */
  surfaceHeight(x: number, z: number, near: number): number {
    if (!this.hilly) return 0;
    const first = near - SURFACE_WINDOW + N;
    let closest = Infinity;
    for (let k = 0; k < gaps.length; k++) {
      const s = this.samples[(first + k) % N];
      const gap = (x - s.x) ** 2 + (z - s.z) ** 2;
      gaps[k] = gap;
      if (gap < closest) closest = gap;
    }
    const softness = SURFACE_SOFTNESS_M ** 2;
    let sum = 0;
    let weight = 0;
    for (let k = 0; k < gaps.length; k++) {
      const farther = (gaps[k] - closest) / softness;
      if (farther > 6) continue; // bobotnya sudah tak berarti
      const w = Math.exp(-farther);
      sum += w * this.samples[(first + k) % N].y;
      weight += w;
    }
    return sum / weight;
  }

  nearestIndex(pos: THREE.Vector3): number {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < N; i++) {
      const s = this.samples[i];
      const dx = pos.x - s.x;
      const dz = pos.z - s.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  distToCenter(pos: THREE.Vector3): number {
    const s = this.samples[this.nearestIndex(pos)];
    return Math.hypot(pos.x - s.x, pos.z - s.z);
  }

  isOccupied(x: number, z: number, margin = 0): boolean {
    return this.occupied.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + margin);
  }

  /** Kemajuan sepanjang lintasan, 0..1 (garis finish di 0) */
  progressOf(pos: THREE.Vector3): number {
    return this.nearestIndex(pos) / N;
  }

  isOnRoad(pos: THREE.Vector3): boolean {
    return this.distToCenter(pos) <= this.halfWidth + 0.3;
  }

  /** Kelengkungan di sampel i (radian selisih arah dalam ±4 sampel) */
  curvatureAt(i: number): number {
    const a = this.tangents[(i - 4 + N) % N];
    const b = this.tangents[(i + 4) % N];
    const cross = a.z * b.x - a.x * b.z;
    const dot = a.x * b.x + a.z * b.z;
    return Math.atan2(cross, dot); // >0 belok kiri
  }

  /** Jalur grid (m dari garis tengah, + = kiri): berselang-seling dua kolom. */
  gridLane(slot: number): number {
    return (slot % 2 === 0 ? 1 : -1) * this.halfWidth * 0.4;
  }

  /**
   * Titik spawn grid balapan: slot 0 = terdepan.
   * @param runUp jarak tambahan di belakang garis start (m), untuk start bergulir
   */
  gridSlot(slot: number, runUp = 0): { pos: THREE.Vector3; yaw: number } {
    const idx = (N - 8 - slot * 5 - Math.round((runUp / this.lapLength) * N) + N) % N;
    const s = this.samples[idx];
    const tan = this.tangents[idx];
    const left = new THREE.Vector3().crossVectors(UP, tan).normalize();
    return {
      pos: s.clone().add(left.multiplyScalar(this.gridLane(slot))).add(new THREE.Vector3(0, 0.8, 0)),
      yaw: Math.atan2(tan.x, tan.z),
    };
  }
}

/**
 * Cek apakah lintasan "menabrak dirinya sendiri": dua bagian trek yang bukan
 * tetangga terlalu berdekatan sehingga dinding pembatas saling menutup jalur.
 */
export function trackSelfTooClose(points: [number, number][], halfWidth: number): boolean {
  if (points.length < 3) return false;
  const td = new TrackData({
    id: '_check', name: '_check', halfWidth, points,
    theme: TRACKS[0].theme,
  });
  const s = td.samples;
  const n = s.length;
  const minDist = (halfWidth + 2.5) * 2 + 1; // dua dinding + margin
  const minDistSq = minDist * minDist;
  const skip = 42; // abaikan tetangga di sepanjang kurva
  for (let i = 0; i < n; i += 2) {
    for (let j = i + skip; j < n; j += 2) {
      const wrapGap = Math.min(j - i, n - (j - i));
      if (wrapGap < skip) continue;
      const dx = s[i].x - s[j].x;
      const dz = s[i].z - s[j].z;
      if (dx * dx + dz * dz < minDistSq) return true;
    }
  }
  return false;
}

// Cache TrackData per definisi (untuk menu/medali tanpa membangun scene)
const trackDataCache = new Map<string, TrackData>();
export function trackDataOf(def: TrackDef): TrackData {
  let td = trackDataCache.get(def.id);
  if (!td) {
    td = new TrackData(def);
    trackDataCache.set(def.id, td);
  }
  return td;
}
