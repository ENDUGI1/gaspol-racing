import * as THREE from 'three';
import { mulberry32 } from '../rng';
import { pointBeside } from '../edge';
import { adAtlasTexture, checkerTexture, posterTexture } from '../textures';
import { TRACK_SAMPLES as N, type TrackData } from '../TrackData';
import { propSpotSafe, WALL_GAP, yawToward } from '../trackside';
import { BuildSite, type Blueprint, type Placement } from './Blueprint';
import { flagMaterial, pennantGeometry } from './flags';
import { billboard, grandstand, pitBuilding, pole, warung } from './plans';

const PENNANT_COLORS = [0xe23a2c, 0xffc21a, 0x14915a, 0x2f7fe0, 0xff4f9a];

interface Lot { at: number; offset: number; radius: number; margin: number }

/** Bangunan di sekitar sirkuit: tribun, pit, reklame, warung kopi, dan bendera. Semuanya dirakit dari kode. */
export function buildStructures(track: TrackData, scene: THREE.Scene): void {
  const night = !!track.def.theme.night;
  const hw = track.halfWidth;
  const site = new BuildSite();

  const build = (plan: Blueprint, lot: Lot): THREE.Vector3[] | null => {
    const spot = claim(track, lot);
    return spot && site.place(plan, spot);
  };

  [grandstand(13, true), grandstand(12, false), grandstand(12, false)].forEach((plan, i) => {
    const at = 10 + i * 14;
    const seats = build(plan, { at, offset: hw + 11, radius: 9, margin: 7 });
    if (!seats) return;
    if (i === 0) track.grandstandPos.copy(pointBeside(track, at, hw + 11));
    const yaw = yawToward(pointBeside(track, at, hw + 11), track.samples[at]);
    track.standSeats.push(...seats.map((pos) => ({ pos, yaw })));
  });

  build(pitBuilding(), { at: N - 12, offset: -hw - 12, radius: 11, margin: 7 });
  [0.25, 0.55, 0.8].forEach((lap, i) => build(billboard(i % 2 ? 1 : 0), { at: Math.floor(lap * N), offset: -hw - 8, radius: 5, margin: 3 }));
  for (const lap of [0.14, 0.45, 0.7]) build(warung(), { at: Math.floor(lap * N), offset: hw + 7.5, radius: 6, margin: 3.5 });

  raiseFlags(track, scene, site);

  const ads = adAtlasTexture();
  const posters = posterTexture();
  const lit = (map: THREE.Texture) => new THREE.MeshStandardMaterial({
    map, roughness: 0.6, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: night ? 0.75 : 0.06,
  });
  site.finish(scene, {
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1, 1, 1).multiplyScalar(night ? 3 : 1) }),
    sign: lit(ads),
    poster: lit(posters),
  });
}

/** Pesan kapling: null kalau terlalu dekat bagian lintasan lain atau sudah ditempati. */
function claim(track: TrackData, { at, offset, radius, margin }: Lot): Placement | null {
  const pos = pointBeside(track, at, offset);
  if (!propSpotSafe(track, pos, at, margin) || track.isOccupied(pos.x, pos.z)) return null;
  track.occupied.push({ x: pos.x, y: pos.y, z: pos.z, r: radius });
  return { pos, yaw: yawToward(pos, track.samples[at % N]) };
}

/** Bendera papan catur di garis finis + deretan umbul-umbul di lurusan start. */
function raiseFlags(track: TrackData, scene: THREE.Scene, site: BuildSite): void {
  const finish = [1, -1].map((side) => pointBeside(track, 0, side * (track.halfWidth + WALL_GAP + 0.9)));
  const checker = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1.7, 1.1, 10, 4).translate(0.88, 0, 0), flagMaterial(checkerTexture()), finish.length
  );
  const m = new THREE.Matrix4();
  finish.forEach((pos, i) => {
    site.place(pole(5.4), { pos, yaw: 0 });
    checker.setMatrixAt(i, m.makeRotationY(track.startYaw + (i ? Math.PI / 2 : -Math.PI / 2)).setPosition(pos.x, pos.y + 4.75, pos.z));
  });

  const rng = mulberry32(77);
  const spots: THREE.Vector3[] = [];
  for (let i = -42; i <= 62; i += 8) {
    if (Math.abs(i) < 5) continue;
    for (const side of [1, -1]) {
      const pos = pointBeside(track, i, side * (track.halfWidth + WALL_GAP + 0.95));
      if (propSpotSafe(track, pos, i)) spots.push(pos);
    }
  }
  const pennants = new THREE.InstancedMesh(pennantGeometry(), flagMaterial(), spots.length);
  spots.forEach((pos, i) => {
    site.place(pole(4.9, 0xd8c9a0), { pos, yaw: 0 });
    pennants.setMatrixAt(i, m.makeRotationY(track.startYaw + Math.PI / 2 + (rng() - 0.5) * 0.4).setPosition(pos));
    pennants.setColorAt(i, new THREE.Color(PENNANT_COLORS[i % PENNANT_COLORS.length]));
  });
  for (const flags of [checker, pennants]) {
    flags.computeBoundingSphere();
    flags.castShadow = true;
    scene.add(flags);
  }
}
