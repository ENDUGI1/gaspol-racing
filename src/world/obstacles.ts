import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { fitScale, kitModel } from './models';
import { TrackData, TRACK_SAMPLES as N, UP } from './TrackData';

export interface Cone { body: RAPIER.RigidBody; mesh: THREE.Object3D; home: THREE.Vector3 }

/** Ramp lompatan (statis) melintang di aspal */
export function buildRamps(track: TrackData, world: RAPIER.World, scene: THREE.Scene) {
  for (const frac of track.def.rampsAt ?? []) {
    const idx = Math.floor(frac * N);
    const p = track.samples[idx];
    const tan = track.tangents[idx];
    const yaw = Math.atan2(tan.x, tan.z);
    const tilt = 0.2; // ~11.5 derajat

    const q = new THREE.Quaternion()
      .setFromAxisAngle(UP, yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tilt));
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(track.halfWidth * 0.5, 0.15, 3)
        .setTranslation(p.x, 0.35, p.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.8),
      body
    );
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(track.halfWidth, 0.3, 6),
      new THREE.MeshStandardMaterial({ color: 0xffb703, roughness: 0.6 })
    );
    mesh.position.set(p.x, 0.35, p.z);
    mesh.quaternion.copy(q);
    mesh.castShadow = true;
    scene.add(mesh);
  }
}

/** Kerucut lalu lintas — dynamic body, bisa terpental */
export function buildCones(track: TrackData, world: RAPIER.World, scene: THREE.Scene): Cone[] {
  const cones: Cone[] = [];
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff7b00 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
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
          .setTranslation(pos.x, 0.4, pos.z)
          .setLinearDamping(1.2)
          .setAngularDamping(1.6)
          .setCcdEnabled(true)
      );
      world.createCollider(
        RAPIER.ColliderDesc.cylinder(0.32, 0.18).setDensity(6).setFriction(0.8).setRestitution(0.1),
        body
      );

      const g = new THREE.Group();
      const pylon = kitModel('pylon');
      if (pylon) {
        const inst = pylon.clone();
        const s = fitScale(pylon, 0.85, 'y');
        inst.scale.setScalar(s);
        // pusat collider cone kira-kira setengah tinggi — turunkan visual
        inst.position.y = -0.4;
        g.add(inst);
      } else {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 10), coneMat);
        cone.castShadow = true;
        const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.15, 10), stripeMat);
        stripe.position.y = 0.05;
        g.add(cone, stripe);
      }
      scene.add(g);
      cones.push({ body, mesh: g, home: new THREE.Vector3(pos.x, 0.4, pos.z) });
    }
  }
  return cones;
}
