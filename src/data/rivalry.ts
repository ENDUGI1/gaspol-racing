import type { Mood } from '../entities/temperament';
import { progress, saveProgress } from './progress';

/** Kejadian dengan pemain yang terbawa seorang lawan ke balapan berikutnya. */
export type Memory =
  | 'stolen'   // disalip di lap terakhir
  | 'bumped'   // ditabrak pemain berkali-kali
  | 'beaten'   // kalah terus dari pemain
  | 'winning'  // menang terus atas pemain
  | 'even'     // sudah membalas
  | 'earned'   // kalah bersih padahal sedang dendam
  | 'humbled'; // jumawa, lalu kalah

const MOOD_AFTER: Record<Memory, Mood> = {
  stolen: 'grudge', bumped: 'grudge', beaten: 'driven', winning: 'cocky', even: 'calm', earned: 'respect', humbled: 'calm',
};

export interface RivalState {
  memory: Memory | null;
  /** Terbentuk di balapan terakhir, jadi masih layak dibicarakan. */
  fresh: boolean;
  /** Berapa kali berturut-turut pemain finis di depannya (+) atau di belakangnya (-). */
  streak: number;
}

/** Yang terjadi antara pemain dan seorang lawan dalam satu balapan. */
export interface Encounter {
  playerAhead: boolean;
  /** Pemain merebut tempatnya di lap terakhir. */
  stolen: boolean;
  /** Berapa kali pemain menabraknya dari belakang. */
  bumps: number;
}

export interface RivalNews { rival: number; memory: Memory }

const BUMPS_TO_ANGER = 3;
const CLEAN_BUMPS = 1;         // satu senggolan masih wajar di balapan rapat
const WINS_TO_SPUR = 3;
const LOSSES_TO_SWAGGER = 2;
const STRANGER: RivalState = { memory: null, fresh: false, streak: 0 };

const moodAfter = (memory: Memory | null): Mood => (memory ? MOOD_AFTER[memory] : 'calm');

/** Kesan baru dari sebuah balapan; null = tidak ada yang berubah. */
function judge(mood: Mood, streak: number, { playerAhead, stolen, bumps }: Encounter): Memory | null {
  if (!playerAhead && (mood === 'grudge' || mood === 'driven')) return 'even';
  if (stolen) return 'stolen';
  if (bumps >= BUMPS_TO_ANGER) return 'bumped';
  if (!playerAhead) return streak <= -LOSSES_TO_SWAGGER && mood !== 'cocky' ? 'winning' : null;
  if (mood === 'grudge') return bumps <= CLEAN_BUMPS ? 'earned' : null;
  if (mood === 'cocky') return 'humbled';
  return streak >= WINS_TO_SPUR && mood !== 'driven' ? 'beaten' : null;
}

export function settle(before: RivalState, met: Encounter): RivalState {
  const streak = met.playerAhead ? Math.max(0, before.streak) + 1 : Math.min(0, before.streak) - 1;
  const memory = judge(moodAfter(before.memory), streak, met);
  if (!memory) return { ...before, fresh: false, streak };
  // Urusan yang baru beres dihitung dari awal lagi
  return { memory, fresh: true, streak: memory === 'earned' ? 0 : streak };
}

const keyOf = (rival: number) => `bot${rival}`;

export const rivalState = (rival: number): RivalState => progress.rivals[keyOf(rival)] ?? STRANGER;
export const rivalMood = (rival: number): Mood => moodAfter(rivalState(rival).memory);

/** Simpan kesan semua lawan dari balapan yang baru selesai. @returns yang berubah saja */
export function rememberRace(encounters: readonly Encounter[]): RivalNews[] {
  const news: RivalNews[] = [];
  encounters.forEach((met, rival) => {
    const after = settle(rivalState(rival), met);
    progress.rivals[keyOf(rival)] = after;
    if (after.fresh && after.memory) news.push({ rival, memory: after.memory });
  });
  saveProgress();
  return news;
}
