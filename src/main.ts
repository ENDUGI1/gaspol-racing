import { inject as injectAnalytics } from '@vercel/analytics';
import { Game } from './game/Game';
import { DEV } from './core/constants';

if (import.meta.env.PROD) injectAnalytics();
if (DEV) void import('./dev/harness');

const canvas = document.getElementById('c') as HTMLCanvasElement;
const game = new Game(canvas);

game.boot().catch((err) => {
  console.error('Gagal memulai game:', err);
  const button = document.getElementById('overlay-go');
  if (button) button.textContent = `Gagal memuat: ${(err as Error).message}`;
});
