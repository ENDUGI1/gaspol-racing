import * as THREE from 'three';
import { block, PartBin, type Role } from './surface';

export type RimStyle = 'split' | 'mesh' | 'dish' | 'steel' | 'aero';

export interface WheelSpec { radius: number; width: number; rim: RimStyle }

/** Roda menghadap +X: ban berbahu bulat, velg sesuai gaya, dan cakram rem. */
export function buildWheel({ radius, width, rim }: WheelSpec): Map<Role, THREE.BufferGeometry> {
  const bin = new PartBin();
  const half = width / 2;
  const rimRadius = radius * (rim === 'steel' ? 0.6 : 0.7);
  const profile = ([
    [rimRadius, -half * 0.86], [radius * 0.9, -half], [radius * 0.985, -half * 0.8], [radius, -half * 0.55],
    [radius, half * 0.55], [radius * 0.985, half * 0.8], [radius * 0.9, half], [rimRadius, half * 0.86],
  ] as const).map(([r, x]) => new THREE.Vector2(r, x));
  bin.add('rubber', new THREE.LatheGeometry(profile, 30).rotateZ(-Math.PI / 2));

  const face = half * 0.8;
  const barrel = new THREE.CylinderGeometry(rimRadius, rimRadius * 0.94, width * 0.86, 28, 1, true).rotateZ(-Math.PI / 2);
  bin.add('trim', barrel);
  bin.add('trim', new THREE.CircleGeometry(rimRadius * 0.96, 28).rotateY(Math.PI / 2).translate(half * 0.1, 0, 0));
  bin.add('alloy', new THREE.TorusGeometry(rimRadius * 0.98, radius * 0.035, 6, 30).rotateY(Math.PI / 2).translate(face, 0, 0));
  if (rim !== 'aero') bin.add('caliper', new THREE.CylinderGeometry(rimRadius * 0.62, rimRadius * 0.62, 0.02, 22).rotateZ(Math.PI / 2).translate(half * 0.2, 0, 0));
  addSpokes(bin, rim, rimRadius, face);
  bin.add('alloy', new THREE.CylinderGeometry(rimRadius * 0.17, rimRadius * 0.2, 0.05, 14).rotateZ(-Math.PI / 2).translate(face - 0.02, 0, 0));
  return bin.build();
}

function addSpokes(bin: PartBin, style: RimStyle, r: number, face: number): void {
  const spoke = (angle: number, w: number, skew: number, inset = 0) => {
    const bar = block([0.035, r * 0.86, w], [face - 0.03 - inset, r * 0.53, 0], [skew, 0, 0.07]);
    bin.add('alloy', bar.rotateX(angle));
  };
  const ring = (count: number, draw: (angle: number) => void) => {
    for (let i = 0; i < count; i++) draw((i / count) * Math.PI * 2);
  };
  switch (style) {
    case 'split':
      ring(5, (a) => { spoke(a - 0.13, 0.03, 0.1); spoke(a + 0.13, 0.03, -0.1); });
      break;
    case 'mesh':
      ring(9, (a) => { spoke(a, 0.018, 0.3); spoke(a, 0.018, -0.3); });
      break;
    case 'dish':
      ring(6, (a) => spoke(a, 0.075, 0, 0.05));
      break;
    case 'steel':
      ring(8, (a) => spoke(a, 0.06, 0));
      bin.add('alloy', new THREE.TorusGeometry(r * 0.55, 0.025, 6, 20).rotateY(Math.PI / 2).translate(face - 0.02, 0, 0));
      break;
    case 'aero':
      ring(10, (a) => spoke(a, 0.022, 0.12, 0.02));
      bin.add('accent', new THREE.TorusGeometry(r * 1.12, 0.012, 4, 32).rotateY(Math.PI / 2).translate(face + 0.02, 0, 0));
  }
}
