import * as THREE from 'three';
import type { FlightEvent } from '../bird/flight';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Save } from '../core/save';
import { Stream } from '../fx/gates';
import type { Shot } from '../game/camera';
import type { Boid } from '../life/flock';
import type { Act, Person, PersonId } from '../people/people';
import type { MoodName } from '../render/sky';
import { T } from '../ui/i18n';
import { yaziYukle } from '../ui/mektup';
import type { V3 } from '../world/builder';
import { PLACES, WATER_Y } from '../world/layout';
import { hanSeat, hannaSeat, melonSeat, yawTo } from './chapters';
import { Cancelled, glide, type Ctx, type Kare } from './ctx';
import { ALTINCI, CALINAN, HAL, KURUM, MEKTUPLAR, TASINAN, enAgir, izle, type Iz } from './mektup';
import { NAMES } from './script';
import { V } from './stage';

/** Serbest uçuşun postaya verdikleri */
export interface Saatci {
  /** Günü verilen vakte çevirir ve orada bir süre tutar */
  cevir(v: MoodName, sn: number): void;
  vakit(): MoodName;
  yarista(): boolean;
  /** Görev satırı değişti */
  yaz(): void;
}
export interface Posta {
  /** Sahne sürüyor: ateş, yarış ve işaretler bekler */
  mesgul: boolean;
  /** Saksağan mektubun peşinde: yarışa çağıramaz */
  saksagan: boolean;
  /** Gidilecek yer; mektup yoksa null */
  hedef: { p: THREE.Vector3; label?: T } | null;
  gorev: T | null;
}

const GOREV: T[] = [
  T('Mektubu Hanna Usta’ya götür', 'Take the letter to Master Hanna'),
  T('Mektubu Gülistan’a götür', 'Take the letter to Gülistan'),
  T('Mektubu Havva Nine’ye götür', 'Take the letter to Granny Havva'),
  T('Mektubu ıslatmadan Bekir Emmi’ye götür', 'Take the letter to Uncle Bekir and keep it dry'),
  T('Mektubu nehirde Haydar’a götür', 'Take the letter to Haydar, out on the river'),
  T('Mektubu Mirza Dede’ye götür', 'Take the letter to Grandpa Mirza'),
];

interface Soz {
  kim?: PersonId;
  t: T | ((iz: string) => T);
  cam?: Kare;
  /** Kime bakarak söylediği: kamera onun yanından çeker */
  kime?: PersonId;
  side?: number;
  shot?: () => Shot;
}
/** Hanın güney revağındaki gül: kırk yaprak */
const gul: Shot = (t, o) => {
  const k = smooth(0, 6, t);
  o.p.set(lerp(46.95, 46.42, k), lerp(1.16, 1.24, k), lerp(-37.9, -37.25, k));
  o.l.set(46.0, lerp(1.3, 1.27, k), -35.82);
  o.fov = lerp(30, 27, k);
  o.focus = o.p.distanceTo(o.l);
  o.aperture = 0.3;
  o.fill = 1.5;
};
/** Mektup okunduktan sonra söylenenler */
const SOZLER: Soz[][] = [
  [
    { t: T('Ses taşın neresinde durur… Elli yıldır yontarım, bunu bana soran olmadı.', 'Where in the stone does the voice live… Fifty years I’ve carved, and nobody ever asked.'), cam: 'yuz' },
    { t: T('Tam ortasında. Kabuğunu soyarsın, ses gelince durursun. İnsan da öyledir.', 'Right in the middle. You peel off the rind, and when you hear it, you stop. People are the same.'), cam: 'yuz', side: -1 },
    { t: T('Madem kabuk soyuyoruz… Benim de birine kırk yıllık bir borcum var.', 'And since we are peeling rinds… I’ve owed someone a letter for forty years.'), cam: 'iki' },
    { t: T('Bunu Gülistan’a götür. Okurken yüzüne bak, sonra gelip bana anlat.', 'Take this to Gülistan. Watch her face while she reads, then come and tell me.'), cam: 'yuz' },
  ],
  [
    { t: T('Kırk güz… Ben de hanın taşı kendi kendine açıyor sanırdım.', 'Forty autumns… And I thought the stone of the inn was blooming by itself.'), shot: () => gul },
    { t: T('Demek her güz kahveyi bahane etmiş. Deli adam.', 'So the coffee was an excuse, every single autumn. The mad old man.'), cam: 'yuz' },
    { t: T('Bu iş mektupla olmaz. Akşama herkes Mirza’nın damına!', 'Letters won’t do for this. Tonight, everyone to Mirza’s roof!'), cam: 'yuz', side: -1 },
    { t: T('Önce Havva Abla’ya uç. Karpuzu gelmezse sofra sofra olmaz.', 'Fly to Havva first. Without her melon it’s no table at all.'), cam: 'iki' },
  ],
  [
    { t: (iz) => (iz.includes('g') ? T('Saksağana dikkat demiş. Geç kalmış.', '“Mind the magpie,” she says. A bit late.') : T('Saksağana dikkat demiş. Sen etmişsin zaten.', '“Mind the magpie,” she says. I see you did.')), cam: 'yuz' },
    { t: T('En büyüğünü getiririm. Eşek söylenir, ben söylenmem.', 'I’ll bring the biggest one. The donkey will complain. I won’t.'), cam: 'iki', side: -1 },
    { t: T('Benim yazım yok, Bekir’e çizdim. Suya bakıp mana çıkaran adam buna da bakar çıkarır.', 'I never learned to write, so I drew it for Bekir. A man who finds meanings in water can find one in this.'), cam: 'yuz', side: -1 },
    { t: T('Yalnız ıslatma. Mürekkep değil o, soba kurumu.', 'Just keep it dry. That’s not ink, it’s stove soot.'), cam: 'yuz' },
  ],
  [
    { t: T('Bir karpuz, beş çöp adam, bir de merdiven. Karpuz dama çıkacakmış.', 'A melon, five stick men and a ladder. So the melon is going up on a roof.'), cam: 'yuz' },
    { t: T('Demek gidecek yolum var. Dizlerime söyleyeyim, erken davransınlar.', 'So I have somewhere to go. I’d better warn my knees.'), cam: 'iki', side: -1 },
    { t: T('Haydar yine suda. Baba oğul birbirini özler, ikisi de gidip nehre söyler.', 'Haydar is on the water again. Father and son miss each other, and each of them tells the river instead.'), cam: 'yuz', side: -1 },
    { t: T('Bunu ona götür. Kelek yürür ama sen daha hızlısın.', 'Take him this. The raft keeps moving, but you’re faster.'), cam: 'yuz' },
  ],
  [
    { t: T('Babam beni mi sormuş? Bana havayı sorar o, başka şey sormaz.', 'Father asks after me? He only ever asks about the weather.'), cam: 'yuz' },
    { t: T('…Demek hava nasıl derken bunu soruyormuş.', '…So that’s what he meant by the weather.'), cam: 'yuz', side: -1 },
    { t: T('Şunu ona ver. Yüzüne söyleyemedim, kâğıda söyledim.', 'Give him this. I couldn’t say it to his face, so I said it to paper.'), cam: 'iki' },
    { t: T('Acele etme Boran. Ama çok da oyalanma.', 'Don’t hurry, Boran. But don’t dawdle either.'), cam: 'yuz' },
  ],
  [
    { kim: 'zelal', t: T('Dede, babam ne yazmış?', 'Grandpa, what did Father write?'), kime: 'mirza' },
    { t: T('Kapıyı açık bırak demiş.', 'He says to leave the door open.'), kime: 'zelal' },
    { kim: 'zelal', t: T('Kapı zaten açık.', 'But it is open.'), kime: 'mirza' },
    { t: T('Açık kızım. Hep açıktı.', 'It is, my girl. It always was.'), kime: 'zelal' },
  ],
];
/** Mektup okunurken bırakılıp sonra dönülen iş */
const IS: Partial<Record<PersonId, [Act, Act]>> = { hanna: ['hammer', 'hammer'], gulistan: ['tray', 'tray'], havva: ['hoe', 'hoe'], bekir: ['idle', 'mey'], haydar: ['idle', 'pole'], mirza: ['idle', 'idle'] };

/** Keleğin gün sonunda bağlandığı yer (nehir boyunca z) */
const ISKELE = 846;

/**
 * Güvercin Postası: hikâye bitince serbest uçuşta açılan son söz.
 * Boran altı mektup taşır, her mektup bir sonrakini yazdırır; akşam herkes Mirza'nın damında buluşur.
 */
export function posta(c: Ctx, save: Save, dis: Saatci): Posta {
  const { g, st, ui, au } = c;
  const f = c.bird;
  const d = save.data.posta;
  const R = g.world.marks.roof;
  const K = st.raft;
  const M = st.magpie;
  const dam = (x: number, y: number, z: number) => V(R.x + x, R.y + y, R.z + z);
  const P: Posta = { mesgul: false, saksagan: false, hedef: null, gorev: null };
  void yaziYukle();

  // ------------------------------------------------------------------ durak yerleri
  const kol = V();
  const kolda = () => kol.set(1.0, 2.455, -1.62).applyMatrix4(K.root.matrix);
  const zemin = (p: THREE.Vector3, from: number, up: number) => p.setY(st.ground(p.x, p.z, from) + up);
  const H = PLACES.han;
  const DURAK: Record<string, { yer: () => THREE.Vector3; r: number; ust?: THREE.Vector3 }> = {
    hanna: { yer: () => hannaSeat(c), r: 14 },
    gulistan: { yer: () => zemin(hanSeat(), 2, 0.53), r: 12, ust: V(H.x, g.world.col.floorAt(H.x + 18, 60, H.z) + 8, H.z) },
    havva: { yer: () => zemin(melonSeat(), 0, 0.58), r: 14 },
    bekir: { yer: () => g.world.kirsal.kiyi.tunek.clone(), r: 15 },
    haydar: { yer: kolda, r: 15 },
    mirza: { yer: () => dam(-2.9, 0.2, 1.78), r: 14 },
  };

  // ------------------------------------------------------------------ kelek
  let bekle = false;
  K.binsin();
  K.root.visible = true;
  K.lat = K.latWant = 0;
  K.z = 60;
  K.speed = 2.2;
  c.every((dt) => {
    // Haydar kuşu görünce küreği bırakır, akıntı ağır ağır taşır
    const want = K.z >= ISKELE ? 0 : bekle && f.pos.distanceTo(K.pos) < 110 ? 0.35 : 2.2;
    K.speed = damp(K.speed, want, 0.7, dt);
    const v = dis.vakit();
    K.lit = v === 'gece' || v === 'gunbatimi' || v === 'safak' ? 1 : 0;
    if (K.z >= ISKELE && !P.mesgul && d.n >= MEKTUPLAR.length && !aksam() && g.cam.position.distanceTo(K.pos) > 380) K.z = -300;
    if (konuk) {
      const p = kolda();
      if (g.player.landing) g.player.landing.c.copy(p);
      else if (f.perched) f.pos.copy(p);
      else konuk = P.mesgul;
    }
  });
  /** Kuş fenerin kolunda */
  let konuk = false;
  c.defer(() => (K.root.visible = false));
  const salda = (p: V3, l: V3, fov: number): Shot => (t, o) => {
    o.p.set(p[0], p[1] + Math.min(t, 8) * 0.01, p[2]).applyMatrix4(K.root.matrix);
    o.l.set(...l).applyMatrix4(K.root.matrix);
    o.fov = fov - Math.min(2, t * 0.3);
    o.focus = o.p.distanceTo(o.l);
    o.aperture = 0.35;
    o.fill = 0.6;
  };

  // ------------------------------------------------------------------ çekimler
  const kare = (id: PersonId, k: Kare, side = 1): Shot => {
    if (id === 'mirza' && k === 'iki') return glide([R.x - 0.6, R.y + 0.95, R.z + 1.25], [R.x - 0.72, R.y + 0.9, R.z + 1.35], [R.x - 2.9, R.y + 0.52, R.z + 2.3], [R.x - 2.9, R.y + 0.52, R.z + 2.3], 5, 42, 39);
    if (id !== 'haydar' || st.cast.haydar.root.parent !== K.root) return c.frame(id, k, side);
    if (k === 'iki') return salda([-2.5, 2.5, -0.95], [0.62, 2.08, -0.32], 42);
    if (k === 'kart') {
      const dar = g.cam.aspect <= 1.15;
      return salda([-0.62, 2.28, -1.05], dar ? [0.2, 1.7, 0.9] : [-0.22, 1.98, 1.08], 32);
    }
    return side > 0 ? salda([-0.62, 2.28, -1.05], [0.2, 2.0, 0.9], 30) : salda([1.12, 2.3, -0.75], [0.2, 2.0, 0.9], 30);
  };
  /** Kişinin yüzü, baktığı kimsenin yanından */
  const karsi = (id: PersonId, o: PersonId, side = 1, uzak = 1.3): Shot => {
    const h = st.cast[id].headPos(V());
    const d = st.cast[o].headPos(V()).sub(h).setY(0).normalize();
    const n = V(d.z, 0, -d.x).multiplyScalar(side);
    const from = h.clone().addScaledVector(d, uzak).addScaledVector(n, 0.46 * uzak);
    from.y += 0.02;
    h.y -= 0.09 * uzak;
    return (t, out) => {
      out.p.copy(from).addScaledVector(n, 0.03 * t);
      out.l.copy(h);
      out.fov = 34 - Math.min(2.5, t * 0.22);
      out.focus = out.p.distanceTo(h);
      out.aperture = 0.5;
      out.fill = 0.95;
    };
  };
  /** Kuşun ayağına yakın plan: tomar sol bacaktadır. al: kadrajı aşağı alır */
  const ayak = (yan = -1, uzak = 0.66, al = 0): Shot => (t, o) => {
    const s = Math.sin(f.yaw);
    const k = Math.cos(f.yaw);
    const b = g.player.bird.root.position;
    const L = uzak - Math.min(0.05, t * 0.012);
    o.p.set(b.x + k * yan * L + s * 0.12, b.y + 0.05 - al, b.z + s * yan * L - k * 0.12);
    o.l.set(b.x + s * 0.005, b.y - 0.025 - al, b.z - k * 0.005);
    o.fov = 30;
    o.focus = L;
    o.aperture = 0.45;
    o.fill = 0.9;
  };
  /** İki kişi aynı karede */
  const ikili = (a: PersonId, b: PersonId, side = 1, yakin = 1): Shot => {
    const A = st.cast[a].headPos(V());
    const B = st.cast[b].headPos(V());
    const m = A.clone().lerp(B, 0.5);
    const u = B.clone().sub(A).setY(0);
    const n = u.length();
    u.normalize();
    const asp = Math.max(1.1, g.cam.aspect);
    const tan = Math.tan((34 * Math.PI) / 360);
    const L = Math.max(1.9, ((n / 2 + 0.45) / (tan * asp)) * yakin, (Math.abs(A.y - B.y) / 2 + 0.3) / (tan * 0.7));
    const from = m.clone().addScaledVector(V(u.z, 0, -u.x), L * side).add(V(0, 0.12, 0));
    m.y -= 0.1;
    return (t, o) => {
      o.p.copy(from).addScaledVector(u, 0.05 * t);
      o.l.copy(m);
      o.fov = 34 - Math.min(2, t * 0.2);
      o.focus = from.distanceTo(A);
      o.aperture = 0.22;
      o.fill = 0.7;
    };
  };
  /** Akşam güneşine karşı çekimde yüzler karanlıkta kalmasın */
  const topluca = (s: Shot): Shot => (t, o) => {
    s(t, o);
    o.fill = 0.8;
  };
  const soyle = async (list: Soz[], kim: PersonId, iz = '') => {
    for (const s of list) {
      const id = s.kim ?? kim;
      await c.say(id, typeof s.t === 'function' ? s.t(iz) : s.t, { shot: s.shot?.() ?? (s.kime ? karsi(id, s.kime, s.side) : kare(id, s.cam ?? 'yuz', s.side)) });
    }
  };
  /** Sıradaki mektup ayağa bağlanır; kuş gideceği yöne, önü açık göğe döner. */
  const bagla = async (i: number, p: Person) => {
    p.act = 'idle';
    p.elibos = true;
    c.shot(ayak());
    await c.wait(0.5);
    st.tomar(i);
    au.play('kagit', { g: 0.6, rate: 1.15, rev: 0.2 });
    au.chime(6, 0.4);
    await c.wait(1.6);
    p.elibos = false;
  };
  const yonel = (i: number) => {
    const ist = yawTo(f.pos, DURAK[MEKTUPLAR[i].to].yer());
    const o = f.pos.clone().add(V(0, 0.4, 0));
    let en = -99;
    let yaw = ist;
    for (const a of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.45, -1.45, 1.9, -1.9, 2.4, -2.4, Math.PI]) {
      const y = ist + a;
      const L = g.world.col.cast(o, V(Math.sin(y), 0.3, -Math.cos(y)).normalize(), 45, 0.5) - Math.abs(a) * 4;
      if (L <= en) continue;
      en = L;
      yaw = y;
    }
    c.sit(f.pos.clone(), yaw);
  };
  const havalan = () => {
    c.prompt(['yuru', 'flap'], T('Yürü ya da havalan', 'Walk about, or take off'));
    void c.until(() => !f.perched).then(() => c.prompt(null)).catch(() => {});
  };

  // ------------------------------------------------------------------ yolda
  let iz = '';
  /** Mektup ayakta mı (saksağan kapmadıysa) */
  let elde = false;
  const isaretle = (k: Iz, t: T) => {
    if (!elde || iz.includes(k)) return;
    iz = izle(iz + k);
    au.play('kagit', { g: 0.9, rev: 0.2 });
    ui.toast(t, 2.6);
  };
  const dinle = (e: FlightEvent) => {
    if (e.t === 'bump') isaretle('b', T('Mektup buruştu', 'The letter got creased'));
    else if (e.t === 'splash') isaretle('i', T('Mektup ıslandı', 'The letter got wet'));
  };
  g.player.dinle.add(dinle);
  c.defer(() => g.player.dinle.delete(dinle));

  /** Saksağan önden, yukarıdan süzülür. Son anda takla atan kurtulur; true: çarptı. */
  const saldiri = async () => {
    P.saksagan = true;
    M.hidden = false;
    const D = 2.4;
    const p = V();
    let el = 0;
    let kacti = false;
    let soyledi = false;
    c.hint = 'kac';
    au.play('saksagan', { g: 0.9, rev: 0.3 });
    g.rig.glance = M.p;
    const off = c.every((dt) => {
      el += dt;
      const k = Math.min(1, el / D);
      const a = f.yaw + 0.42 * (1 - k);
      const r = 46 * Math.pow(1 - k, 1.12) + 0.25;
      p.set(f.pos.x + Math.sin(a) * r, f.pos.y + 11 * Math.pow(1 - k, 1.35) + 0.22, f.pos.z - Math.cos(a) * r);
      if (el <= dt) M.p.copy(p);
      st.steer(M, p, dt, k < 0.45 ? 0.85 : 0.1);
      if (k > 0.45 && !soyledi) {
        soyledi = true;
        c.prompt('takla', T('Takla at, sıyrıl!', 'Tumble out of its way!'));
        au.play('whoosh', { g: 0.45, rate: 1.1 });
      }
      if (k > 0.45 && f.taklaT >= 0) kacti = true;
      return k < 1;
    });
    c.defer(() => (g.rig.glance = null));
    await c.until(() => el >= D || P.mesgul);
    off();
    g.rig.glance = null;
    c.hint = '';
    c.prompt(null);
    if (P.mesgul || f.perched) return false;
    if (kacti) {
      g.slowmo(0.3, 0.45);
      f.boost = Math.max(f.boost, 7);
      au.chime(8, 0.6);
    } else {
      au.play('carp', { g: 0.45, rate: 1.4 });
      g.rig.bump(0.5);
      f.tumble = 0.7;
    }
    au.play('saksagan', { g: 0.9, rate: kacti ? 0.9 : 1.25, at: M.p, ref: 14 });
    g.fx.emit({ kind: 'feather', p: M.p.clone(), n: kacti ? 5 : 9, spread: 0.2, vel: 2, life: 2.4, size: 0.08, gravity: 0.5, drag: 1.6, color: kacti ? [0.04, 0.05, 0.07] : [0.42, 0.46, 0.52] });
    return !kacti;
  };
  /** Saksağan arkaya sıyrılıp gözden kaybolur. */
  const uzaklas = async (sn = 2.6) => {
    const v = V(Math.sin(f.yaw + 2.6) * 19, 7, -Math.cos(f.yaw + 2.6) * 19);
    const p = M.p.clone();
    let el = 0;
    await c.until((dt) => {
      el += dt;
      p.addScaledVector(v, dt);
      st.steer(M, p, dt, 0.85);
      return el > sn;
    });
    M.hidden = true;
  };
  const uygun = () => !dis.yarista() && !f.perched && !P.mesgul && !g.player.landing;

  /** Oyalanan postacının mektubu bir gagalık eksilir (her mektupta en çok bir kez). */
  const oyalanma = async (i: number) => {
    let ucus = 0;
    await c.until((dt) => {
      if (d.n !== i || P.mesgul) return true;
      if (uygun()) ucus += dt;
      return ucus > 110 && uygun() && !!P.hedef && P.hedef.p.distanceTo(f.pos) > 140;
    });
    if (d.n !== i || P.mesgul) return;
    const vurdu = await saldiri();
    P.saksagan = false;
    if (P.mesgul) {
      M.hidden = true;
      return;
    }
    if (vurdu) isaretle('g', T('Saksağan mektubun köşesini kopardı', 'The magpie bit a corner off the letter'));
    else ui.toast(T('Saksağan boşa daldı', 'The magpie missed'), 2);
    await uzaklas();
  };

  /** Gülistan'ın mektubu: saksağan kâğıdı gümüş sanır. */
  const kapkac = async (i: number) => {
    const han = DURAK.gulistan.yer();
    const varis = DURAK.havva.yer();
    // dalacak yer bulamazsa mektup kazasız varır
    await c.until(() => P.mesgul || (uygun() && f.pos.distanceTo(han) > 125 && f.pos.distanceTo(varis) > 270));
    if (P.mesgul) return;
    let vurdu = await saldiri();
    if (!vurdu) {
      ui.toast(T('Boşa daldı! Dönüp yine gelecek', 'Missed! It is turning for another try'), 2.6);
      await uzaklas(2.2);
      let ara = 0;
      await c.until((dt) => (ara += dt) > 4 && uygun());
      vurdu = await saldiri();
    }
    if (!vurdu) {
      ui.toast(T('Saksağan pes etti', 'The magpie gave up'), 2.6);
      P.saksagan = false;
      await uzaklas();
      return;
    }
    // --- kaptı
    isaretle('g', T('Saksağan mektubu kaptı!', 'The magpie has the letter!'));
    elde = false;
    const tomar = st.tomar(i, M.p)!;
    tomar.scale.setScalar(2.4);
    c.music({ dem: 0.5, erbane: 1, kovala: 0.85 }, 0.8);
    P.gorev = T('Mektubu saksağandan geri al', 'Get the letter back from the magpie');
    P.hedef = { p: V(), label: T('Saksağan', 'Magpie') };
    dis.yaz();
    const at = P.hedef.p;
    // Hevsel'in üstünde kapalı bir yol: kavaklar, boranhaneler, bostanlar
    const raw = ([[372, 178], [440, 262], [505, 236], [566, 306], [545, 392], [468, 424], [402, 372], [356, 282]] as const).map(([x, z]) => {
      let y = WATER_Y;
      for (const [a, b] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) y = Math.max(y, g.world.col.floorAt(x + a, 60, z + b));
      return V(x, y + 9, z);
    });
    const tur = new THREE.CatmullRomCurve3(raw, true, 'centripetal');
    const L = tur.getLength();
    let s = 0;
    for (let k = 0, en = 1e9; k < 60; k++) {
      const q = tur.getPointAt(k / 60).distanceTo(f.pos);
      if (q < en) {
        en = q;
        s = (k / 60) * L;
      }
    }
    const yon = V(Math.sin(f.yaw), 0.25, -Math.cos(f.yaw));
    const p = M.p.clone();
    const on = V();
    let v = 12;
    let m = 0;
    let cool = 0;
    let cry = 2;
    let el = 0;
    await c.until((dt) => {
      el += dt;
      const u = M.p.distanceTo(f.pos);
      v = damp(v, f.perched ? 5.6 : u > 60 ? 6 : u > 34 ? 8.4 : u < 7 ? 13.4 : 11 + 1.4 * Math.sin(el * 0.7), 1.4, dt);
      for (let k = 0; k < 24 && tur.getPointAt(s / L, on).distanceTo(p) < 15; k++) s = (s + 1.4) % L;
      yon.lerp(on.sub(p).normalize(), 1 - Math.exp(-2.4 * dt)).normalize();
      p.addScaledVector(yon, v * dt);
      p.y = Math.max(p.y, g.world.col.floorAt(p.x, p.y + 6, p.z) + 1.6);
      st.steer(M, p, dt, 0.8);
      tomar.position.copy(M.p).add(V(Math.sin(M.yaw) * 0.33, -0.03, -Math.cos(M.yaw) * 0.33));
      tomar.rotation.set(0, -M.yaw, Math.PI / 2);
      at.copy(M.p).y += 0.35 + 0.03 * M.p.distanceTo(g.cam.position);
      if ((cry -= dt) < 0) {
        cry = 3.5 + Math.random() * 3;
        au.play('saksagan', { g: 0.75, at: M.p, ref: 12, rev: 0.3 });
      }
      cool -= dt;
      if (u < 15) m += dt * (u < 9 ? 0.27 : 0.17);
      else m -= dt * 0.01;
      if (f.taklaT >= 0 && cool < 0 && u < 13) {
        cool = 2;
        m += 0.32;
        au.play('saksagan', { g: 0.9, rate: 1.2 });
        au.chime(5);
        g.fx.emit({ kind: 'feather', p: M.p.clone(), n: 7, spread: 0.2, vel: 2, life: 2.4, size: 0.08, gravity: 0.5, drag: 1.6, color: [0.04, 0.05, 0.07] });
      }
      m = clamp(m, 0, 1);
      c.hint = u < 11 && el > 4 ? 'takla' : '';
      ui.meter(m, T('Yakınında kal', 'Stay close'));
      return m >= 1;
    });
    ui.meter(null);
    c.hint = '';
    au.play('saksagan', { g: 1, rate: 1.35 });
    // --- kâğıt açılır, döne döne iner
    st.tomar(null);
    const yaprak = st.ucan(i);
    yaprak.scale.setScalar(2.3);
    const q = M.p.clone();
    const h = V(M.v.x * 0.3, 1.2, M.v.z * 0.3);
    void uzaklas(3.4).catch(() => {});
    P.gorev = T('Mektubu havada yakala', 'Catch the letter in the air');
    P.hedef = { p: q, label: T('Mektup', 'The letter') };
    dis.yaz();
    g.slowmo(0.45, 0.8);
    let islandi = false;
    let isil = 0;
    el = 0;
    await c.until((dt) => {
      el += dt;
      const yer = g.world.col.floorAt(q.x, q.y + 1, q.z);
      h.x = damp(h.x, 1.6 * Math.cos(el * 1.9), 1.1, dt);
      h.z = damp(h.z, 1.6 * Math.sin(el * 1.5), 1.1, dt);
      h.y = damp(h.y, -1.7 + 1.1 * Math.sin(el * 3.6), 2.2, dt);
      q.addScaledVector(h, dt);
      if (q.y < yer + 0.07) {
        q.y = yer + 0.07;
        h.set(0, 0, 0);
        yaprak.rotation.x = damp(yaprak.rotation.x, -Math.PI / 2, 6, dt);
        if (!islandi && Math.abs(yer - WATER_Y) < 0.05) {
          islandi = true;
          iz = izle(iz + 'i');
          g.world.water.ripple(q.x, q.z, 0.5);
        }
      } else yaprak.rotation.set(-1.2 + 0.7 * Math.sin(el * 3.1), el * 1.5, 0.6 * Math.cos(el * 2.6));
      yaprak.position.copy(q);
      if ((isil -= dt) < 0) {
        isil = 0.09;
        g.fx.emit({ kind: 'spark', p: q.clone(), n: 1, spread: 0.3, vel: 0.3, life: 1.1, size: 0.08, color: [1, 0.8, 0.45], glow: 1.6, drag: 1 });
      }
      return f.pos.distanceTo(q) < 3.3 && !dis.yarista();
    });
    st.ucan(null);
    yaprak.visible = false;
    g.slowmo(0.35, 0.4);
    f.boost = Math.max(f.boost, 5);
    au.play('kagit', { g: 1, rev: 0.2 });
    for (let k = 0; k < 3; k++) au.chime(5 + k * 2, 0.5);
    g.fx.emit({ kind: 'spark', p: f.pos.clone(), n: 22, spread: 0.4, vel: 2.4, life: 1.1, size: 0.08, color: [1, 0.8, 0.45], glow: 2, drag: 1.2 });
    ui.toast(islandi ? T('Mektup yine sende. Köşesi gitmiş, bir de ıslanmış', 'You have the letter again, wet and one corner short') : T('Mektup yine sende. Köşesi gitmiş', 'You have the letter again, one corner short'), 3.4);
    st.tomar(i);
    elde = true;
    c.music(CALM, 3);
    P.gorev = GOREV[i];
    P.hedef = { p: varis, label: NAMES.havva };
    P.saksagan = false;
    dis.yaz();
  };

  /** Boranhanenin güvercinleri köprüye dek eşlik eder; dönen işlev onları evine yollar. */
  const yoldas = () => {
    const B = g.world.marks.boranhane;
    const al = g.life.flock.birds
      .filter((q) => q.mode === 'perch' && !q.tame && !q.hidden && B.some((b) => Math.hypot(q.p.x - b.x, q.p.z - b.z) < 9))
      .slice(0, 18)
      .map((q) => ({ q, home: q.home.clone() }));
    for (const { q } of al) q.mode = 'follow';
    let evde = !al.length;
    const don = () => {
      if (evde) return;
      evde = true;
      for (const { q, home } of al) {
        q.home.copy(home);
        q.mode = 'free';
        q.group = -1;
        q.t = -2 - q.seed * 4;
      }
    };
    c.defer(don);
    return don;
  };

  /** Akşam yeli: nehirden damlara esen, kuşu eve taşıyan akıntı. */
  const yel = () => {
    const a = K.pos.clone();
    const b = dam(26, 0, 12);
    const N = 18;
    const xz: [number, number][] = [];
    const ys: number[] = [];
    for (let k = 0; k <= N; k++) {
      const u = k / N;
      const x = lerp(a.x - 16, b.x, u);
      const z = lerp(a.z - 14, b.z, u) + Math.sin(u * Math.PI) * 38;
      let y = 0;
      for (const [p, q] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) y = Math.max(y, g.world.col.floorAt(x + p, 80, z + q));
      xz.push([x, z]);
      ys.push(Math.max(lerp(WATER_Y + 7, R.y + 10, smooth(0, 0.55, u)), y + 9));
    }
    for (let r = 0; r < 4; r++) for (let k = 1; k < N; k++) ys[k] = Math.max(ys[k] - 0.5, (ys[k - 1] + ys[k] * 2 + ys[k + 1]) / 4);
    const pts = xz.map(([x, z], k) => V(x, ys[k], z));
    const s = new Stream(pts, 13, [1.3, 0.86, 0.5], 8);
    g.scene.add(s.root);
    f.currents = [{ pts, r: 15, power: 8 }];
    let eser = true;
    const dur = () => {
      if (!eser) return;
      eser = false;
      g.scene.remove(s.root);
      f.currents = [];
    };
    c.defer(dur);
    return dur;
  };

  // ------------------------------------------------------------------ teslim
  const teslim = async (i: number) => {
    const kim = MEKTUPLAR[i].to as PersonId;
    const p = st.cast[kim];
    const [soz, is] = IS[kim]!;
    const h = iz;
    await c.scene(async () => {
      st.tomar(null);
      st.oku(kim, i);
      au.play('kagit', { g: 0.8, rev: 0.2 });
      await c.say(kim, HAL[i][enAgir(h)], { shot: kare(kim, 'iki', kim === 'bekir' ? -1 : 1) });
      dis.cevir(i + 1 < TASINAN ? MEKTUPLAR[i + 1].vakit : 'gunbatimi', 10);
      c.shot(kare(kim, 'kart', kim === 'mirza' ? -1 : 1));
      await c.wait(0.4);
      await c.mektup(i, h);
      d.n = i + 1;
      d.hal[i] = h;
      save.write();
      st.oku(null);
      p.act = soz;
      if (kim === 'mirza') {
        // sözden önce biraz susar
        p.look = null;
        c.shot(karsi('mirza', 'zelal', -1));
        await c.wait(1.9);
        p.look = st.cast.zelal.headPos(V());
      }
      await soyle(SOZLER[i], kim, h);
      if (i + 1 >= TASINAN) return;
      await bagla(i + 1, p);
      yonel(i + 1);
    }, { leave: i + 1 >= TASINAN, blendOut: 0 });
    p.act = is;
    if (i + 1 < TASINAN) havalan();
  };

  /** Kuşu son teslimin yapıldığı yere koyar: yarım kalan yol oradan sürer. */
  const kaldigiYer = (n: number) => {
    const kim = MEKTUPLAR[n - 1].to as PersonId;
    if (kim === 'haydar') {
      K.z = 520;
      K.update(0, g.time);
      konuk = true;
    }
    if (n === KURUM + 1) K.z = 500;
    const p = DURAK[kim].yer();
    const q = kim === 'haydar' ? V(0.22, 0, 0.9).applyMatrix4(K.root.matrix) : st.cast[kim].root.position;
    c.sit(p, yawTo(p, q));
    st.cast[kim].act = IS[kim]![1];
    st.tomar(n);
    g.life.crowd.gather(p);
    dis.cevir(MEKTUPLAR[n].vakit, 0);
    havalan();
  };

  const tasi = async (i: number) => {
    const kim = MEKTUPLAR[i].to as PersonId;
    const s = DURAK[kim];
    iz = '';
    elde = true;
    P.gorev = GOREV[i];
    const label = NAMES[kim];
    const p = s.yer();
    P.hedef = { p, label };
    P.mesgul = false;
    dis.yaz();
    bekle = kim === 'haydar';
    let bitir = () => {};
    if (i === KURUM) {
      bitir = yoldas();
      void c.wait(1.5).then(() => c.call('havva', T('Benimkiler de gelsin, yolun şenlensin!', 'Take mine along. It’ll be a merrier road!'))).catch(() => {});
    } else if (i === TASINAN - 1) {
      // Zelal dedesinin yanına gelmiş, mektubu bekler
      const q = dam(-0.35, 0, 2.05);
      st.put('zelal', q, Math.atan2(R.x - 2.9 - q.x, R.z + 2.8 - q.z)).look = st.cast.mirza.headPos(V());
      bitir = yel();
      void c.wait(1.5).then(() => c.call('haydar', T('Akşam yeli eve eser. Bin sırtına!', 'The evening wind blows toward home. Ride it!'))).catch(() => {});
    }
    void (i === CALINAN ? kapkac(i) : oyalanma(i)).catch(() => {});
    if (s.ust && f.pos.distanceTo(p) > s.r) {
      // avluya üstünden inilir
      const u = s.ust;
      P.hedef = { p: u, label };
      await c.until(() => !dis.yarista() && ((Math.hypot(f.pos.x - u.x, f.pos.z - u.z) < 13 && f.pos.y > u.y - 9) || f.pos.distanceTo(p) < s.r));
    }
    if (!P.saksagan) P.hedef = { p, label };
    // kelek yürüdüğü için konulacak yer her karede yenilenir
    await c.until(() => !dis.yarista() && !P.saksagan && !(f.perched && konuk) && f.pos.distanceTo(kim === 'haydar' ? kolda() : p) < s.r);
    P.mesgul = true;
    P.hedef = P.gorev = null;
    elde = false;
    c.hint = '';
    ui.objective(null);
    if (kim === 'haydar') {
      konuk = true;
      st.cast.haydar.act = 'idle';
      st.cast.haydar.look = f.pos;
    }
    await c.visit(kim, p, label, s.r + 5);
    bitir();
    await teslim(i);
  };

  // ------------------------------------------------------------------ başlangıç: Zelal'in mektubu
  const acilis = async () => {
    P.mesgul = true;
    const kus = dam(-0.15, 0.03, 2.35);
    const z = dam(0.95, 0, 1.75);
    st.put('zelal', z, Math.atan2(kus.x - z.x, kus.z - z.z));
    st.oku('zelal', 0);
    dis.cevir('sabah', 0);
    c.sit(kus, yawTo(kus, z));
    g.control = false;
    ui.hud(false);
    ui.letterbox(true);
    ui.objective(null);
    c.shot(glide([R.x + 0.7, R.y + 2.0, R.z + 6.6], [R.x + 0.1, R.y + 1.45, R.z + 5.5], [R.x - 0.9, R.y + 0.7, R.z + 1.9], [R.x - 0.7, R.y + 0.75, R.z + 1.9], 7, 46, 42));
    await c.wait(0.9);
    await c.card('', T('Güvercin Postası', 'Pigeon Post'), T('Altı mektup, bir küçük kanat', 'Six letters, one small wing'));
    await c.scene(async () => {
      await c.say('zelal', T('Boran, gel! Türküyü deftere yazıyorum ama bir yerde takıldım.', 'Boran, come! I’m writing the song in my notebook, but I’m stuck.'), { cam: 'iki', side: -1 });
      st.oku(null);
      st.cast.zelal.act = 'idle';
      st.cast.zelal.look = f.pos;
      await c.say('zelal', T('Şunu Hanna Usta’ya götür. Postacı kapı kapı oyalanır, sen damların üstünden geçersin.', 'Take this to Master Hanna. The postman dawdles at every door. You just go over the roofs.'), { cam: 'yuz' });
      await bagla(0, st.cast.zelal);
      await c.say('zelal', T('Duvara çarpma, kâğıt kırışır. Suya da değme.', 'Don’t bump into walls, the paper creases. And don’t touch the water.'), { cam: 'yuz', side: -1 });
      yonel(0);
    }, { blendOut: 0 });
    havalan();
  };

  // ------------------------------------------------------------------ akşam sofrası
  const aksam = () => dis.vakit() === 'gunbatimi' || dis.vakit() === 'gece';
  const tasKoy = () => {
    st.tasKus.position.copy(dam(8.08, 0.75, -0.52));
    st.tasKus.rotation.y = Math.PI * 0.86;
    st.tasKus.visible = true;
  };
  /** Postadan geriye kalanlar: ikinci kurdele ve taş arkadaş */
  const kalanlar = () => {
    g.player.bird.cift = true;
    if (st.cast.zelal.fiyonk) st.cast.zelal.fiyonk.visible = false;
    tasKoy();
  };
  const sofra = async () => {
    P.mesgul = true;
    g.control = false;
    ui.hud(false);
    ui.letterbox(true);
    ui.objective(null);
    await c.fade(1, 0.9);
    dis.cevir('gunbatimi', 0);
    st.sofra();
    K.z = ISKELE;
    K.speed = 0;
    konuk = false;
    const zelal = st.cast.zelal;
    const kus = dam(-0.42, 0.03, 2.62);
    c.sit(kus, yawTo(kus, zelal.root.position));
    for (const [a, b] of [['gulistan', 'hanna'], ['hanna', 'gulistan'], ['havva', 'bekir'], ['bekir', 'havva'], ['haydar', 'mirza']] as const) st.cast[a].look = st.cast[b].headPos(V());
    c.music({ dem: 0.8, baglama: 0.9, kaval: 0.6, mey: 0.5, erbane: 0.35 }, 2);
    c.shot(topluca(glide([R.x + 7.6, R.y + 3.7, R.z - 2.2], [R.x + 4.9, R.y + 1.95, R.z - 0.75], [R.x - 1.3, R.y + 0.8, R.z + 2.9], [R.x - 1.5, R.y + 0.85, R.z + 2.9], 6.5, 46, 41)));
    void c.fade(0, 1.4).catch(() => {});
    await c.wait(4.6);
    await c.scene(async () => {
      await c.say('gulistan', T('Hanna, kırk birinci yaprağı gözümün önünde oyacaksın.', 'Hanna, the forty-first petal you will carve where I can see you.'), { shot: ikili('hanna', 'gulistan', 1) });
      await c.say('hanna', T('Kahveyi sen getirirsen elim yine kayar.', 'If you bring the coffee, my hand will slip again.'), { shot: karsi('hanna', 'gulistan', 1) });
      tasKoy();
      await c.say('hanna', T('Zelal, senin taşı da korkuluğa koydum. Boran’ın canı sıkılmasın.', 'Zelal, your stone is on the parapet. Now Boran won’t be bored.'), { shot: glide([R.x + 6.5, R.y + 1.15, R.z - 1.5], [R.x + 6.75, R.y + 1.1, R.z - 1.25], [R.x + 8.08, R.y + 0.9, R.z - 0.52], [R.x + 8.08, R.y + 0.9, R.z - 0.52], 5, 30, 26) });
      await c.say('havva', T('Ben karpuz çizdim, bu yumurta okumuş!', 'I drew a melon and he read an egg!'), { shot: karsi('havva', 'bekir', 1, 1.7) });
      await c.say('bekir', d.hal[KURUM]?.includes('i') ? T('Islaktı. Kuş şahidim.', 'It was wet. The bird is my witness.') : T('Yumurtaya benziyordu.', 'It looked like an egg.'), { shot: karsi('bekir', 'havva', 1) });
      const mirza = st.cast.mirza;
      mirza.act = 'idle';
      mirza.look = st.cast.haydar.headPos(V());
      await c.say('haydar', T('Hava nasıl baba?', 'How’s the weather, Father?'), { shot: ikili('mirza', 'haydar', -1) });
      await c.say('mirza', T('Güzel oğul. Çok güzel.', 'Fair, my son. Very fair.'), { shot: karsi('mirza', 'haydar', -1) });
      zelal.look = f.pos;
      await c.say('zelal', T('Herkes geldi, bir mektup kaldı. Bu senin Boran.', 'Everyone is here, and there is one letter left. This one is yours, Boran.'), { cam: 'iki', side: -1 });
      // yedinci mektup
      st.oku('zelal', TASINAN);
      zelal.look = null;
      c.shot(karsi('zelal', 'mirza', -1));
      await c.wait(0.5);
      await c.mektup(TASINAN, '', 'orta');
      st.oku(null);
      // öteki kurdele
      zelal.act = 'hold';
      const elde = () => zelal.spine.localToWorld(V(0, 0.22, 0.27));
      const bak = -zelal.root.rotation.y + Math.PI + 2.2;
      g.player.setPuppet(() => ({ p: elde(), yaw: bak, pitch: 0, roll: 0, speed: 0, flap: false, perched: true }));
      c.shot(karsi('zelal', 'mirza', -1, 1.5));
      await c.wait(1.3);
      c.shot(ayak(-1, 0.74, 0.07));
      await c.wait(0.8);
      kalanlar();
      d.n = MEKTUPLAR.length;
      save.write();
      au.play('kagit', { g: 0.35, rate: 1.5 });
      for (let k = 0; k < 4; k++) au.chime(4 + k * 2, 0.45);
      await c.wait(2.4);
      mirza.look = f.pos;
      await c.say('mirza', T('Türkü bitti sanmıştım. Meğer yeni gelene yer bırakmış.', 'I thought the song was finished. It was only leaving room for whoever came next.'), { shot: karsi('mirza', 'zelal', -1) });
      zelal.look = f.pos;
      await c.say('zelal', T('Bu kıtayı ben yazdım. Herkes söylesin.', 'I wrote this verse. Everybody sing.'), { shot: karsi('zelal', 'mirza', -1, 1.4) });
      // savuruş: gün batımına
      ui.canSkip(false);
      zelal.root.rotation.y = -Math.PI / 2 - 0.25;
      zelal.look = null;
      zelal.act = 'toss';
      for (const id of ['hanna', 'gulistan', 'havva', 'bekir', 'haydar'] as const) st.cast[id].look = f.pos;
      mirza.act = 'sing';
      const y0 = -1.32;
      c.shot(topluca(glide([R.x + 1.85, R.y + 0.62, R.z + 1.3], [R.x + 2.1, R.y + 0.5, R.z + 1.15], [R.x - 0.15, R.y + 1.4, R.z + 2.8], [R.x - 4.4, R.y + 4.3, R.z + 1.8], 2, 50, 56)));
      au.play('kanat', { g: 0.6, rev: 0.3 });
      c.music({ dem: 1, erbane: 1, baglama: 1, kaval: 0.9, mey: 0.7, koro: 0.9 }, 1.2);
      await c.wait(0.42);
      const p0 = elde();
      let bitti = false;
      g.player.setPuppet((t) => {
        const k = Math.min(1, t / 1.15);
        bitti = k >= 1;
        return { p: V(p0.x + Math.sin(y0) * k * 7, p0.y + 0.4 + Math.sin(k * 1.5) * 4.4, p0.z - Math.cos(y0) * k * 7), yaw: y0, pitch: 0.75 * (1 - k * 0.7), roll: 0, speed: 11, flap: true };
      });
      await c.until(() => bitti);
      g.player.setPuppet(null);
      f.place(f.pos.clone(), y0, 0.22, 13);
      f.flapping = 1;
      zelal.act = 'wave';
    }, { blendOut: 1.4 });
    // --- altıncı kıta, uçarken
    ui.hud(false);
    for (const id of ['hanna', 'gulistan', 'havva', 'haydar'] as const) st.cast[id].talking = 0.7;
    const F = g.life.flock;
    const suru: Boid[] = [];
    for (let k = 0; k < (g.q.tier === 'low' ? 24 : 46); k++) {
      const a = Math.random() * Math.PI * 2;
      suru.push(F.add(dam(Math.cos(a) * (14 + Math.random() * 16), 3 + Math.random() * 7, Math.sin(a) * (14 + Math.random() * 16)), { mode: 'follow', group: -1, t: -99 }));
    }
    c.defer(() => F.remove((b) => suru.includes(b)));
    au.play('kanat', { g: 0.8, rev: 0.4 });
    ui.verse(ALTINCI, 0);
    await c.wait(1.2);
    for (let k = 1; k <= ALTINCI.length; k++) {
      ui.verse(ALTINCI, k);
      ui.pluck(k, 1);
      const ses = c.dize('zelal', ALTINCI[k - 1]);
      await c.wait(Math.max(k === ALTINCI.length ? 5.6 : 4.2, ses + 0.5));
    }
    ui.verse(null);
    for (const id of ['hanna', 'gulistan', 'havva', 'haydar'] as const) st.cast[id].talking = 0;
    st.cast.mirza.act = 'saz';
    st.cast.zelal.act = 'idle';
    await c.wait(0.8);
    ui.title(T('Güvercin Postası', 'Pigeon Post'), T('Bütün mektuplar yerini buldu', 'Every letter found its way'));
    au.play('perde', { g: 0.7, rev: 0.7 });
    await c.wait(4.8);
    ui.title(null);
    await c.wait(1.2);
    ui.hud(true);
    c.music(CALM, 6);
    // eşlik edenler damdaki kümese döner
    suru.forEach((b, k) => {
      b.home.copy(dam(-6.5 + (k % 9) * 1.45, 0.75 + 0.13, k % 2 ? 6.86 : -6.6));
      b.home.y = g.world.col.floorAt(b.home.x, R.y + 3, b.home.z) + 0.13;
      b.mode = 'free';
      b.t = -2 - b.seed * 6;
    });
  };

  /** Her şeyden sonra: gündüz herkes işinde, akşam herkes damda. */
  const sonrasi = () => {
    P.mesgul = false;
    P.hedef = P.gorev = null;
    dis.yaz();
    const damda = dam(0, 1, 0);
    c.every(() => {
      const iste = aksam();
      if (iste === toplu || P.mesgul) return;
      // yer değiştirme kimsenin gözü önünde olmaz
      const k = g.cam.position;
      if (k.distanceTo(damda) < 180 || Object.values(DURAK).some((q) => q.yer().distanceTo(k) < 110)) return;
      yerlestir(iste);
    });
  };
  let toplu = false;
  const yerlestir = (hep: boolean) => {
    toplu = hep;
    if (hep) {
      st.sofra();
      K.z = ISKELE;
      K.speed = 0;
    } else {
      st.home();
      st.cast.mirza.act = 'saz';
      K.root.visible = true;
    }
    kalanlar();
  };

  // ------------------------------------------------------------------ akış
  st.cast.mirza.act = 'saz';
  const akis = async () => {
    if (d.n >= MEKTUPLAR.length) {
      yerlestir(false);
      sonrasi();
      return;
    }
    if (d.n === 0) await acilis();
    else if (d.n < TASINAN) kaldigiYer(d.n);
    while (d.n < TASINAN) await tasi(d.n);
    await sofra();
    toplu = true;
    sonrasi();
  };
  akis().catch((e) => {
    if (!(e instanceof Cancelled)) throw e;
  });
  c.defer(() => {
    ui.mektup(null);
    M.hidden = true;
  });
  return P;
}
/** Serbest uçuşun durgun müziği */
export const CALM = { dem: 0.7, erbane: 0.55, baglama: 0.7, kaval: 0.5, mey: 0.35 };
