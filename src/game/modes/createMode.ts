import type { GameMode, ModeHost } from './GameMode';
import type { RaceRequest } from '../types';
import { TimeTrialMode } from './TimeTrialMode';
import { RaceVsAiMode } from './RaceVsAiMode';
import { ChampionshipMode } from './ChampionshipMode';
import { QualifyingMode } from './QualifyingMode';
import { DriftMode } from './DriftMode';
import { RushMode } from './RushMode';
import { ChaseMode } from './ChaseMode';

/** Satu-satunya tempat yang memetakan permintaan -> kelas mode. */
export function createMode(host: ModeHost, request: RaceRequest): GameMode {
  switch (request.mode) {
    case 'trial': return new TimeTrialMode(host, request);
    case 'race':
      if (request.championship) return new ChampionshipMode(host, request);
      return request.opts?.quali ? new QualifyingMode(host, request) : new RaceVsAiMode(host, request);
    case 'drift': return new DriftMode(host, request);
    case 'rush': return new RushMode(host, request);
    case 'chase': return new ChaseMode(host, request);
  }
}
