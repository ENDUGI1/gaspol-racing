import type { Rival } from './banter';
import type { Memory } from './rivalry';
import { settings } from './settings';

interface Line { id: string; en: string }
/** `after`: di layar hasil, sesaat setelah kejadian. `before`: sapaan di grid balapan berikutnya. */
interface Reaction { after: Line; before: Line }

const REACTIONS: Record<Rival, Record<Memory, Reaction>> = {
  Rio: {
    stolen: {
      after: { id: 'Tinggal satu lap, lho. Tega.', en: 'One lap to go. That was cold.' },
      before: { id: 'Soal lap terakhir itu, aku belum lupa.', en: 'About that last lap: I haven\'t forgotten.' },
    },
    bumped: {
      after: { id: 'Bemperku penyok semua gara-gara kamu.', en: 'My bumper is wrecked, thanks to you.' },
      before: { id: 'Kali ini aku tidak akan minggir.', en: 'This time I\'m not moving over.' },
    },
    beaten: {
      after: { id: 'Kalah lagi. Aku harus latihan.', en: 'Lost again. I need practice.' },
      before: { id: 'Semalam aku latihan, lho.', en: 'I practised last night, you know.' },
    },
    winning: {
      after: { id: 'Eh, aku menang terus, ya?', en: 'Wait, I keep winning?' },
      before: { id: 'Tenang, nanti aku tungguin.', en: 'Don\'t worry, I\'ll wait for you.' },
    },
    even: {
      after: { id: 'Nah, impas. Lega rasanya.', en: 'There, we\'re even. What a relief.' },
      before: { id: 'Sudah impas, kita mulai dari nol.', en: 'We\'re even. Clean slate.' },
    },
    earned: {
      after: { id: 'Bersih banget. Oke, aku maafkan.', en: 'That was clean. Fine, I forgive you.' },
      before: { id: 'Senang balapan sama kamu.', en: 'I like racing with you.' },
    },
    humbled: {
      after: { id: 'Hehe. Kebanyakan gaya aku.', en: 'Heh. I got carried away.' },
      before: { id: 'Hari ini aku serius, janji.', en: 'I\'ll be serious today, promise.' },
    },
  },
  Sena: {
    stolen: {
      after: { id: 'Itu tempatku. Akan kuambil lagi.', en: 'That was my place. I will take it back.' },
      before: { id: 'Lap terakhir kemarin tidak akan terulang.', en: 'Last lap won\'t happen twice.' },
    },
    bumped: {
      after: { id: 'Kamu menabrakku. Lebih dari sekali.', en: 'You hit me. More than once.' },
      before: { id: 'Sentuh aku lagi, dan pintunya kututup rapat.', en: 'Touch me again and the door stays shut.' },
    },
    beaten: {
      after: { id: 'Aku akan pelajari setiap tikunganmu.', en: 'I\'ll study every corner you took.' },
      before: { id: 'Aku sudah hafal garis balapmu.', en: 'I know your racing line by heart.' },
    },
    winning: {
      after: { id: 'Sudah kubilang, jalur ini punyaku.', en: 'I told you, this line is mine.' },
      before: { id: 'Kamu lagi? Silakan lihat dari belakang.', en: 'You again? Enjoy the view from behind.' },
    },
    even: {
      after: { id: 'Utangmu lunas.', en: 'Your debt is paid.' },
      before: { id: 'Kita impas. Jangan mulai lagi.', en: 'We\'re even. Don\'t start again.' },
    },
    earned: {
      after: { id: 'Salipan bersih. Aku akui itu.', en: 'A clean pass. I\'ll give you that.' },
      before: { id: 'Kalau lewat dengan bersih, kuberi jalan.', en: 'Pass me cleanly and I\'ll give you room.' },
    },
    humbled: {
      after: { id: 'Aku terlalu meremehkanmu.', en: 'I underestimated you.' },
      before: { id: 'Aku tidak akan lengah lagi.', en: 'I won\'t let my guard down again.' },
    },
  },
  Dika: {
    stolen: {
      after: { id: 'Woi! Di lap terakhir?! Awas kamu!', en: 'Hey! On the last lap?! You watch out!' },
      before: { id: 'Hari ini giliran aku yang nyolong!', en: 'Today I do the stealing!' },
    },
    bumped: {
      after: { id: 'Kamu suka seruduk? Aku juga!', en: 'You like ramming? So do I!' },
      before: { id: 'Badak tidak pernah lupa, bos!', en: 'A rhino never forgets, boss!' },
    },
    beaten: {
      after: { id: 'Curang nih, pasti ada rahasianya!', en: 'No fair, you must have a secret!' },
      before: { id: 'Remnya sudah kucopot, bos!', en: 'I took the brakes out, boss!' },
    },
    winning: {
      after: { id: 'Makanya, jangan kebanyakan ngerem!', en: 'See? You brake too much!' },
      before: { id: 'Mau kukasih start duluan, bos?', en: 'Want a head start, boss?' },
    },
    even: {
      after: { id: 'Nah! Satu sama! Puas aku!', en: 'Ha! One all! That felt good!' },
      before: { id: 'Satu sama, bos. Lanjut!', en: 'One all, boss. Let\'s go!' },
    },
    earned: {
      after: { id: 'Gila, bersih banget. Hormat, bos!', en: 'Wow, so clean. Respect, boss!' },
      before: { id: 'Buat kamu, aku kasih ruang, bos.', en: 'For you, boss, I\'ll leave some room.' },
    },
    humbled: {
      after: { id: 'Lho, kok bisa kalah?!', en: 'Huh, how did I lose?!' },
      before: { id: 'Kemarin cuma pemanasan!', en: 'That was only a warm-up!' },
    },
  },
};

export const rivalLine = (rival: Rival, memory: Memory, when: keyof Reaction): string =>
  REACTIONS[rival][memory][when][settings.lang];
