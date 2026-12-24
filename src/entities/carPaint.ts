import * as THREE from 'three';
import { settings } from '../data/settings';
import type { Role } from './body';

/** Warna yang ditawarkan di garasi. */
export const PAINT_SWATCHES = [
  0xd01f1f, 0xff6a13, 0xf5b800, 0x1f9d55, 0x0fa3b1, 0x1f57d6, 0x6b2fb8, 0xe0447c, 0xf2f2ee, 0x8b939c, 0x14161a,
] as const;

const TAIL_IDLE = 0.5;
const TAIL_BRAKE = 7;

/** Material sebuah mobil; sebagian berubah-ubah saat mobil dipakai. */
export interface CarFinish {
  material(role: Role): THREE.Material;
  setPaint(color: number): void;
  /** 0 = lampu belakang biasa, 1 = injak rem penuh. */
  setBrake(amount: number): void;
  setNight(on: boolean): void;
}

const shared = new Map<Role, THREE.MeshStandardMaterial>();

/** Material yang sama untuk semua mobil. */
const SHARED: Partial<Record<Role, THREE.MeshStandardMaterialParameters>> = {
  glass: { color: 0x0b1016, roughness: 0.12, metalness: 0.2, envMapIntensity: 1.6 },
  alloy: { color: 0xb4bac2, roughness: 0.28, metalness: 0.85 },
  rubber: { color: 0x141518, roughness: 0.86 },
  trim: { color: 0x0d0e11, roughness: 0.7, side: THREE.DoubleSide },
  carbon: { color: 0x17191d, roughness: 0.32, metalness: 0.45 },
  caliper: { color: 0x5b5f66, roughness: 0.4, metalness: 0.8 },
  sirenBlue: { color: 0x1746ff, emissive: 0x1f5bff, emissiveIntensity: 2.4 },
  sirenRed: { color: 0xff1a1a, emissive: 0xff1a1a, emissiveIntensity: 2.4 },
};

function sharedMaterial(role: Role): THREE.MeshStandardMaterial {
  let mat = shared.get(role);
  if (!mat) shared.set(role, (mat = tameGlint(new THREE.MeshStandardMaterial(SHARED[role]))));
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
    metalness: 0.35, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.15,
  }));
}

/** Satu set material untuk satu mobil: cat & lampunya sendiri, sisanya dipakai bersama. */
export function createFinish(color: number, accent: number, livery: THREE.Texture): CarFinish {
  const paint = paintMaterial();
  const own: Partial<Record<Role, THREE.MeshStandardMaterial>> = {
    paint,
    paintDark: paint.clone(),
    accent: tameGlint(new THREE.MeshStandardMaterial({ color: accent, roughness: 0.38, metalness: 0.1 })),
    head: new THREE.MeshStandardMaterial({ color: 0xf4f6ff, emissive: 0xfff2d8, emissiveIntensity: 0.35, roughness: 0.2 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x8c0a08, emissive: 0xff1408, emissiveIntensity: TAIL_IDLE, roughness: 0.25 }),
    livery: new THREE.MeshStandardMaterial({
      map: livery, transparent: true, depthWrite: false, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  };
  let idle = TAIL_IDLE;

  const finish: CarFinish = {
    material: (role) => own[role] ?? sharedMaterial(role),
    setPaint(hex) {
      paint.color.set(hex);
      own.paintDark!.color.set(hex).multiplyScalar(0.5);
    },
    setBrake(amount) { own.tail!.emissiveIntensity = idle + (TAIL_BRAKE - idle) * amount; },
    setNight(on) {
      idle = on ? 1.8 : TAIL_IDLE;
      own.tail!.emissiveIntensity = idle;
      own.head!.emissiveIntensity = on ? 5 : 0.35;
    },
  };
  finish.setPaint(color);
  return finish;
}
