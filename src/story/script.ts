import { T } from '../ui/i18n';
import type { Voice } from '../audio/audio';
import type { PersonId } from '../people/people';

export const NAMES: Record<PersonId, T> = {
  zelal: T('Zelal', 'Zelal'),
  mirza: T('Mirza Dede', 'Grandpa Mirza'),
  hanna: T('Hanna Usta', 'Master Hanna'),
  gulistan: T('Gülistan', 'Gülistan'),
  havva: T('Havva Nine', 'Granny Havva'),
  bekir: T('Bekir Emmi', 'Uncle Bekir'),
  haydar: T('Haydar', 'Haydar'),
};
export const VOICE: Record<PersonId, Voice> = { zelal: 'zelal', mirza: 'dede', hanna: 'tas', gulistan: 'koro', havva: 'kaval', bekir: 'mey', haydar: 'baglama' };

/** Türkünün beş kıtası. Oyuna özgü yazıldı; 11'li hece. */
export const VERSES: T[][] = [
  [
    T('Kara taşın bağrı ince oyulur,', 'Black stone lets the chisel in, line by fine line,'),
    T('vurdukça içinden bir ses duyulur.', 'and gives back a voice for every blow.'),
    T('Yolunu şaşıran suyun üstünde,', 'For those gone astray upon the water'),
    T('surun her burcuna bir od koyulur.', 'a fire is set on every tower of the wall.'),
  ],
  [
    T('Han kapısı açık, gece gelince;', 'The inn keeps its door open when night comes down;'),
    T('kahve közde pişer, söz olur ince.', 'coffee in the embers, talk worn fine and low.'),
    T('Adını çağırır dostun uzaktan,', 'Far off, a friend is calling you by name:'),
    T('yol eve kıvrılır bir ses verince.', 'answer once, and the road bends home.'),
  ],
  [
    T('Hevsel’in dutuna bülbül konanda,', 'When the nightingale comes to Hevsel’s mulberry,'),
    T('toprağın kokusu yele binende,', 'when the smell of earth climbs up on the wind,'),
    T('kanat kanat üstü döner güvercin,', 'wing over wing the pigeon turns about'),
    T('yuvasını bulur kandil yananda.', 'and finds its nest by the light of a lamp.'),
  ],
  [
    T('Dicle ne söylerse taşa yazılı,', 'What the Tigris says is written into stone;'),
    T('on gözlü köprünün kalbi sızılı.', 'the ten-eyed bridge has an ache in its heart.'),
    T('Boran kapatırsa ayın yüzünü,', 'And if the storm should cover the face of the moon,'),
    T('yol gökte değildir, sese çizili.', 'the road is not in the sky. It is drawn in the voice.'),
  ],
  [
    T('Boran biter, kuşlar döner yuvaya;', 'The storm ends, the birds come back to the nest;'),
    T('bir ses yeter karanlıktan kıyıya.', 'one voice is enough from the dark to the shore.'),
    T('Ben sustum sanmayın, kulak verin siz:', 'Do not think I fell silent. Only listen:'),
    T('şehir söyler beni her sabah suya.', 'each morning the city sings me to the water.'),
  ],
];

export const CHAPTERS: { name: T; sub: T }[] = [
  { name: T('Dam', 'The Roof'), sub: T('Şafak', 'Daybreak') },
  { name: T('Taşın Sesi', 'The Voice of Stone'), sub: T('Dört Ayaklı Minare', 'The Four-Legged Minaret') },
  { name: T('Çarşının Sesi', 'The Voice of the Bazaar'), sub: T('Hasan Paşa Hanı', 'Hasan Paşa Inn') },
  { name: T('Bahçenin Sesi', 'The Voice of the Gardens'), sub: T('Hevsel', 'Hevsel') },
  { name: T('Suyun Sesi', 'The Voice of Water'), sub: T('On Gözlü Köprü', 'The Ten-Eyed Bridge') },
  { name: T('Boran', 'The Storm'), sub: T('Keçi Burcu', 'The Goat Tower') },
  { name: T('Sabah', 'Morning'), sub: T('Dam', 'The Roof') },
];
