import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- Loader dengan cache ----------
const cache = new Map<string, Promise<THREE.Group>>();

export function loadModel(url: string): Promise<THREE.Group> {
  let p = cache.get(url);
  if (!p) {
    if (url.endsWith('.glb')) {
      p = new GLTFLoader().loadAsync(url).then((g) => g.scene);
    } else {
      // OBJ + MTL (nama sama, ekstensi beda)
      const mtlUrl = url.replace(/\.obj$/, '.mtl');
      const dir = url.slice(0, url.lastIndexOf('/') + 1);
      p = new MTLLoader().loadAsync(mtlUrl).then((mtl) => {
        mtl.preload();
        const loader = new OBJLoader();
        loader.setMaterials(mtl);
        loader.setPath(''); // path sudah absolut di url
        return loader.loadAsync(url);
      }).catch(() => new OBJLoader().loadAsync(url)); // MTL gagal -> tanpa material
      void dir;
    }
    p = p.then((g) => {
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[];
          for (const mat of Array.isArray(m) ? m : [m]) {
            // OBJ/GLTF Kenney kadang flat-shaded aneh; rapikan
            (mat as THREE.MeshPhongMaterial).shininess = 18;
          }
        }
      });
      return g;
    });
    cache.set(url, p);
  }
  return p;
}

// ---------- Model mobil ternormalisasi ----------
export interface CarModel {
  /** Grup siap-clone: panjang 3.9 di sumbu Z, moncong +Z, bawah di y≈-0.5 */
  template: THREE.Group;
  /** Nama node roda (dicari ulang setelah clone) */
  wheelNames: { name: string; isFront: boolean }[];
  hasWheels: boolean;
}

const carModels = new Map<string, CarModel>();
export function getCarModel(url: string): CarModel | undefined {
  return carModels.get(url);
}

export async function loadCarModel(url: string): Promise<CarModel> {
  const existing = carModels.get(url);
  if (existing) return existing;

  const src = (await loadModel(url)).clone();
  const root = new THREE.Group();
  root.add(src);

  // 1. Sumbu panjang -> Z
  let box = new THREE.Box3().setFromObject(root);
  let size = box.getSize(new THREE.Vector3());
  if (size.x > size.z) {
    src.rotation.y = Math.PI / 2;
    box = new THREE.Box3().setFromObject(root);
    size = box.getSize(new THREE.Vector3());
  }

  // 2. Cari node roda; tentukan arah moncong dari posisi roda depan
  const wheelNodes: { node: THREE.Object3D; isFront: boolean }[] = [];
  root.updateMatrixWorld(true);
  const frontZ: number[] = [];
  root.traverse((o) => {
    if (!/wheel/i.test(o.name) || !(o as THREE.Mesh).isMesh) return;
    const isFront = /front/i.test(o.name);
    wheelNodes.push({ node: o, isFront });
    if (isFront) {
      const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      frontZ.push(c.z);
    }
  });
  if (frontZ.length > 0 && frontZ.reduce((a, b) => a + b, 0) / frontZ.length < box.getCenter(new THREE.Vector3()).z) {
    src.rotation.y += Math.PI; // roda depan di belakang -> putar balik
  }

  // 3. Skala ke panjang 3.9 m, tengah di origin, bawah di y=-0.5
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root);
  size = box.getSize(new THREE.Vector3());
  const scale = 3.9 / Math.max(size.z, 0.001);
  src.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  src.position.x -= center.x;
  src.position.z -= center.z;
  src.position.y -= box.min.y + 0.5; // bawah model di -0.5 (sejajar kolong fisika)

  // 4. Re-parent tiap roda ke pivot di pusatnya sendiri biar bisa berputar
  root.updateMatrixWorld(true);
  const wheelNames: { name: string; isFront: boolean }[] = [];
  for (const { node, isFront } of wheelNodes) {
    const c = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.name = `wheelpivot_${node.name}`;
    root.worldToLocal(c);
    pivot.position.copy(c);
    root.add(pivot);
    pivot.updateMatrixWorld(true);
    pivot.attach(node); // pindah parent sambil mempertahankan posisi dunia
    wheelNames.push({ name: pivot.name, isFront });
  }

  const model: CarModel = { template: root, wheelNames, hasWheels: wheelNames.length > 0 };
  carModels.set(url, model);
  return model;
}

// ---------- Penempatan statis hemat draw-call ----------
export interface StaticTransform { pos: THREE.Vector3; yaw: number; scale?: number }

/**
 * Bake banyak instance model statis jadi sedikit mesh (gabung per material).
 * Cocok untuk pohon, tribun, billboard, dsb.
 */
export function placeStatic(scene: THREE.Scene, model: THREE.Group, transforms: StaticTransform[], castShadow = true) {
  if (transforms.length === 0) return;
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  model.updateMatrixWorld(true);

  const meshes: { geo: THREE.BufferGeometry; mat: THREE.Material; matrix: THREE.Matrix4 }[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.length === 1) {
      meshes.push({ geo: mesh.geometry, mat: mats[0], matrix: mesh.matrixWorld.clone() });
    } else {
      // pecah per grup material
      for (let gi = 0; gi < mesh.geometry.groups.length; gi++) {
        const grp = mesh.geometry.groups[gi];
        const sub = extractGroup(mesh.geometry, grp.start, grp.count);
        meshes.push({ geo: sub, mat: mats[grp.materialIndex ?? 0], matrix: mesh.matrixWorld.clone() });
      }
    }
  });

  const tmp = new THREE.Matrix4();
  const rot = new THREE.Matrix4();
  for (const t of transforms) {
    rot.makeRotationY(t.yaw);
    const world = new THREE.Matrix4()
      .makeTranslation(t.pos.x, t.pos.y, t.pos.z)
      .multiply(rot)
      .multiply(tmp.makeScale(t.scale ?? 1, t.scale ?? 1, t.scale ?? 1));
    for (const m of meshes) {
      const g = m.geo.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(world, m.matrix));
      // buang atribut yang beda-beda antar model biar bisa merge
      for (const key of Object.keys(g.attributes)) {
        if (key !== 'position' && key !== 'normal' && key !== 'uv') g.deleteAttribute(key);
      }
      if (!byMaterial.has(m.mat)) byMaterial.set(m.mat, []);
      byMaterial.get(m.mat)!.push(g);
    }
  }

  for (const [mat, geos] of byMaterial) {
    const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)));
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

function extractGroup(geo: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  const sub = new THREE.BufferGeometry();
  for (const key of ['position', 'normal', 'uv']) {
    const attr = nonIndexed.getAttribute(key);
    if (!attr) continue;
    const arr = (attr.array as Float32Array).slice(start * attr.itemSize, (start + count) * attr.itemSize);
    sub.setAttribute(key, new THREE.BufferAttribute(arr, attr.itemSize));
  }
  return sub;
}

// ---------- Preload semua aset saat boot ----------
export const KIT = (name: string) => `/models/kit/${name}.glb`;
export const CAR = (name: string) => `/models/cars/${name}.obj`;

export async function preloadAssets(onProgress?: (done: number, total: number) => void): Promise<void> {
  const carUrls = [CAR('SportsCar'), CAR('SportsCar2'), CAR('Taxi'), CAR('SUV'), CAR('Cop'), CAR('NormalCar1'), CAR('NormalCar2'), KIT('raceCarRed')];
  const kitUrls = ['grandStand', 'grandStandCovered', 'pitsGarage', 'pitsGarageClosed', 'pitsOffice',
    'billboard', 'flagCheckers', 'bannerTowerRed', 'lightPostModern', 'pylon', 'treeLarge', 'treeSmall', 'tentClosed']
    .map(KIT);
  let done = 0;
  const total = carUrls.length + kitUrls.length;
  const tick = () => onProgress?.(++done, total);
  await Promise.all([
    ...carUrls.map((u) => loadCarModel(u).then(tick).catch(() => tick())),
    ...kitUrls.map((u) => loadModel(u).then(tick).catch(() => tick())),
  ]);
}

/** Faktor skala supaya model berukuran targetLen di sumbu tertentu */
export function fitScale(model: THREE.Group, targetLen: number, axis: 'x' | 'y' | 'z' = 'y'): number {
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  return targetLen / Math.max(size[axis], 0.001);
}

/** Tinggi model setelah skala (untuk menaruh bohlam di puncak tiang, dll.) */
export function modelHeight(model: THREE.Group, scale: number): number {
  const box = new THREE.Box3().setFromObject(model);
  return (box.max.y - box.min.y) * scale;
}

/** Ambil model kit yang sudah di-preload (sinkron); null = gagal termuat -> fallback prosedural */
const resolvedKit = new Map<string, THREE.Group>();
export function kitModel(name: string): THREE.Group | null {
  return resolvedKit.get(name) ?? null;
}
export async function resolveKitModels(): Promise<void> {
  const names = ['grandStand', 'grandStandCovered', 'pitsGarage', 'pitsGarageClosed', 'pitsOffice',
    'billboard', 'flagCheckers', 'bannerTowerRed', 'lightPostModern', 'pylon', 'treeLarge', 'treeSmall', 'tentClosed'];
  await Promise.all(names.map(async (n) => {
    try { resolvedKit.set(n, await loadModel(KIT(n))); } catch { /* aset hilang -> fallback prosedural */ }
  }));
}
