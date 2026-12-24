import { RaceVsAiMode } from './RaceVsAiMode';
import { recordRound } from '../../data/championship';
import type { Standing } from '../types';

/** Satu seri kejuaraan: balapan biasa yang urutan finisnya menjadi poin musim. */
export class ChampionshipMode extends RaceVsAiMode {
  protected onStandings(standings: Standing[]): void {
    super.onStandings(standings);
    recordRound(standings.map((s) => s.id));
  }
}
