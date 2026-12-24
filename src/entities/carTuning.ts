// Semua angka handling mobil di satu tempat supaya gampang di-tuning.

export const CAR_TUNING = {
  chassisHalf: { x: 0.9, y: 0.35, z: 1.8 },
  density: 100,
  wheel: { radius: 0.35, width: 0.3, x: 0.8, y: -0.15, z: 1.25, restLength: 0.35 },
  // Damping tinggi meredam osilasi mikro suspensi (penyebab mobil "getar")
  suspension: { stiffness: 32, compression: 3.2, relaxation: 4.2, maxTravel: 0.3, maxForce: 100000 },
  frictionSlip: 10.5,
  grassFrictionSlip: 4.5,

  // ---- Tenaga (m/s² dan m/s) ----
  acceleration: 13,
  maxSpeed: 41,          // ~148 km/h
  boostMaxSpeed: 53,     // ~190 km/h saat nitro / drift boost
  nitroBoost: 1.75,
  slipstreamBoost: 1.2,
  grassEngineFactor: 0.4,
  grassDragBrake: 4,
  reverseAcceleration: 7,
  maxReverseSpeed: 9,
  coastDrag: 1.1,        // rem mesin saat gas dilepas
  brakeForce: 24,
  handbrakeBrake: 10,
  airGravity: 9,         // gravitasi tambahan (m/s²) saat melayang
  /** Lompatan: lama melayang minimum (detik) yang dihargai, dan nitro per detik melayang. */
  jump: { minAir: 0.38, nitroPerSecond: 0.3, levelling: 3.2 },
  throttleRamp: 9,       // seberapa cepat gas mencapai target (per detik)

  // ---- Setir ----
  maxSteer: 0.55,
  /** Percepatan menyamping (m/s²) saat setir penuh; lebih dari ini harus drift. */
  cornerGrip: 22,
  steerRate: { slow: 9, fast: 5.2, center: 10 }, // per detik, 1 = lurus -> setir penuh

  // ---- Drift ----
  drift: {
    minSpeed: 11,        // ~40 km/h
    exitSpeed: 7,
    baseAngle: 0.3,      // rad, sudut bodi saat setir netral ditahan rem tangan
    steerAngle: 0.38,    // tambahan sudut saat setir penuh ke dalam
    turnIn: 3.4,         // rad/s bodi membuka
    straighten: 2.1,     // rad/s bodi menutup
    baseTurn: 9,         // m/s² belokan bawaan drift
    steerTurn: 19,       // m/s² tambahan dari setir
    maxYawRate: 2.6,
    drag: 1.4,
    angleDrag: 4.5,
    handbrakeDrag: 5,
    flickTime: 0.4,     // tahan setir berlawanan selama ini = pindah arah drift
  },

  // ---- Nitro & boost ----
  nitro: { drain: 0.3, fromDrift: 0.26, fromSlipstream: 0.12, minCharge: 0.05 },
  /** Hentakan di awal boost: percepatan ekstra selama sekejap. */
  kick: { acceleration: 17, nitroTime: 0.32, driftTime: 0.24 },
  driftBoost: { minDrift: 0.8, baseTime: 0.4, maxBonusTime: 0.8, fullAt: 3, boost: 1.35 },
} as const;

/** Batas kecepatan (km/h) tiap gigi; gigi 6 hanya terpakai saat boost. */
export const GEAR_LIMITS = [0, 40, 68, 96, 124, 152, 194] as const;

/** Tinggi aspal relatif ke pusat badan fisika saat suspensi diam (badan mengambang di y≈0.78). */
export const CAR_FLOOR_Y = -0.755;
