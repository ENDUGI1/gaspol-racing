import type { BOT_NAMES } from '../core/constants';
import { settings } from './settings';

export type Rival = (typeof BOT_NAMES)[number];

/** Kejadian di lintasan yang dikomentari lawan lewat radio. */
export type BanterCue =
  | 'intro'      // sebelum lampu menyala
  | 'overtakes'  // dia menyalip pemain
  | 'payback'    // dia menyalip pemain selagi menyimpan dendam
  | 'overtaken'  // pemain menyalip dia
  | 'bumped'     // disenggol pemain
  | 'rattled'    // gugup karena ditempel pemain
  | 'nitro'      // menyalakan nitro di belakang pemain
  | 'last_lap';

interface Line { id: string; en: string }

const LINES: Record<Rival, Record<BanterCue, Line[]>> = {
  Rio: {
    intro: [
      { id: 'Santai saja, yang penting finis.', en: 'Easy does it. Finishing comes first.' },
      { id: 'Jangan nempel di belakangku, ya.', en: 'Please don\'t sit on my tail.' },
    ],
    overtakes: [
      { id: 'Permisi, aku duluan.', en: 'Excuse me, coming through.' },
      { id: 'Eh, aku di depan?', en: 'Wait, I\'m ahead?' },
    ],
    payback: [
      { id: 'Itu untuk yang kemarin.', en: 'That\'s for last time.' },
      { id: 'Maaf, tapi kamu yang mulai.', en: 'Sorry, but you started it.' },
    ],
    overtaken: [
      { id: 'Silakan, silakan.', en: 'Go on, go on.' },
      { id: 'Cepat banget kamu.', en: 'You\'re really quick.' },
    ],
    bumped: [
      { id: 'Aduh, cat baruku!', en: 'Ow, my new paint!' },
      { id: 'Hati-hati dong!', en: 'Careful!' },
    ],
    rattled: [
      { id: 'Jangan mepet terus!', en: 'Stop crowding me!' },
      { id: 'Aduh, aku jadi melebar.', en: 'Ah, you made me run wide.' },
    ],
    nitro: [
      { id: 'Coba nitro, ah.', en: 'Let\'s try the nitro.' },
      { id: 'Maaf, aku pakai nitro.', en: 'Sorry, using nitro.' },
    ],
    last_lap: [
      { id: 'Lap terakhir, fokus.', en: 'Last lap. Focus.' },
      { id: 'Sebentar lagi, tahan.', en: 'Almost there. Hold on.' },
    ],
  },
  Sena: {
    intro: [
      { id: 'Mau lewat? Cari jalan sendiri.', en: 'Want past? Find your own way.' },
      { id: 'Jalur ini punyaku.', en: 'This line is mine.' },
    ],
    overtakes: [
      { id: 'Pintu ditutup.', en: 'Door\'s closed.' },
      { id: 'Sekarang coba lewati aku.', en: 'Now try to get past me.' },
    ],
    payback: [
      { id: 'Kuambil kembali punyaku.', en: 'Taking back what\'s mine.' },
      { id: 'Aku tidak lupa.', en: 'I didn\'t forget.' },
    ],
    overtaken: [
      { id: 'Aku ambil lagi nanti.', en: 'I\'ll take that back.' },
      { id: 'Celah sekecil itu?', en: 'Through that tiny gap?' },
    ],
    bumped: [
      { id: 'Main bersih!', en: 'Keep it clean!' },
      { id: 'Itu bukan celah, itu mobilku.', en: 'That\'s no gap, that\'s my car.' },
    ],
    rattled: [
      { id: 'Oke, kali ini kamu benar.', en: 'Fine, you got me there.' },
      { id: 'Cih, terlalu lebar.', en: 'Tch, too wide.' },
    ],
    nitro: [
      { id: 'Lurusan ini punyaku.', en: 'This straight is mine.' },
      { id: 'Nitro. Sampai jumpa.', en: 'Nitro. See you.' },
    ],
    last_lap: [
      { id: 'Lap terakhir. Tidak ada celah.', en: 'Last lap. No gaps.' },
      { id: 'Sekarang yang serius.', en: 'Now it gets serious.' },
    ],
  },
  Dika: {
    intro: [
      { id: 'Rem itu buat yang takut!', en: 'Brakes are for the scared!' },
      { id: 'Gaspol dari awal, bos!', en: 'Flat out from the start!' },
    ],
    overtakes: [
      { id: 'Minggir, bos!', en: 'Move over, boss!' },
      { id: 'Dadah!', en: 'Bye-bye!' },
    ],
    payback: [
      { id: 'Rasain! Impas belum, tuh?', en: 'Take that! Are we even yet?' },
      { id: 'Balas dendam itu manis, bos!', en: 'Revenge is sweet, boss!' },
    ],
    overtaken: [
      { id: 'Heh, sini balik!', en: 'Hey, get back here!' },
      { id: 'Tunggu tikungan depan!', en: 'Wait till the next corner!' },
    ],
    bumped: [
      { id: 'Nah, gitu dong! Seru!', en: 'Now we\'re talking!' },
      { id: 'Mau adu badan? Ayo!', en: 'Wanna trade paint? Come on!' },
    ],
    rattled: [
      { id: 'Sial, telat ngerem!', en: 'Damn, braked too late!' },
      { id: 'Itu sengaja, kok.', en: 'I meant to do that.' },
    ],
    nitro: [
      { id: 'Nitro! Awas belakang!', en: 'Nitro! Watch your back!' },
      { id: 'Terbang, Badak, terbang!', en: 'Fly, Badak, fly!' },
    ],
    last_lap: [
      { id: 'Lap terakhir, habis-habisan!', en: 'Last lap, all in!' },
      { id: 'Gaspol sampai garis!', en: 'Flat out to the line!' },
    ],
  },
};

/** Bergiliran, supaya kalimat yang sama tidak keluar dua kali berturut-turut. */
const turn = new Map<string, number>();

export function banterLine(rival: Rival, cue: BanterCue): string {
  const lines = LINES[rival][cue];
  const key = `${rival}:${cue}`;
  const at = turn.get(key) ?? Math.floor(Math.random() * lines.length);
  turn.set(key, at + 1);
  return lines[at % lines.length][settings.lang];
}
