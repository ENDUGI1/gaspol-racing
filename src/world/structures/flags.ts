import * as THREE from 'three';
import { worldTime } from '../worldClock';

/** Umbul-umbul: kain tinggi yang meruncing ke atas, dengan pita krem di kaki dan pundaknya. */
export function pennantGeometry(): THREE.BufferGeometry {
  const height = 3.9;
  const geometry = new THREE.PlaneGeometry(1, height, 6, 14).translate(0.5, height / 2 + 0.85, 0);
  const position = geometry.getAttribute('position');
  const color = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const t = (position.getY(i) - 0.85) / height;
    position.setX(i, position.getX(i) * (t < 0.55 ? 0.85 : 0.85 * Math.sqrt(Math.max(0.02, 1 - ((t - 0.55) / 0.46) ** 2))) + 0.04);
    const cream = t < 0.1 || (t > 0.5 && t < 0.58);
    // Dikalikan warna instance: krem dibuat dengan nilai > 1 supaya tetap terang di kain gelap
    color.fill(cream ? 1.9 : 1, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Kain yang berkibar ditiup angin; sisi x = 0 terikat di tiang. */
export function flagMaterial(map?: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map: map ?? null, vertexColors: !map, side: THREE.DoubleSide, roughness: 0.85 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = worldTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float gust = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
        float loose = smoothstep(0.0, 1.0, position.x);
        transformed.z += sin(uTime * 5.0 - position.x * 4.5 + position.y * 0.8 + gust) * 0.16 * loose;
        transformed.x -= (0.5 + 0.5 * sin(uTime * 1.3 + gust)) * 0.12 * loose;`);
  };
  mat.customProgramCacheKey = () => (map ? 'flag-map' : 'flag');
  return mat;
}
