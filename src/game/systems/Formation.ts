import type { Bot } from '../../entities/Bot';
import type { Surface } from '../../entities/Car';
import type { TrackData } from '../../world/TrackData';
import { locate } from '../../entities/traffic';

/** Ancang-ancang terpendek & terpanjang di belakang garis start (m). */
const RUN_UP_M = [60, 98] as const;
/** Barisan empat mobil, plus ruang di depannya untuk menata diri sebelum tikungan. */
const LINE_UP_M = [-26, 18] as const;
/** Lampu boleh padam kalau mobil terdepan tinggal sejauh ini dari garis start. */
const READY_M = 12;
const ROW_GAP_M = 6.5;
const CATCH_UP = 0.8;      // m/s tambahan per meter tertinggal dari tempatnya
const MAX_CATCH_UP = 4;

/** Jarak barisan di belakang garis start: ruas paling lurus yang tersedia, supaya tidak muncul di tikungan. */
export function runUpFor(track: TrackData): number {
  const n = track.samples.length;
  const spacing = track.lapLength / n;
  const [shortest, longest] = RUN_UP_M;
  let best: number = longest;
  let mildest = Infinity;
  for (let runUp: number = longest; runUp >= shortest; runUp -= 2) {
    let bend = 0;
    for (let m: number = LINE_UP_M[0]; m <= LINE_UP_M[1]; m += 2) {
      bend = Math.max(bend, Math.abs(track.curvatureAt((n - 8 + Math.round((m - runUp) / spacing) + n) % n)));
    }
    // Yang lebih jauh lebih seru: pilih yang lebih dekat hanya kalau jelas lebih lurus
    if (bend < mildest * 0.85) {
      mildest = bend;
      best = runUp;
    }
  }
  return best;
}

export interface FormationMember {
  pilot: Bot;
  slot: number;
  /** Jarak menyamping dari garis tengah (m, + = kiri). */
  lane: number;
}

/** Barisan start bergulir: semua mobil dipandu melaju pelan dengan jarak rapi sampai lampu padam. */
export class Formation {
  private readonly pole: FormationMember;

  /** @param speed laju barisan (m/s) */
  constructor(private readonly track: TrackData, private readonly members: FormationMember[], private readonly speed: number) {
    this.pole = members.reduce((front, m) => (m.slot < front.slot ? m : front));
  }

  drive(dt: number, surfaceOf: (pilot: Bot) => Surface): void {
    const lead = this.along(this.pole);
    for (const member of this.members) {
      const place = lead - (member.slot - this.pole.slot) * ROW_GAP_M;
      const late = this.signedGap(place - this.along(member));
      const pace = this.speed + Math.min(MAX_CATCH_UP, Math.max(-MAX_CATCH_UP, late * CATCH_UP));
      member.pilot.parade(dt, surfaceOf(member.pilot), member.lane, pace);
    }
  }

  /** Mobil terdepan sudah di depan garis start, jadi seluruh barisan ada di ruas lurusnya. */
  get ready(): boolean {
    return this.signedGap(this.along(this.pole)) > -READY_M;
  }

  private along(member: FormationMember): number {
    return locate(this.track, member.pilot.car.group.position).along;
  }

  /** Selisih sepanjang lintasan, benar juga saat barisan melewati garis start. */
  private signedGap(metres: number): number {
    const lap = this.track.lapLength;
    return ((((metres + lap / 2) % lap) + lap) % lap) - lap / 2;
  }
}
