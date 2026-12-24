import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { trafficCone } from './structures/plans';
import { AD_ROWS, adAtlasTexture, CHEVRON_ROW } from './textures';
import { TrackData, TRACK_SAMPLES as N, UP } from './TrackData';

export interface Cone { body: RAPIER.RigidBody; mesh: THREE.Object3D; home: THREE.Vector3 }

/** Ramp lompatan (statis) melintang di aspal */
export function buildRamps(track: TrackData, world: RAPIER.World, scene: THREE.Scene) {
  for (const frac of track.def.rampsAt ?? []) {
    const idx = Math.floor(frac * N);
    const p = track.samples[idx];
    const tan = track.tangents[idx];
    const yaw = Math.atan2(tan.x, tan.z);
    const tilt = 0.15 + Math.atan(track.slopes[idx]); // ~8.5 derajat dari permukaan jalan

    const q = new THREE.Quaternion()
      .setFromAxisAngle(UP, yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tilt));
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(track.halfWidth * 0.5, 0.15, 3)
        .setTranslation(p.x, p.y + 0.35, p.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.8),
      body
    );
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(track.halfWidth, 0.3, 6),
      new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.6 })
    );
    mesh.add(rampChevrons(track.halfWidth));
    mesh.position.set(p.x, p.y + 0.35, p.z);
    mesh.quaternion.copy(q);
    mesh.castShadow = true;
    scene.add(mesh);
  }
}

/** Kerucut lalu lintas — dynamic body, bisa terpental */
export function buildCones(track: TrackData, world: RAPIER.World, scene: THREE.Scene): Cone[] {
  const cones: Cone[] = [];
  const geometry = mergeGeometries(trafficCone());
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const left = new THREE.Vector3();
  for (const frac of track.def.conesAt ?? []) {
    const idx = Math.floor(frac * N);
    const p = track.samples[idx];
    left.crossVectors(UP, track.tangents[idx]).normalize();
    for (let k = -1; k <= 1; k++) {
      const pos = p.clone().add(left.clone().multiplyScalar(k * track.halfWidth * 0.5));
      // Silinder (bukan cone) + CCD: stabil ditabrak & tidak "tembus" saat mobil kencang
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(pos.x, pos.y + 0.4, pos.z)
          .setLinearDamping(1.2)
          .setAngularDamping(1.6)
          .setCcdEnabled(true)
      );
      world.createCollider(
        // Rebah pun (diameter 0.24) muat di kolong mobil, jadi tidak pernah mengganjal
        RAPIER.ColliderDesc.cylinder(0.32, 0.12).setDensity(6).setFriction(0.8).setRestitution(0.1),
        body
      );

      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      scene.add(mesh);
      cones.push({ body, mesh, home: new THREE.Vector3(pos.x, pos.y + 0.4, pos.z) });
    }
  }
  return cones;
}

/** Panah merah-putih di muka ramp, menunjuk ke arah lompatan. */
function rampChevrons(width: number): THREE.Mesh {
  const strips = [-1.9, 0, 1.9].map((z) => {
    // u (arah panah di atlas) dibaringkan ke +Z, arah laju; satu panah membentang selebar ramp
    const strip = new THREE.PlaneGeometry(1.5, width * 0.92).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2);
    const uv = strip.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.125, 1 - (CHEVRON_ROW + 1 - uv.getY(i)) / AD_ROWS);
    return strip.translate(0, 0.156, z);
  });
  return new THREE.Mesh(mergeGeometries(strips), new THREE.MeshStandardMaterial({ map: adAtlasTexture(), roughness: 0.55 }));
}
