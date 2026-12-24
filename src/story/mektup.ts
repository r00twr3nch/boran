import type { PersonId } from '../people/people';
import type { MoodName } from '../render/sky';
import { T } from '../ui/i18n';
import type { PlaceId } from '../world/layout';

/**
 * Güvercin Postası: hikâyeden sonra dostların birbirine yazdığı mektuplar.
 * Altısını Boran taşır, yedincisi ona yazılmıştır.
 */

/** Yolda kâğıda olanlar: b buruştu, i ıslandı, g gagalandı */
export type Iz = 'b' | 'i' | 'g';
/** Kâğıdın cinsi: her evin kâğıdı başka */
export type Kagit = 'defter' | 'kese' | 'han' | 'cizim' | 'takvim' | 'kareli';

export interface Mektup {
  from: PersonId;
  to: PersonId | 'boran';
  kagit: Kagit;
  /** Ayağa bağlanınca gün bu vakte döner */
  vakit: MoodName;
  /** Hitap, paragraflar, imza. Çizilmiş mektupta yalnız imza vardır. */
  hitap: T | null;
  metin: T[];
  imza: T;
  not?: T;
}

export const MEKTUPLAR: Mektup[] = [
  {
    from: 'zelal', to: 'hanna', kagit: 'defter', vakit: 'sabah',
    hitap: T('Hanna Usta,', 'Master Hanna,'),
    metin: [
      T('Dedem söylüyor, ben yazıyorum. Birinci kıtada taşın içinden ses gelir diyor. Ses taşın neresinde durur? Dedem güldü, onu Hanna’ya sor dedi.', 'Grandpa sings it and I write it down. The first verse says a voice comes out of the stone. Which part of the stone does the voice live in? Grandpa laughed and said, ask Hanna.'),
      T('Bir de ricam var. Boran’a taştan bir arkadaş yontar mısın? Ufak olsun, damda canı sıkılmasın.', 'I have one more wish. Could you carve Boran a friend out of stone? A small one, so he is not bored on the roof.'),
    ],
    imza: T('Zelal', 'Zelal'),
    not: T('Not: Boran mektubu yemiyor. Denedim.', 'P.S. Boran does not eat letters. I checked.'),
  },
  {
    from: 'hanna', to: 'gulistan', kagit: 'kese', vakit: 'ogle',
    hitap: T('Gülistan,', 'Gülistan,'),
    metin: [
      T('Avlunda, şadırvanın güneyindeki sütunda bir çizik vardı. Kırk yıl önce sen kahve getirdin, benim elim kaydı. Ustalığıma yediremedim, sustum.', 'There was a scratch on the column south of the fountain in your courtyard. Forty years ago you brought the coffee and my chisel slipped. I was too proud to say so.'),
      T('Ondan sonra her güz geldim, kimse görmeden o çiziğe bir yaprak ekledim. Kırk yaprak oldu.', 'Every autumn since, I came by and cut one more petal around it when nobody was looking. There are forty now.'),
      T('Bu gülü kim oyuyor diye sorar dururmuşsun. Bendim.', 'I hear you keep asking who is carving that rose. I am.'),
    ],
    imza: T('Hanna', 'Hanna'),
  },
  {
    from: 'gulistan', to: 'havva', kagit: 'han', vakit: 'ogle',
    hitap: T('Havva Abla,', 'Dear Havva,'),
    metin: [
      T('Fırtına gecesi burçta yan yana durduk, bir bardak çay içmeden dağıldık. Elli yıl sonra buluşmanın âdeti bu değil.', 'On the night of the storm we stood side by side on that tower, then went home without so much as a glass of tea. That is no way to meet after fifty years.'),
      T('Bu akşam gün batarken Mirza’nın damındayız. Kahve benden, karpuz senden. Bekir’e de haber sal, suyun başında unutur kendini.', 'This evening, at sunset, we meet on Mirza’s roof. The coffee is mine, the melon is yours. Send word to Bekir too. He forgets himself by the water.'),
    ],
    imza: T('Gülistan', 'Gülistan'),
    not: T('Not: Saksağana dikkat. Kâğıdı gümüş sanıyor.', 'P.S. Mind the magpie. It thinks paper is silver.'),
  },
  { from: 'havva', to: 'bekir', kagit: 'cizim', vakit: 'ikindi', hitap: null, metin: [], imza: T('Havva', 'Havva') },
  {
    from: 'bekir', to: 'haydar', kagit: 'takvim', vakit: 'ikindi',
    hitap: T('Haydar,', 'Haydar,'),
    metin: [
      T('Bir sabah evde durdun, öğlene yine suya indin. Bu akşam kelek bağlı kalsın; nehir bir gün de kendi kendine aksın.', 'You stayed home one morning and were back on the water by noon. Let the raft rest tonight. The river can run by itself for one evening.'),
      T('Baban seni sorar. Kendi söylemez, kuşa sor. Gün batmadan iskeleye gel, birlikte çıkarız. Ağır yürürüz ama. Dizlerim on gözlü köprüden yaşlı.', 'Your father asks after you. He will not say so; ask the bird. Meet me at the landing before sunset and we will walk up together. Slowly, though. My knees are older than the Ten-Eyed Bridge.'),
      T('Karpuz varmış. Ya da yumurta. Havva çizdi, tam seçemedim.', 'There is melon, it seems. Or an egg. Havva drew it and I could not quite tell.'),
    ],
    imza: T('Bekir', 'Bekir'),
  },
  {
    from: 'haydar', to: 'mirza', kagit: 'kareli', vakit: 'gunbatimi',
    hitap: T('Baba,', 'Father,'),
    metin: [
      T('Küçükken karanlıktan korkardım. Kapının önüne oturur, ben uyuyana kadar türkü söylerdin. Uykum gelirdi de direnirdim; uyursam türkü biterdi.', 'When I was small I was afraid of the dark. You would sit outside my door and sing until I fell asleep. I fought sleep every night, because if I slept the song would end.'),
      T('O gece suda fener sönünce yine çocuk oldum. Sonra sesin geldi. Kapının önünden gelir gibi.', 'That night on the water, when the lantern went out, I was a child again. Then your voice came, as if from outside the door.'),
      T('Bunu yüzüne söyleyemem, sen de oturup dinleyemezsin. İkimiz de kalkar, onaracak bir şey ararız.', 'I can’t say this to your face, and you couldn’t sit through it. We would both get up and look for something to mend.'),
      T('Bu akşam geliyorum. Kapıyı açık bırak.', 'I am coming this evening. Leave the door open.'),
    ],
    imza: T('Haydar', 'Haydar'),
  },
  {
    from: 'zelal', to: 'boran', kagit: 'defter', vakit: 'gunbatimi',
    hitap: T('Boran,', 'Boran,'),
    metin: [
      T('Bu mektubu kimse taşımayacak, çünkü sana yazdım.', 'Nobody has to carry this one, because it is for you.'),
      T('Hanna Usta’nın sırrını, Gülistan Teyze’nin davetini, Havva Nine’nin karpuzunu, Bekir Emmi’nin dizlerini, babamın sözünü sen getirdin. Kâğıt hafifti, biliyorum. İçindekiler ağırdı.', 'You brought Master Hanna’s secret, Aunt Gülistan’s invitation, Granny Havva’s melon, Uncle Bekir’s knees and my father’s words. The paper was light, I know. What was in it was heavy.'),
      T('Kurdelemin öteki teki de senin. Biri gidişin için, biri dönüşün için.', 'My other ribbon is yours too. One for going out, one for coming home.'),
    ],
    imza: T('Zelal', 'Zelal'),
  },
];
/** Boran'ın taşıdıkları */
export const TASINAN = 6;
/** Saksağanın kaptığı mektup ve sudan sakınılacak mektup */
export const CALINAN = 2;
export const KURUM = 3;

/** Alıcının kâğıda ilk bakışta söylediği söz. Aynı anda tek iz konuşulur, en ağırı. */
export const HAL: Record<Iz | 'temiz', T>[] = [
  {
    b: T('Kâğıt duvara mı çarptı? Kırışığı benden çok.', 'Did this hit a wall? It has more wrinkles than I do.'),
    i: T('Islanmış. Olsun, taş da yağmurda güzelleşir.', 'It’s wet. Never mind, stone looks its best in the rain too.'),
    g: T('Köşesi eksik. Taş olsa yapıştırırdım.', 'A corner is missing. If it were stone I could mend it.'),
    temiz: T('Tek kırışık yok. Eline sağlık diyeceğim, elin yok.', 'Not one crease. I’d say you have good hands, if you had hands.'),
  },
  {
    b: T('Bu ne hâl? Hanın yorganları bundan düzgündür.', 'Look at the state of it. The quilts in this inn are smoother.'),
    i: T('Mürekkep akmış. Kahve falına bakar gibi okuyacağım.', 'The ink has run. I’ll have to read it like coffee grounds.'),
    g: T('Köşesi gitmiş. Saksağan yine mi?', 'The corner is gone. That magpie again?'),
    temiz: T('Tertemiz getirmişsin. Eleman arasam seni alırdım.', 'Spotless. If the inn were hiring, I’d take you.'),
  },
  {
    b: T('Lahana yaprağına dönmüş bu.', 'It looks like a cabbage leaf.'),
    i: T('Islanmış. Ben de tam suluyordum.', 'It’s wet. And here I was, about to water the garden.'),
    g: T('Bunun ucunu kim ısırdı? Sen değilsin, senin gagan ufak.', 'Who bit the corner off? Not you. Your beak is too small.'),
    temiz: T('Dalından yeni kopmuş gibi.', 'Fresh as if it were just picked.'),
  },
  {
    b: T('Buruşuk. Demek önce rüzgâr okumuş, sonra bana yollamış.', 'Crumpled. So the wind read it first, then passed it on.'),
    i: T('Islanmış. Şu yuvarlak… karpuz mu, yumurta mı?', 'It’s wet. This round thing… is it a melon or an egg?'),
    g: T('Köşesini saksağan okumuş, gerisi bana kalmış.', 'The magpie read the corner and left me the rest.'),
    temiz: T('Kupkuru. Şu yuvarlak karpuz olmalı. Yahut yumurta.', 'Bone dry. This round thing must be a melon. Or an egg.'),
  },
  {
    b: T('Buruşmuş. Benim gömlek de öyle, darılmam.', 'Crumpled. So is my shirt. No hard feelings.'),
    i: T('Islak mektup. Kelekte başka türlüsü olmaz zaten.', 'A wet letter. On a raft there is no other kind.'),
    g: T('Balık ısırdı desem, bu gaga izi.', 'I’d blame a fish, but that is a beak mark.'),
    temiz: T('Kuru! Şu kelekte kuru kalan bir sen varsın, bir bu kâğıt.', 'Dry! You and this paper are the only dry things aboard.'),
  },
  {
    b: T('Buruşmuş. Olsun, ütülenecek değil, okunacak.', 'It’s crumpled. No matter. It was sent to be read, not framed.'),
    i: T('Islanmış. Nehirden mi, yazandan mı, sormayalım.', 'It’s wet. From the river or from the writer, we won’t ask.'),
    g: T('Köşesi yok. Sözü tamsa yeter.', 'The corner is gone. If the words are whole, that will do.'),
    temiz: T('Kuş gibi hafif. İçi öyle değildir.', 'Light as a feather. I doubt what’s inside is.'),
  },
];
/** Bir mektubun izlerinden konuşulacak olanı */
export const enAgir = (hal: string): Iz | 'temiz' => (hal.includes('g') ? 'g' : hal.includes('i') ? 'i' : hal.includes('b') ? 'b' : 'temiz');

/** Mektubun kimden kime gittiği, defterde */
export const YOL: T[] = [
  T('Zelal’den Hanna Usta’ya', 'Zelal to Master Hanna'),
  T('Hanna Usta’dan Gülistan’a', 'Master Hanna to Gülistan'),
  T('Gülistan’dan Havva Nine’ye', 'Gülistan to Granny Havva'),
  T('Havva Nine’den Bekir Emmi’ye', 'Granny Havva to Uncle Bekir'),
  T('Bekir Emmi’den Haydar’a', 'Uncle Bekir to Haydar'),
  T('Haydar’dan Mirza Dede’ye', 'Haydar to Grandpa Mirza'),
  T('Zelal’den Boran’a', 'Zelal to Boran'),
];
/** Okunduğu yer, haritada */
export const VARIS: PlaceId[] = ['minare', 'han', 'boranhane', 'kopru', 'bostan', 'dam', 'dam'];

/** Defterde görünen adları */
export const IZ_AD: Record<Iz | 'temiz', T> = {
  b: T('buruşuk', 'creased'),
  i: T('ıslak', 'wet'),
  g: T('gagalı', 'pecked'),
  temiz: T('tertemiz', 'spotless'),
};

/** Kâğıdın yolda aldığı izler, cümle olarak */
export function durum(hal: string): T {
  const k = (hal ? [...hal] : ['temiz']) as (Iz | 'temiz')[];
  const dizi = (l: 'tr' | 'en', ve: string) => k.map((q) => IZ_AD[q][l]).join(', ').replace(/, ([^,]*)$/, ` ${ve} $1`);
  const tr = dizi('tr', 've');
  return T(`${tr[0].toLocaleUpperCase('tr')}${tr.slice(1)} ulaştı`, `Arrived ${dizi('en', 'and')}`);
}

/** Mektuplaşmadan doğan altıncı kıta, 11'li hece. */
export const ALTINCI: T[] = [
  T('Altı mektup taşır bir küçük kanat;', 'Six letters ride upon one little wing;'),
  T('kâğıdı hafiftir, sözleri kat kat.', 'the paper is light, the words fold on fold.'),
  T('Kapıyı açık koy, çayı demli tut,', 'Leave the door open and keep the tea strong:'),
  T('gidenler dönüyor, türküyü uzat.', 'those who went are returning. Let the song go on.'),
];

export interface PostaKaydi {
  /** Teslim edilen mektup; 7: herkes damda buluştu */
  n: number;
  /** Teslim edilenlerin yolda aldığı izler, sırayla */
  hal: string[];
}
export const bosPosta = (): PostaKaydi => ({ n: 0, hal: [] });
/** Kayıttan okunan posta: bozuksa baştan başlar */
export function postaOku(v: unknown): PostaKaydi {
  const o = v as Partial<PostaKaydi> | null | undefined;
  if (!o || typeof o !== 'object' || !Number.isInteger(o.n) || o.n! < 0 || o.n! > MEKTUPLAR.length) return bosPosta();
  const say = Math.min(o.n!, TASINAN);
  const hal = Array.isArray(o.hal) ? o.hal : [];
  return { n: o.n!, hal: Array.from({ length: say }, (_, i) => izle(hal[i])) };
}
/** Bilinen izleri tek sıraya koyar */
export const izle = (v: unknown) => (typeof v === 'string' ? ['b', 'i', 'g'].filter((k) => v.includes(k)).join('') : '');
