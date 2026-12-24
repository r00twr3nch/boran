import type { Save } from '../core/save';
import type { Game, System } from '../game/game';
import { T } from '../ui/i18n';
import type { UI } from '../ui/ui';
import type { Audio } from '../audio/audio';
import { PLACES, type PlaceId } from '../world/layout';

export interface Note {
  /** bulundu sayılması için yatay uzaklık (m) */
  r: number;
  note: T;
}

/** Defter: şehrin gerçek yerleri. Boran yakınından geçince yazılır. */
export const NOTES: Record<PlaceId, Note> = {
  dam: { r: 16, note: T('Dedenin kuşluğu, Zelal’in yatağı, Boran’ın tüneği. Yazın bütün şehir damda uyur.', 'Grandpa’s pigeon loft, Zelal’s bed, Boran’s perch. In summer the whole city sleeps on its roofs.') },
  minare: { r: 26, note: T('Şeyh Mutahhar Camii’nin minaresi. Beş yüz yıldır dört bazalt sütunun üstünde durur. Altından yedi kez geçenin dileği tutar, derler.', 'The minaret of the Sheikh Mutahhar Mosque has stood on four basalt columns for five hundred years. Pass beneath it seven times, they say, and your wish comes true.') },
  giragos: { r: 34, note: T('Kara taştan, yedi sunaklı Ermeni kilisesi. Ortadoğu’nun en büyüklerinden sayılır.', 'An Armenian church of black stone with seven altars, counted among the largest in the Middle East.') },
  uluCami: { r: 52, note: T('Anadolu’nun en eski camilerinden. Avlusundaki sütun başlıklarının her biri ayrı oyulmuş; güneş saati hâlâ vakti gösterir.', 'One of the oldest mosques in Anatolia. No two capitals in its courtyard are carved alike, and the sundial still tells the hour.') },
  han: { r: 28, note: T('On altıncı yüzyıldan bir kervansaray. Bir sıra kara taş, bir sıra ak taş. Avlusundan kahve kokusu eksik olmaz.', 'A caravanserai from the sixteenth century: one course of black stone, one of white. The courtyard always smells of coffee.') },
  nebi: { r: 30, note: T('Adını Peygamber’den alır. Minaresini bir kasabın yaptırdığı, taşındaki yazıdan bilinir.', 'It is named after the Prophet. An inscription on the minaret says a butcher paid for it.') },
  behram: { r: 32, note: T('Şehrin en büyük Osmanlı camilerinden. Kapısının önünde iki sıra sütunun altı yazın hep serindir.', 'One of the largest Ottoman mosques in the city. Under the two rows of columns at its door, summer stays cool.') },
  safa: { r: 30, note: T('Harcına güzel kokulu otlar katıldığı için İparlı Cami de denir. Minaresini eskiden kılıfla örter, yalnız cuma günleri açarlarmış.', 'Sweet herbs were mixed into its mortar, so people call it the Fragrant Mosque. The minaret, they say, was kept under a cover and shown only on Fridays.') },
  meryem: { r: 32, note: T('Süryanilerin Meryem Ana Kilisesi, sur içindeki en eski yapılardan. Hanna Usta pazar sabahları buradadır.', 'The Syriac Church of the Virgin Mary, among the oldest buildings inside the walls. Master Hanna is here every Sunday morning.') },
  ickale: { r: 74, note: T('Şehrin ilk kurulduğu yer. Büyük kemerin altından girilir, höyüğe merdivenle çıkılır. Tepede kazı var: toprağın altından eski bir sarayın havuzu ve selsebili çıktı.', 'This is where the city began. You enter beneath the great arch and climb the mound by its stairs. A dig is under way at the top: the pool and fountain of an old palace have come out of the earth.') },
  fatih: { r: 32, note: T('Şehrin ilk Osmanlı camisi. Kubbeleri kurşun kaplı olduğundan halk Kurşunlu Cami der.', 'The first Ottoman mosque in the city. Its domes are covered in lead, so people call it the Leaded Mosque.') },
  keci: { r: 34, note: T('Surun en büyük burçlarından. Mirza Dede’yle dört arkadaşı ateşi burada yaktı.', 'One of the greatest towers of the wall. Here Grandpa Mirza and his four friends lit their fire.') },
  ulubeden: { r: 34, note: T('Ulu Beden’i usta, Yedi Kardeş’i kalfası yapmış, derler. Hangisi güzel, hâlâ tartışılır.', 'They say a master built this tower and his journeyman built Seven Brothers. People still argue over which is finer.') },
  yedi: { r: 34, note: T('Taşında çift başlı bir kartal, iki yanında kanatlı aslanlar var. Sekiz yüz yıldır bu burçta uçarlar.', 'A double-headed eagle is carved on it, with a winged lion on each side. They have been flying on this tower for eight hundred years.') },
  hevsel: { r: 90, note: T('Surla Dicle arasında binlerce yıldır ekilen bahçeler. Burada yüz seksenden çok kuş türü görülmüştür.', 'Gardens between the wall and the Tigris, tilled for thousands of years. More than a hundred and eighty kinds of bird have been seen here.') },
  boranhane: { r: 34, note: T('Güvercinler için yapılmış kule. İçi baştan aşağı yuva gözüdür. Gübresi Diyarbakır karpuzunu büyütür.', 'A tower built for pigeons, lined with nests from top to bottom. What they leave behind grows the famous Diyarbakır watermelon.') },
  kopru: { r: 60, note: T('Dicle’yi on kemerle geçen bazalt köprü. Taşındaki yazıya göre dokuz yüz yıldan yaşlı.', 'A basalt bridge that crosses the Tigris on ten arches. Its inscription makes it more than nine hundred years old.') },
  kirklar: { r: 60, note: T('Dileği olan Kırklar’a çıkar. Tepeden köprü, nehir ve şehir bir bakışta görünür.', 'People climb this hill to make a wish. From the top you can see the bridge, the river and the city at once.') },
  bostan: { r: 60, note: T('Karpuz, Dicle’nin bıraktığı kuma kazılan çukurlarda büyür. Her çukura boranhaneden gübre konur. Bekçi geceyi çardakta geçirir.', 'Watermelons grow in pits dug into the sand the Tigris leaves behind, each one fed from the pigeon towers. The watchman spends the night on his platform.') },
  oba: { r: 50, note: T('Kara çadır keçi kılından dokunur: yağmurda ilmekleri kapanır, güneşte açılır, içi hep serin kalır. Sürüler güzün yayladan buraya iner.', 'A black tent is woven from goat hair. Its weave closes in the rain and opens in the sun, so it stays cool inside. The flocks come down here from the summer pastures in autumn.') },
  koy: { r: 60, note: T('Evleri samanlı çamurdan. Yağmurdan sonra damların toprağı taş silindirle yeniden sıkıştırılır; buna loğlamak denir.', 'Its houses are made of mud and straw. After rain, the earth on every roof is pressed down again with a stone roller called a loğ.') },
  ucurtma: { r: 30, note: T('Çıtası kamıştan, kâğıdı gazeteden, tutkalı undan, kuyruğu yırtık basmadan. Yanından geçen kuşa rüzgârı yeter.', 'Reeds for the frame, newspaper for the skin, flour for the glue, torn calico for the tail. Its wind is enough to carry any bird that passes close.') },
};
export const PLACE_IDS = Object.keys(PLACES) as PlaceId[];
export const placeName = (id: PlaceId): T => T(PLACES[id].tr, PLACES[id].en);

/** Bulunmamış yere, şehrin ortasından bakınca hangi yönde olduğu yazılır. */
export function whereabouts(id: PlaceId): T {
  const p = PLACES[id];
  const a = Math.atan2(p.x, -p.z);
  const k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  const d = [T('Kuzeyde', 'To the north'), T('Kuzeydoğuda', 'To the northeast'), T('Doğuda', 'To the east'), T('Güneydoğuda', 'To the southeast'), T('Güneyde', 'To the south'), T('Güneybatıda', 'To the southwest'), T('Batıda', 'To the west'), T('Kuzeybatıda', 'To the northwest')][k];
  const far = Math.hypot(p.x, p.z);
  return far < 90 ? T('Şehrin tam ortasında', 'Right in the middle of the city') : far > 480 ? T(`${d.tr}, surların dışında`, `${d.en}, outside the walls`) : d;
}

/** Hikâyede de serbest uçuşta da çalışır: yakınından geçilen yer deftere yazılır. */
export class Explorer implements System {
  private t = 0;
  constructor(private g: Game, private ui: UI, private au: Audio, private save: Save) {}
  update(dt: number) {
    if ((this.t -= dt) > 0) return;
    this.t = 0.25;
    const g = this.g;
    if (!g.control || g.rig.cinematic) return;
    const p = g.player.flight.pos;
    const have = this.save.data.places;
    for (const id of PLACE_IDS) {
      if (have.includes(id)) continue;
      const q = PLACES[id];
      if (Math.hypot(p.x - q.x, p.z - q.z) > NOTES[id].r || p.y > g.world.terrain.height(q.x, q.z) + 62) continue;
      have.push(id);
      this.save.write();
      this.ui.found(placeName(id), have.length, PLACE_IDS.length);
      this.au.play('tik', { g: 0.35, rate: 0.7 });
      this.au.chime(Math.min(10, 3 + (have.length % 6)), 0.32);
      this.t = 1.5;
      return;
    }
  }
}
