import { loadJson, saveJson } from '../core/storage';

export interface Settings {
  controls: 'buttons' | 'tilt' | 'joystick';
  quality: 'high' | 'low';
  music: number; // 0..1
  sfx: number;   // 0..1
  lang: 'id' | 'en';
  reduceFx: boolean;
  /** Celetukan lawan lewat radio. */
  banter: boolean;
  playerName: string;
  /** Posisi kustom tombol sentuh (persen viewport), diatur lewat layout editor */
  btnLayout: Record<string, { x: number; y: number }>;
}

const SETTINGS_KEY = 'gaspol-settings';
const defaultSettings: Settings = {
  controls: 'buttons',
  quality: 'high',
  music: 0.7,
  sfx: 0.9,
  lang: 'id',
  reduceFx: false,
  banter: true,
  playerName: '',
  btnLayout: {},
};

export const settings: Settings = { ...defaultSettings, ...loadJson(SETTINGS_KEY) };
export function saveSettings() { saveJson(SETTINGS_KEY, settings); }
