import * as THREE from 'three';
import { puffTexture } from './textures';
import type { TrackData } from './TrackData';

export interface PuffStyle {
  color: THREE.ColorRepresentation;
  opacity: number;
  /** Diameter (m) saat lahir dan saat mati. */
  size: [start: number, end: number];
  /** Umur dasar (detik); tiap partikel bervariasi ±30%. */
  life: number;
  gravity?: number;
  /** Cahaya (api, percikan) alih-alih asap. */
  additive?: boolean;
  count?: number;
}

const VERTEX = /* glsl */ `
  attribute float aAge;   // 0 lahir .. 1 mati (>= 1 = tidak digambar)
  attribute float aSpin;
  attribute float aFloor; // tinggi aspal di tempat lahirnya
  uniform vec2 uSize;
  uniform float uViewport;
  varying float vAge;
  varying float vSpin;
  varying float vFogDepth;
  varying vec2 vPuff; // tinggi pusat di atas aspal & diameter (m)
  void main() {
    vAge = aAge;
    vSpin = aSpin + aAge * 1.5 * sign(aSpin - 3.14);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
    vPuff = vec2(position.y - aFloor, mix(uSize.x, uSize.y, sqrt(aAge)));
    gl_PointSize = aAge >= 1.0 ? 0.0 : vPuff.y * projectionMatrix[1][1] * uViewport * 0.5 / max(-mv.z, 0.1);
    if (aAge >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uNearFade;
  varying float vAge;
  varying float vSpin;
  varying float vFogDepth;
  varying vec2 vPuff;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vSpin), s = sin(vSpin);
    float a = texture2D(uMap, vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5).a;
    float fade = smoothstep(0.0, 0.08, vAge) * (1.0 - vAge) * (1.0 - vAge);
    // Memudar mendekati tanah, supaya tidak terlihat terpotong rata oleh aspal
    float height = vPuff.x - p.y * vPuff.y;
    a *= mix(1.0, smoothstep(0.0, 0.3 * vPuff.y, height), uNearFade);
    gl_FragColor = vec4(uColor, a * uOpacity * fade * mix(1.0, smoothstep(1.0, 4.0, vFogDepth), uNearFade));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Kolam partikel lembut: lahir kecil, membesar, lalu memudar. Satu draw call per kolam. */
export class ParticlePool {
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly age: Float32Array;
  private readonly spin: Float32Array;
  private readonly rate: Float32Array;
  private readonly floor: Float32Array;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly points: THREE.Points;
  private readonly count: number;
  private readonly gravity: number;
  private cursor = 0;
  private alive = 0;

  constructor(scene: THREE.Scene, private readonly track: TrackData, private readonly style: PuffStyle) {
    const count = (this.count = style.count ?? 160);
    this.gravity = style.gravity ?? 0;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.age = new Float32Array(count).fill(1);
    this.spin = Float32Array.from({ length: count }, () => Math.random() * 6.28);
    this.rate = new Float32Array(count).fill(1);
    this.floor = new Float32Array(count);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1));
    this.geometry.setAttribute('aSpin', new THREE.BufferAttribute(this.spin, 1));
    this.geometry.setAttribute('aFloor', new THREE.BufferAttribute(this.floor, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: style.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uMap: { value: puffTexture() },
        uColor: { value: new THREE.Color(style.color) },
        uOpacity: { value: style.opacity },
        uSize: { value: new THREE.Vector2(...style.size) },
        uViewport: { value: 720 },
        uNearFade: { value: style.additive ? 0 : 1 },
      },
    });
    const points = (this.points = new THREE.Points(this.geometry, material));
    points.frustumCulled = false;
    points.visible = false;
    const viewport = new THREE.Vector4();
    points.onBeforeRender = (renderer) => {
      material.uniforms.uViewport.value = renderer.getCurrentViewport(viewport).w; // layar atau kaca spion
    };
    scene.add(points);
  }

  /** Lahirkan satu partikel; `velocity` = arah dasar (m/s), `jitter` = acakannya. */
  emit(pos: THREE.Vector3, velocity: THREE.Vector3, jitter: number, spread = 0.2): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    const r = () => Math.random() - 0.5;
    this.positions.set([pos.x + r() * spread, pos.y + r() * spread * 0.5, pos.z + r() * spread], i * 3);
    this.velocities.set([velocity.x + r() * jitter, velocity.y + r() * jitter * 0.7, velocity.z + r() * jitter], i * 3);
    this.age[i] = 0;
    this.floor[i] = this.track.roadHeightAt(pos.x, pos.z);
    this.rate[i] = 1 / (this.style.life * (0.7 + Math.random() * 0.6));
    this.alive = Math.max(this.alive, 1);
    this.points.visible = true;
  }

  update(dt: number): void {
    if (this.alive === 0) return;
    this.alive = 0;
    const drag = Math.exp(-dt * 1.6);
    for (let i = 0; i < this.count; i++) {
      if (this.age[i] >= 1) continue;
      this.age[i] = Math.min(1, this.age[i] + dt * this.rate[i]);
      this.alive++;
      const k = i * 3;
      this.velocities[k] *= drag;
      this.velocities[k + 1] = this.velocities[k + 1] * drag - this.gravity * dt;
      this.velocities[k + 2] *= drag;
      this.positions[k] += this.velocities[k] * dt;
      this.positions[k + 1] = Math.max(this.floor[i] + 0.03, this.positions[k + 1] + this.velocities[k + 1] * dt);
      this.positions[k + 2] += this.velocities[k + 2] * dt;
    }
    this.points.visible = this.alive > 0;
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('aAge').needsUpdate = true;
    this.geometry.getAttribute('aFloor').needsUpdate = true;
  }
}

/** Hujan: garis-garis tipis yang miring melawan gerak kamera, dibungkus di kotak sekitar kamera. */
export class Rain {
  /** Derasnya hujan, 0..1. */
  amount = 1;
  private readonly lines: THREE.LineSegments;
  private readonly material: THREE.ShaderMaterial;
  private readonly lastCamera = new THREE.Vector3();
  private readonly drift = new THREE.Vector3();

  constructor(scene: THREE.Scene, count = 2200) {
    const seed = new Float32Array(count * 6);
    const end = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const s = [Math.random(), Math.random(), Math.random()];
      seed.set([...s, ...s], i * 6);
      end[i * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCenter: { value: new THREE.Vector3() },
        uFall: { value: 0 },
        uAmount: { value: 1 },
        uStreak: { value: new THREE.Vector3(0, 0.8, 0) },
      },
      vertexShader: /* glsl */ `
        attribute float aEnd;
        uniform vec3 uCenter, uStreak;
        uniform float uFall, uAmount;
        varying float vAlpha;
        const vec3 BOX = vec3(46.0, 22.0, 46.0);
        void main() {
          vec3 p = position * BOX;
          p.y -= uFall * (0.85 + position.x * 0.3);
          p = mod(p - uCenter, BOX) - BOX * 0.5 + uCenter;
          p += uStreak * aEnd;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          // Gerimis = lebih sedikit garis, bukan garis yang lebih pudar
          vAlpha = step(fract(position.x * 37.0 + position.z * 11.0), uAmount) * (0.12 + 0.3 * aEnd) * smoothstep(0.6, 3.0, -mv.z) * smoothstep(26.0, 12.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(0.72, 0.8, 0.9, vAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.lines = new THREE.LineSegments(geo, this.material);
    this.lines.frustumCulled = false;
    scene.add(this.lines);
  }

  update(dt: number, camera: THREE.Vector3): void {
    this.lines.visible = this.amount > 0.01;
    const u = this.material.uniforms;
    u.uAmount.value = this.amount;
    u.uFall.value += dt * 26;
    if (dt > 0) {
      const v = camera.clone().sub(this.lastCamera).divideScalar(dt);
      if (v.lengthSq() < 6400) this.drift.lerp(v, Math.min(1, dt * 6));
    }
    this.lastCamera.copy(camera);
    u.uCenter.value.copy(camera);
    u.uStreak.value.set(-this.drift.x, 26, -this.drift.z).multiplyScalar(0.032);
  }
}
