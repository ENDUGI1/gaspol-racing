import { LapTimer, formatTime } from './lap';

export class Hud {
  private speedEl = document.getElementById('speed')!;
  private lapsEl = document.getElementById('laps')!;
  private timesEl = document.getElementById('times')!;

  update(speedKmh: number, lap: LapTimer) {
    this.speedEl.innerHTML = `${Math.round(speedKmh)} <span>km/h</span>`;
    this.lapsEl.textContent = `Lap: ${lap.lapCount}`;
    this.timesEl.innerHTML =
      `Waktu: ${formatTime(lap.started ? lap.current : null)}<br />` +
      `Lap terakhir: ${formatTime(lap.last)}<br />` +
      `Lap terbaik: ${formatTime(lap.best)}`;
  }
}
