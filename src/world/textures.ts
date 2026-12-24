import * as THREE from 'three';
import { useDisplayFont, useTextFont } from '../core/fonts';
import { mulberry32 } from './rng';

// Semua tekstur digambar saat runtime — tidak ada file gambar yang perlu diunduh.

const cache = new Map<string, THREE.CanvasTexture>();

function cached(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let tex = cache.get(key);
  if (!tex) {
    tex = make();
    cache.set(key, tex);
  }
  return tex;
}

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
}

/** Value-noise fbm yang menyambung mulus di tepi (u, v dalam 0..1). */
function tileableFbm(seed: number, basePeriod: number, octaves: number): (u: number, v: number) => number {
  const rng = mulberry32(seed);
  const layers = Array.from({ length: octaves }, (_, o) => {
    const period = basePeriod << o;
    return { period, grid: Float32Array.from({ length: period * period }, () => rng()) };
  });
  return (u, v) => {
    let sum = 0;
    let amp = 0.5;
    for (const { period, grid } of layers) {
      const x = u * period;
      const y = v * period;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      let fx = x - x0;
      let fy = y - y0;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      const at = (i: number, j: number) => grid[(j % period) * period + (i % period)];
      const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
      const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
      sum += (top * (1 - fy) + bottom * fy) * amp;
      amp *= 0.5;
    }
    return sum / (1 - Math.pow(0.5, octaves));
  };
}

/** Isi kanvas persegi per piksel; `shade` mengembalikan [r, g, b] 0..1. */
function pixelTexture(size: number, shade: (u: number, v: number) => [number, number, number], srgb: boolean) {
  const [canvas, ctx] = canvasOf(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = shade(x / size, y / size);
      const i = (y * size + x) * 4;
      img.data[i] = r * 255;
      img.data[i + 1] = g * 255;
      img.data[i + 2] = b * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Aspal: butiran agregat + tambalan samar. Dikalikan dengan warna material. */
export function asphaltTexture(): THREE.CanvasTexture {
  return cached('asphalt', () => {
    const patches = tileableFbm(3, 3, 4);
    const rng = mulberry32(11);
    return pixelTexture(512, (u, v) => {
      const speck = rng();
      const grain = speck > 0.985 ? 0.3 : (speck - 0.5) * 0.22;
      const l = Math.min(1, Math.max(0, 0.62 + (patches(u, v) - 0.5) * 0.5 + grain));
      return [l, l, l];
    }, true);
  });
}

/** Kekasaran aspal basah (kanal hijau): genangan mengilap di antara aspal lembap. */
export function wetRoughnessTexture(): THREE.CanvasTexture {
  return cached('wet', () => {
    const puddles = tileableFbm(21, 2, 4);
    return pixelTexture(256, (u, v) => {
      const p = THREE.MathUtils.smoothstep(puddles(u, v), 0.42, 0.6);
      const rough = 0.5 * (1 - p) + 0.04 * p;
      return [0, rough, 0];
    }, false);
  });
}

/** Detail tanah (rumput/pasir): warna dasar datang dari vertex color terrain. */
export function groundTexture(): THREE.CanvasTexture {
  return cached('ground', () => {
    const clumps = tileableFbm(5, 16, 4);
    const rng = mulberry32(9);
    return pixelTexture(512, (u, v) => {
      const l = Math.min(1, Math.max(0, 0.72 + (clumps(u, v) - 0.5) * 0.6 + (rng() - 0.5) * 0.24));
      return [l, l, l];
    }, true);
  });
}

/** Kepulan asap lembut dengan tepi tak beraturan (alpha). */
export function puffTexture(): THREE.CanvasTexture {
  return cached('puff', () => {
    const size = 128;
    const [canvas, ctx] = canvasOf(size, size);
    const noise = tileableFbm(7, 4, 4);
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x / size - 0.5) * 2;
        const dy = (y / size - 0.5) * 2;
        const r = Math.hypot(dx, dy) + (noise(x / size, y / size) - 0.5) * 0.55;
        const a = Math.pow(Math.max(0, 1 - r), 1.3) * (Math.hypot(dx, dy) < 0.98 ? 1 : 0);
        const i = (y * size + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = a * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(canvas);
  });
}

/** Cahaya bulat memudar — halo lampu, kolam cahaya di jalan, bayangan kontak. */
export function glowTexture(): THREE.CanvasTexture {
  return cached('glow', () => {
    const [canvas, ctx] = canvasOf(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,.55)');
    g.addColorStop(0.6, 'rgba(255,255,255,.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  });
}

/** Bayangan kontak di bawah mobil: persegi membulat yang kabur. */
export function contactShadowTexture(): THREE.CanvasTexture {
  return cached('contact', () => {
    const [canvas, ctx] = canvasOf(64, 128);
    ctx.filter = 'blur(9px)';
    ctx.fillStyle = '#fff';
    ctx.fillRect(14, 16, 36, 96);
    return new THREE.CanvasTexture(canvas);
  });
}

/** Jejak karet di racing line: gelap di tengah, memudar ke tepi (sumbu U). */
export function rubberTexture(): THREE.CanvasTexture {
  return cached('rubber', () => {
    const [canvas, ctx] = canvasOf(64, 4);
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.3, 'rgba(255,255,255,.85)');
    g.addColorStop(0.5, 'rgba(255,255,255,.5)');
    g.addColorStop(0.7, 'rgba(255,255,255,.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 4);
    return new THREE.CanvasTexture(canvas);
  });
}

/** Pagar jaring (alpha). */
export function fenceTexture(): THREE.CanvasTexture {
  return cached('fence', () => {
    const [canvas, ctx] = canvasOf(64, 64);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    for (const k of [-64, -32, 0, 32, 64]) {
      ctx.beginPath();
      ctx.moveTo(k, 0); ctx.lineTo(k + 64, 64);
      ctx.moveTo(k + 64, 0); ctx.lineTo(k, 64);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  });
}

// ---------- Papan sponsor ----------

interface AdStyle { text: string; bg: string; fg: string; font: 'display' | 'body' }
const ADS: AdStyle[] = [
  { text: 'DREZANTARA', bg: '#1a1640', fg: '#ffc21a', font: 'display' },
  { text: 'GASPOL RACING', bg: '#e8372b', fg: '#ffffff', font: 'display' },
  { text: 'anfauzan_', bg: '#f4f4f0', fg: '#14202c', font: 'body' },
  { text: 'KOPI NGEBUT', bg: '#4a2a17', fg: '#ffe2b0', font: 'display' },
  { text: 'BAN GARUDA', bg: '#f5c400', fg: '#151515', font: 'display' },
  { text: 'NUSANTARA OIL', bg: '#0c6b4f', fg: '#ffffff', font: 'body' },
  { text: 'DREZANTARA.COM', bg: '#1746c4', fg: '#ffffff', font: 'body' },
];
/** Papan nama bangunan, di bawah baris chevron. */
const SIGNS: AdStyle[] = [
  { text: 'WARUNG KOPI GASPOL', bg: '#fff3d6', fg: '#d8281e', font: 'display' },
  { text: 'PIT GASPOL', bg: '#e23a2c', fg: '#ffffff', font: 'display' },
  { text: 'TRIBUN UTAMA', bg: '#2b2f7a', fg: '#ffc21a', font: 'display' },
  { text: 'GASPOL RACING', bg: '#262b38', fg: '#ffc21a', font: 'display' },
];
/** Baris sponsor (0 .. SPONSOR_ROWS-1), lalu chevron penunjuk tikungan, lalu papan nama. */
export const SPONSOR_ROWS = ADS.length;
export const CHEVRON_ROW = SPONSOR_ROWS;
export const SIGN = { warung: CHEVRON_ROW + 1, pit: CHEVRON_ROW + 2, tribune: CHEVRON_ROW + 3, title: CHEVRON_ROW + 4 } as const;
export const AD_ROWS = CHEVRON_ROW + 1 + SIGNS.length;

/** Atlas papan sponsor: satu tekstur, satu draw call untuk semua papan. */
export function adAtlasTexture(): THREE.CanvasTexture {
  return cached('ads', () => {
    const W = 1024;
    const rowH = 128;
    const [canvas, ctx] = canvasOf(W, rowH * AD_ROWS);
    const write = (ad: AdStyle, i: number) => {
      ctx.fillStyle = ad.bg;
      ctx.fillRect(0, i * rowH, W, rowH);
      ctx.fillStyle = ad.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (ad.font === 'display') useDisplayFont(ctx, 88);
      else useTextFont(ctx, 84, 800);
      ctx.fillText(ad.text, W / 2, (i + 0.54) * rowH, W * 0.94);
    };
    ADS.forEach(write);
    SIGNS.forEach((sign, i) => write(sign, CHEVRON_ROW + 1 + i));
    const y = CHEVRON_ROW * rowH;
    ctx.fillStyle = '#d8281e';
    ctx.fillRect(0, y, W, rowH);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 30;
    for (let x = 64; x < W; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x - 26, y + 14); ctx.lineTo(x + 26, y + 64); ctx.lineTo(x - 26, y + 114);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  });
}

/** Spanduk gapura start: judul di antara dua strip papan catur. */
export function gantryTexture(): THREE.CanvasTexture {
  return cached('gantry', () => {
    const [canvas, ctx] = canvasOf(1024, 128);
    ctx.fillStyle = '#e8372b';
    ctx.fillRect(0, 0, 1024, 128);
    const cell = 32;
    for (const x0 of [0, 1024 - cell * 5]) {
      for (let i = 0; i < 5; i++) {
        for (let j = 0; j < 4; j++) {
          ctx.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4';
          ctx.fillRect(x0 + i * cell, j * cell, cell, cell);
        }
      }
    }
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    useDisplayFont(ctx, 82);
    ctx.fillText('GASPOL RACING', 512, 70, 680);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  });
}

/** Label nama untuk pelat di atas mobil lawan. */
export function nameplateTexture(name: string, accent: string): THREE.CanvasTexture {
  return cached(`name:${name}:${accent}`, () => {
    const [canvas, ctx] = canvasOf(256, 64);
    ctx.fillStyle = 'rgba(11,21,32,.78)';
    ctx.beginPath();
    ctx.moveTo(14, 6); ctx.lineTo(250, 6); ctx.lineTo(242, 58); ctx.lineTo(6, 58);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(14, 50, 228, 8);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    useDisplayFont(ctx, 32, 'normal');
    ctx.fillText(name, 128, 30, 216);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

/** Stiker pintu: nomor balap besar, nama tim, dan strip miring. */
export function liveryTexture({ number, tag }: { number: string; tag: string }, accent: number): THREE.CanvasTexture {
  return cached(`livery:${number}:${tag}:${accent}`, () => {
    const [w, h] = [768, 256];
    const [canvas, ctx] = canvasOf(w, h);
    const main = `#${accent.toString(16).padStart(6, '0')}`;
    ctx.fillStyle = main;
    for (const [x, width] of [[70, 34], [122, 18], [156, 9]]) {
      ctx.beginPath();
      ctx.moveTo(x + 70, 0); ctx.lineTo(x + 70 + width, 0); ctx.lineTo(x - 40 + width, h); ctx.lineTo(x - 40, h);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    useDisplayFont(ctx, 186);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 16;
    const contrast = new THREE.Color(accent).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5 ? '#14121c' : '#fbf7ec';
    ctx.strokeStyle = contrast;
    ctx.strokeText(number, 430, 166, 420);
    ctx.fillText(number, 430, 166, 420);
    useDisplayFont(ctx, 46);
    ctx.lineWidth = 9;
    ctx.strokeText(tag, 430, 226, 400);
    ctx.fillText(tag, 430, 226, 400);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  });
}

export function checkerTexture(): THREE.CanvasTexture {
  return cached('checker', () => {
    const [canvas, ctx] = canvasOf(192, 128);
    for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#15131f' : '#fbf7ec';
      ctx.fillRect(x * 32, y * 32, 32, 32);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

/** Dua reklame besar bergaya lukisan spanduk: kopi di atas, sirkuit di bawah. */
export function posterTexture(): THREE.CanvasTexture {
  return cached('posters', () => {
    const [w, h] = [1024, 512];
    const [canvas, ctx] = canvasOf(w, h * 2);
    const letters = (text: string, x: number, y: number, px: number, fill: string, edge: string, shade: string, max: number) => {
      useDisplayFont(ctx, px);
      ctx.lineJoin = 'round';
      ctx.fillStyle = shade;
      ctx.fillText(text, x + px * 0.07, y + px * 0.07, max);
      ctx.strokeStyle = edge;
      ctx.lineWidth = px * 0.13;
      ctx.strokeText(text, x, y, max);
      ctx.fillStyle = fill;
      ctx.fillText(text, x, y, max);
    };
    const rays = (cx: number, cy: number, a: string, b: string) => {
      ctx.fillStyle = a;
      ctx.fillRect(0, cy < h ? 0 : h, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, cy < h ? 0 : h, w, h);
      ctx.clip();
      ctx.fillStyle = b;
      for (let k = 0; k < 24; k += 2) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 1300, (k / 24) * Math.PI * 2, ((k + 1) / 24) * Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Kopi
    rays(800, 270, '#ffc21a', '#ffad14');
    letters('KOPI', 50, 220, 170, '#fff6e0', '#4a2413', '#e23a2c', 520);
    letters('NGEBUT', 50, 385, 170, '#fff6e0', '#4a2413', '#e23a2c', 580);
    useTextFont(ctx, 40, 800);
    ctx.fillStyle = '#4a2413';
    ctx.fillText('Melek sampai garis finis', 56, 462, 560);
    ctx.fillStyle = '#4a2413';
    ctx.beginPath(); ctx.ellipse(815, 425, 170, 30, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 34; ctx.strokeStyle = '#e23a2c';
    ctx.beginPath(); ctx.arc(945, 300, 52, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#e23a2c';
    ctx.beginPath(); ctx.moveTo(680, 210); ctx.lineTo(950, 210); ctx.quadraticCurveTo(945, 410, 860, 415); ctx.lineTo(770, 415); ctx.quadraticCurveTo(685, 410, 680, 210); ctx.fill();
    ctx.fillStyle = '#4a2413';
    ctx.beginPath(); ctx.ellipse(815, 210, 135, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 16; ctx.lineCap = 'round';
    for (const x of [760, 815, 870]) {
      ctx.beginPath(); ctx.moveTo(x, 165); ctx.bezierCurveTo(x - 40, 125, x + 40, 95, x, 48); ctx.stroke();
    }

    // Sirkuit
    rays(150, h + 420, '#2b2f7a', '#343a94');
    ctx.fillStyle = '#e23a2c';
    ctx.beginPath(); ctx.moveTo(0, h + 395); ctx.lineTo(w, h + 335); ctx.lineTo(w, h + 512); ctx.lineTo(0, h + 512); ctx.fill();
    letters('GASPOL', 60, h + 200, 175, '#ffc21a', '#14122e', '#e23a2c', 640);
    letters('TERUS!', 60, h + 355, 150, '#fff6e0', '#14122e', '#14915a', 560);
    useTextFont(ctx, 46, 800);
    ctx.fillStyle = '#fff6e0';
    ctx.fillText('drezantara.com', 62, h + 465, 520);
    for (let x = 0; x < 6; x++) for (let y = 0; y < 5; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#14122e' : '#fff6e0';
      ctx.beginPath();
      const [px, py] = [745 + x * 42 + y * 10, h + 60 + y * 42 - x * 9];
      ctx.moveTo(px, py); ctx.lineTo(px + 42, py - 9); ctx.lineTo(px + 52, py + 33); ctx.lineTo(px + 10, py + 42);
      ctx.fill();
    }
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(738, h + 45); ctx.lineTo(850, h + 480); ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  });
}
