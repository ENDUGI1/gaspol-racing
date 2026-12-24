import * as THREE from 'three';
import { TrackData, TRACK_SAMPLES as N, UP } from './TrackData';

const wrap = (i: number) => ((i % N) + N) % N;

/** Vektor satuan ke kiri lintasan di sampel i. */
export function leftAt(track: TrackData, i: number): THREE.Vector3 {
  return new THREE.Vector3().crossVectors(UP, track.tangents[wrap(i)]).normalize();
}

/** Titik di sisi lintasan: offset + = kiri. */
export function pointBeside(track: TrackData, i: number, offset: number): THREE.Vector3 {
  return track.samples[wrap(i)].clone().addScaledVector(leftAt(track, i), offset);
}

/** Seperti `pointBeside`, tapi tingginya persis di permukaan jalan. */
export function surfacePoint(track: TrackData, i: number, offset: number): THREE.Vector3 {
  const p = pointBeside(track, i, offset);
  p.y = track.surfaceHeight(p.x, p.z, wrap(i));
  return p;
}

/** Lipatan hanya dicari di sekitar titiknya sendiri; ruas lain yang kebetulan dekat bukan lipatan. */
const FOLD_WINDOW = 40;
const FOLD_TOLERANCE = 0.02;
/** Sedekat ini dari garis tengah tidak ada tikungan yang cukup tajam untuk melipat. */
const ALWAYS_SMOOTH_M = 3;

const cache = new WeakMap<TrackData, Map<number, THREE.Vector3[]>>();

/**
 * Titik di garis sejajar lintasan, sudah dirapikan. Di sisi dalam hairpin yang jari-jarinya lebih
 * kecil dari `offset`, garis sejajar mentah melipat melewati dirinya sendiri (dinding menjulur ke
 * aspal); di sini lipatan itu diciutkan menjadi satu titik sudut.
 */
export function edgePoint(track: TrackData, i: number, offset: number): THREE.Vector3 {
  let lines = cache.get(track);
  if (!lines) cache.set(track, (lines = new Map()));
  let line = lines.get(offset);
  if (!line) lines.set(offset, (line = trimmedLine(track, offset)));
  return line[wrap(i)];
}

function trimmedLine(track: TrackData, offset: number): THREE.Vector3[] {
  const line = Array.from({ length: N }, (_, i) => pointBeside(track, i, offset));
  const folded = line.map((p, i) => Math.abs(offset) > ALWAYS_SMOOTH_M && isFolded(track, p, i, Math.abs(offset)));
  const start = folded.indexOf(false);
  for (let k = 1; start >= 0 && k < N; k++) {
    if (!folded[wrap(start + k)]) continue;
    const before = start + k - 1;
    while (folded[wrap(start + k)]) k++;
    const corner = line[wrap(before)].clone().lerp(line[wrap(start + k)], 0.5);
    for (let i = before + 1; i < start + k; i++) line[wrap(i)].copy(corner);
  }
  line.forEach((p, i) => { p.y = track.surfaceHeight(p.x, p.z, i); });
  return line;
}

/** Titik yang lebih dekat ke bagian lain tikungan daripada ke sampelnya sendiri = sudah terlipat. */
function isFolded(track: TrackData, p: THREE.Vector3, i: number, reach: number): boolean {
  const limit = (reach - FOLD_TOLERANCE) ** 2;
  for (let k = -FOLD_WINDOW; k <= FOLD_WINDOW; k++) {
    const s = track.samples[wrap(i + k)];
    if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 < limit) return true;
  }
  return false;
}
