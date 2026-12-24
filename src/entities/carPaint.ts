import * as THREE from 'three';
import { settings } from '../data/settings';

/** Nama material di file model yang merupakan cat bodi, dengan pengali kecerahannya. */
const PAINT_SHADE: Record<string, number> = {
  Orange: 1, DarkOrange: 0.55, White: 1, Yellow: 1, Blue: 1, LightBlue: 1, red: 1,
};

/** Warna yang ditawarkan di garasi. */
export const PAINT_SWATCHES = [
  0xd01f1f, 0xff6a13, 0xf5b800, 0x1f9d55, 0x0fa3b1, 0x1f57d6, 0x6b2fb8, 0xe0447c, 0xf2f2ee, 0x8b939c, 0x14161a,
] as const;

const TAIL_IDLE = 0.5;
const TAIL_BRAKE = 7;

/** Material yang berubah-ubah saat mobil dipakai. */
export interface CarFinish {
  setPaint(color: number): void;
  /** 0 = lampu belakang biasa, 1 = injak rem penuh. */
  setBrake(amount: number): void;
  setNight(on: boolean): void;
}

const shared = new Map<string, THREE.MeshStandardMaterial>();

function sharedMaterial(name: string, params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  let mat = shared.get(name);
  if (!mat) {
    mat = tameGlint(new THREE.MeshStandardMaterial(params));
    mat.name = name;
    shared.set(name, mat);
  }
  return mat;
}

/** Batasi kilau matahari di panel datar; tanpa ini satu poligon bisa membutakan layar lewat bloom. */
function tameGlint<T extends THREE.MeshStandardMaterial>(mat: T): T {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(1.2));
      #ifdef USE_CLEARCOAT
        clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(1.8));
      #endif`);
  };
  mat.customProgramCacheKey = () => 'tame-glint';
  return mat;
}

/** Cat mobil: lapisan clearcoat di kualitas tinggi, standar biasa di kualitas rendah. */
function paintMaterial(): THREE.MeshStandardMaterial {
  if (settings.quality !== 'high') return new THREE.MeshStandardMaterial({ metalness: 0.25, roughness: 0.35 });
  return tameGlint(new THREE.MeshPhysicalMaterial({
    metalness: 0.35, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.15,
  }));
}

/**
 * Ganti material bawaan model (Phong tanpa tekstur) dengan material PBR:
 * cat mengilap, kaca gelap, karet, velg, dan lampu yang benar-benar menyala.
 */
export function dressCar(root: THREE.Object3D, color: number): CarFinish {
  const paints = new Map<string, THREE.MeshStandardMaterial>();
  const head = new THREE.MeshStandardMaterial({ color: 0xf4f6ff, emissive: 0xfff2d8, emissiveIntensity: 0.35, roughness: 0.2 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x8c0a08, emissive: 0xff1408, emissiveIntensity: TAIL_IDLE, roughness: 0.25 });
  let idle = TAIL_IDLE;

  const convert = (source: THREE.Material): THREE.Material => {
    const name = source.name.replace(/\.\d+$/, '');
    if (name in PAINT_SHADE) {
      let mat = paints.get(name);
      if (!mat) paints.set(name, (mat = paintMaterial()));
      return mat;
    }
    switch (name) {
      case 'Windows':
      case 'glass':
        return sharedMaterial('glass', { color: 0x0b1016, roughness: 0.16, metalness: 0.2, envMapIntensity: 1.6 });
      case 'Headlights': return head;
      case 'TailLights': return tail;
      case 'Grey':
      case 'grey':
        return sharedMaterial('alloy', { color: 0xa9afb6, roughness: 0.32, metalness: 0.75 });
      case 'Black':
      case 'carTire':
        return sharedMaterial('rubber', { color: 0x17181b, roughness: 0.82 });
      case 'BlueLights': return sharedMaterial('siren-blue', { color: 0x1746ff, emissive: 0x1f5bff, emissiveIntensity: 2.4 });
      case 'WhiteLights': return sharedMaterial('siren-white', { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.8 });
      default: {
        const base = (source as THREE.MeshPhongMaterial).color ?? new THREE.Color(0x666a70);
        return sharedMaterial(`plain-${base.getHexString()}`, { color: base, roughness: 0.6 });
      }
    }
  };

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
    mesh.castShadow = true;
  });

  const finish: CarFinish = {
    setPaint(hex) {
      for (const [name, mat] of paints) mat.color.set(hex).multiplyScalar(PAINT_SHADE[name]);
    },
    setBrake(amount) { tail.emissiveIntensity = idle + (TAIL_BRAKE - idle) * amount; },
    setNight(on) {
      idle = on ? 1.8 : TAIL_IDLE;
      tail.emissiveIntensity = idle;
      head.emissiveIntensity = on ? 5 : 0.35;
    },
  };
  finish.setPaint(color);
  return finish;
}
