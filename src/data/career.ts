import { progress, stats } from './progress';

// ---------- Karir / lisensi ----------
export type License = 'none' | 'rookie' | 'pro' | 'legend';
export interface CareerItem { key: string; done: boolean }
export interface CareerTier { id: 'rookie' | 'pro' | 'legend'; items: CareerItem[]; done: boolean }

/** Status karir dievaluasi langsung dari statistik & progres tersimpan */
export function careerState(): { license: License; tiers: CareerTier[] } {
  const tps = Object.values(progress.tracks);
  const anyMedal = tps.some((t) => t.medal);
  const silverUp = tps.filter((t) => t.medal === 'silver' || t.medal === 'gold').length;
  const goldCount = tps.filter((t) => t.medal === 'gold').length;
  const bestDrift = Math.max(0, ...tps.map((t) => t.bestDrift ?? 0));

  const mk = (id: CareerTier['id'], items: [string, boolean][]): CareerTier => {
    const its = items.map(([key, done]) => ({ key, done }));
    return { id, items: its, done: its.every((i) => i.done) };
  };
  const tiers = [
    mk('rookie', [
      ['career_r1', stats.laps >= 1],
      ['career_r2', anyMedal],
      ['career_r3', stats.racesFinished >= 1],
    ]),
    mk('pro', [
      ['career_p1', stats.racesWon >= 1],
      ['career_p2', silverUp >= 2],
      ['career_p3', bestDrift >= 8000],
    ]),
    mk('legend', [
      ['career_l1', goldCount >= 2],
      ['career_l2', stats.winsHard >= 1],
      ['career_l3', bestDrift >= 16000],
    ]),
  ];
  const license: License = tiers[2].done ? 'legend' : tiers[1].done ? 'pro' : tiers[0].done ? 'rookie' : 'none';
  return { license, tiers };
}
