// Semua angka handling mobil di satu tempat supaya gampang di-tuning.

export const CAR_TUNING = {
  chassisHalf: { x: 0.9, y: 0.35, z: 1.8 },
  density: 100,
  wheel: { radius: 0.35, width: 0.3, x: 0.8, y: -0.15, z: 1.25, restLength: 0.35 },
  // Damping tinggi meredam osilasi mikro suspensi (penyebab mobil "getar")
  suspension: { stiffness: 32, compression: 3.2, relaxation: 4.2, maxTravel: 0.3, maxForce: 100000 },
  frictionSlip: 10.5,
  grassFrictionSlip: 4.5,
  grassEngineFactor: 0.35,
  grassDragBrake: 5,
  engineForce: 3200,
  reverseForce: 1800,
  maxSpeed: 33,        // m/s (~120 km/h)
  nitroMaxSpeed: 44,   // m/s saat nitro
  nitroBoost: 1.8,
  maxReverseSpeed: 9,
  brakeForce: 18,
  maxSteer: 0.55,
  steerSpeed: 4.0,
  steerCenteringMul: 2.2,  // balik-ke-tengah lebih cepat dari belok
  throttleRamp: 7,         // seberapa cepat gas mencapai target (per detik)
  slipstreamBoost: 1.25,
  handbrakeBrake: 8,
  handbrakeGrip: 0.22,     // pengali cengkeraman ban belakang saat rem tangan
  driftSlipThreshold: 1.8, // m/s slip lateral; menikung normal ~0.5-1
  miniTurbo: { minDrift: 0.7, baseTime: 0.55, maxBonusTime: 0.65, boost: 1.45 },
} as const;

/** Batas kecepatan (km/h) tiap gigi untuk fake gearbox 5-speed. */
export const GEAR_LIMITS = [0, 25, 50, 75, 100, 132] as const;
