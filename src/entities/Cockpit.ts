import * as THREE from 'three';

const DASH_WIDTH = 2.2;
const SEAT_X = -0.35; // setir kanan ala Indonesia (+X lokal = kiri)
const GAUGE_MAX_MS = 55;
const GAUGE_SWEEP = Math.PI * 1.5;

/** Interior yang terlihat dari kursi pengemudi: dashboard, setir, speedometer jarum, pilar, spion, dan kap mesin. */
export class Cockpit {
  readonly group = new THREE.Group();
  private readonly wheel = new THREE.Group();
  private readonly needle: THREE.Mesh;
  private readonly mirrorGlass: THREE.Mesh;
  private readonly plainGlass: THREE.Material;

  constructor(paint: number) {
    const leather = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.85 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x8f959e, metalness: 0.9, roughness: 0.35 });
    const accent = new THREE.MeshBasicMaterial({ color: 0xffc21a });
    const red = new THREE.MeshBasicMaterial({ color: 0xe8352a });

    this.group.add(dashboard(leather), hood(paint), ...frame(leather));
    this.mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.084).rotateY(Math.PI).translate(0, 0, -0.017), trim);
    this.plainGlass = trim;
    this.group.add(mirror(leather, this.mirrorGlass));
    this.needle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.062, 0.004).translate(0, 0.024, 0), red);
    this.group.add(this.gauge(leather, accent));
    this.buildWheel(leather, trim, red);
  }

  /** Tampilkan pemandangan belakang di kaca spion; null = kaca polos. */
  setMirror(view: THREE.Texture | null): void {
    this.mirrorGlass.material = view ? new THREE.MeshBasicMaterial({ map: view }) : this.plainGlass;
  }

  update(steer: number, speedMs: number): void {
    this.wheel.rotation.z = -steer * 2.5;
    const k = Math.min(1, Math.abs(speedMs) / GAUGE_MAX_MS);
    this.needle.rotation.z = -GAUGE_SWEEP / 2 + k * GAUGE_SWEEP;
  }

  private buildWheel(leather: THREE.Material, trim: THREE.Material, red: THREE.Material): void {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.02, 10, 40), leather);
    // Penanda posisi lurus di puncak setir
    const mark = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.0212, 10, 6, 0.22).rotateZ(Math.PI / 2 - 0.11), red);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.035, 20).rotateX(Math.PI / 2), leather);
    const badge = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 8, 24).translate(0, 0, -0.019), trim);
    const spokes = [0, Math.PI, -Math.PI / 2].map((a) =>
      new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.034, 0.012).translate(0.105, 0, 0).rotateZ(a), trim));
    this.wheel.add(rim, mark, hub, badge, ...spokes);
    this.wheel.position.set(SEAT_X, 0.63, 0.17);
    this.wheel.rotation.x = 0.32; // puncak setir condong menjauhi pengemudi
    this.group.add(this.wheel);
  }

  /** Speedometer jarum di balik setir, menghadap pengemudi. */
  private gauge(leather: THREE.Material, accent: THREE.Material): THREE.Group {
    const gauge = new THREE.Group();
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.1, 0.09, 28).rotateX(Math.PI / 2).translate(0, 0, 0.05), leather);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.078, 28).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: 0x0a1a28 }));
    const ticks = Array.from({ length: 10 }, (_, i) => new THREE.Mesh(
      new THREE.BoxGeometry(0.005, 0.014, 0.003).translate(0, 0.065, 0).rotateZ(-GAUGE_SWEEP / 2 + (i / 9) * GAUGE_SWEEP), accent));
    for (const tick of ticks) tick.position.z = -0.003;
    this.needle.position.z = -0.006;
    gauge.add(dial, face, ...ticks, this.needle);
    gauge.position.set(SEAT_X, 0.8, 0.4);
    gauge.rotation.x = 0.25;
    return gauge;
  }
}

/** Dashboard dengan profil melengkung, ditarik selebar kabin. */
function dashboard(material: THREE.Material): THREE.Mesh {
  const profile = new THREE.Shape([
    [0.34, 0.3], [0.3, 0.6], [0.36, 0.69], [0.52, 0.735], [0.8, 0.72], [1.05, 0.66], [1.05, 0.3],
  ].map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(profile, { depth: DASH_WIDTH, bevelEnabled: false });
  return new THREE.Mesh(geometry.rotateY(-Math.PI / 2).translate(DASH_WIDTH / 2, 0, 0), material);
}

/** Kap mesin sewarna cat mobil, menurun ke depan dengan sedikit punggung di tengah. */
function hood(paint: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(1.66, 1.1, 6, 4).rotateX(-Math.PI / 2);
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const across = Math.abs(p.getX(i)) / 0.83;
    const along = (p.getZ(i) + 0.55) / 1.1;
    p.setY(i, 0.66 - along * along * 0.16 - across * across * 0.09);
    p.setX(i, p.getX(i) * (1 - along * 0.12));
  }
  geometry.translate(0, 0, 1.5);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: paint, metalness: 0.25, roughness: 0.38 }));
}

/** Pilar A kiri-kanan dan bibir atap. */
function frame(material: THREE.Material): THREE.Mesh[] {
  const beam = (from: THREE.Vector3, to: THREE.Vector3, w: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, w * 0.8, from.distanceTo(to)), material);
    mesh.position.copy(from).lerp(to, 0.5);
    mesh.lookAt(to);
    return mesh;
  };
  const pillars = [-1, 1].map((s) => beam(new THREE.Vector3(s * 0.86, 0.68, 0.95), new THREE.Vector3(s * 0.68, 1.42, 0.02), 0.075));
  return [...pillars, beam(new THREE.Vector3(-0.72, 1.42, 0.04), new THREE.Vector3(0.72, 1.42, 0.04), 0.09)];
}

function mirror(shell: THREE.Material, glass: THREE.Mesh): THREE.Group {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.385, 0.106, 0.03), shell), glass);
  group.position.set(0, 1.27, 0.2);
  group.rotation.y = 0.25;
  return group;
}
