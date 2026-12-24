import * as THREE from 'three';
import { edgePoint, leftAt, surfacePoint } from './edge';
import { TrackData, TRACK_SAMPLES as N } from './TrackData';

const wrap = (i: number) => ((i % N) + N) % N;

interface RibbonOptions {
  halfWidth: number;
  y: number;
  /** Geser dari garis tengah (m, + = kiri); fungsi untuk offset yang berubah sepanjang lintasan. */
  offset?: number | ((i: number) => number);
  from?: number;
  to?: number;
  /** Panjang satu ulangan tekstur (m). */
  uvLength?: number;
  /** Tekstur berulang juga melintang (petak persegi), bukan ditarik selebar pita. */
  tiled?: boolean;
}

/** Arah tegak lurus permukaan jalan di sampel i. */
export function roadNormal(track: TrackData, i: number): THREE.Vector3 {
  return track.tangents[wrap(i)].clone().multiplyScalar(-track.slopes[wrap(i)]).setY(1).normalize();
}

/** Lebar satu lajur segitiga (m). Di tanjakan yang menikung, pita selebar jalan harus dipecah supaya lapisannya tidak saling tembus. */
const COLUMN_M = 1.25;

/** Pita mengikuti permukaan lintasan (jalan, garis, kerb). U melintang, V memanjang. */
export function roadRibbon(track: TrackData, o: RibbonOptions): THREE.BufferGeometry {
  const from = o.from ?? 0;
  const to = o.to ?? N;
  const uvLength = o.uvLength ?? 8;
  const repeats = Math.max(1, Math.round(track.lapLength / uvLength));
  const across = o.tiled ? (o.halfWidth * 2) / uvLength : 1;
  const columns = track.hilly ? Math.max(1, Math.ceil((o.halfWidth * 2) / COLUMN_M)) : 1;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = from; i <= to; i++) {
    // Offset yang berubah-ubah tidak punya satu garis sejajar yang bisa dirapikan
    const [offset, place] = typeof o.offset === 'function' ? [o.offset(wrap(i)), surfacePoint] : [o.offset ?? 0, edgePoint];
    const n = roadNormal(track, i);
    const v = (i / N) * repeats;
    for (let c = 0; c <= columns; c++) {
      const k = c / columns; // 0 = tepi kiri, 1 = tepi kanan
      const p = place(track, i, offset + o.halfWidth * (1 - 2 * k));
      position.push(p.x, p.y + o.y, p.z);
      normal.push(n.x, n.y, n.z);
      uv.push(across * k, v);
      if (c === columns || i === to) continue;
      const a = (i - from) * (columns + 1) + c;
      const b = a + columns + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return buildGeometry(position, normal, uv, index);
}

interface StripOptions {
  offset: number;
  y0: number;
  y1: number;
  from: number;
  to: number;
  /** [u kiri, u kanan] dilihat dari jalan, [v bawah, v atas]. */
  u?: [number, number];
  v?: [number, number];
  /** U selalu searah laju mobil (untuk panah), bukan searah baca. */
  alongTravel?: boolean;
}

/** Pita tegak yang menghadap ke jalan (papan sponsor, pagar). */
export function wallStrip(track: TrackData, o: StripOptions): THREE.BufferGeometry {
  const leftSide = o.offset > 0;
  const [u0, u1] = o.u ?? [0, 1];
  const [v0, v1] = o.v ?? [0, 1];
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = o.from; i <= o.to; i++) {
    const p = edgePoint(track, i, o.offset);
    const n = leftAt(track, i).multiplyScalar(leftSide ? -1 : 1);
    position.push(p.x, p.y + o.y0, p.z, p.x, p.y + o.y1, p.z);
    normal.push(n.x, 0, n.z, n.x, 0, n.z);
    const k = (i - o.from) / (o.to - o.from);
    const u = leftSide || o.alongTravel ? u0 + (u1 - u0) * k : u1 + (u0 - u1) * k;
    uv.push(u, v0, u, v1);
    if (i < o.to) {
      const a = (i - o.from) * 2;
      if (leftSide) index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      else index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  return buildGeometry(position, normal, uv, index);
}

function buildGeometry(position: number[], normal: number[], uv: number[], index: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

/** Baringkan geometri datar (y = tinggi di atas aspal) mengikuti naik-turunnya jalan. */
export function drape(track: TrackData, geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!track.hilly) return geo;
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + track.roadHeightAt(pos.getX(i), pos.getZ(i)));
  return geo;
}

/** Isi seluruh geometri dengan satu warna vertex (supaya bisa digabung jadi satu mesh). */
export function tint(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const n = geo.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}
