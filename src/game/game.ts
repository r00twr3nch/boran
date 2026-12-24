import * as THREE from 'three';
import { clamp, damp, sat, smooth } from '../core/math';
import { Input } from '../core/input';
import { Governor } from '../core/governor';
import { makeQuality, type Quality, type Tier } from '../core/quality';
import { Pipeline } from '../render/pipeline';
import { U } from '../render/shared';
import { MOODS, Sky, lerpMood, type Mood, type MoodName } from '../render/sky';
import { bakeWaves } from '../render/waves';
import { bakeDetail, bakeLeaves, bakeNoise, bakeSurfaces } from '../render/textures';
import { World } from '../world/world';
import { RIVER_F, WATER_Y, cityDist } from '../world/layout';
import { Particles } from '../fx/particles';
import { Ambient } from '../fx/ambient';
import { Smoke } from '../fx/smoke';
import { Fires, Lamps } from '../fx/fire';
import { Storm } from '../fx/storm';
import { Gate, Thread } from '../fx/gates';
import { NO_STICK, type Stick } from '../bird/flight';
import { Life } from '../life/life';
import { CameraRig } from './camera';
import { Ortu } from '../world/ortu';
import { Player } from './player';
import { Yoklama } from './yoklama';

export interface System {
  update(dt: number, t: number): void;
}

/** Bütün sistemlerin toplandığı yer: sahne, döngü, hava geçişleri, dinamik çözünürlük. */
export class Game {
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 14000);
  readonly input: Input;
  readonly q: Quality;
  sky!: Sky;
  pipe!: Pipeline;
  world!: World;
  player!: Player;
  rig!: CameraRig;
  yoklama!: Yoklama;
  life!: Life;
  fx = new Particles();
  ambient!: Ambient;
  smoke!: Smoke;
  fires!: Fires;
  storm = new Storm();
  thread = new Thread();
  gates: Gate[] = [];
  systems: System[] = [];
  time = 0;
  timeScale = 1;
  paused = false;
  running = false;
  private slowT = 0;
  private slowK = 1;
  /** Menü ve sinematikte oyuncu girdisi kapalıdır. */
  control = false;
  /** Test/otomatik pilot: verilirse gerçek girdinin yerine geçer. */
  pilot: ((dt: number) => Stick) | null = null;
  fade = 0;
  fadeTarget = 0;
  fadeRate = 1;
  rainLens = 0;
  private moodA: Mood = { ...MOODS.safak };
  private moodB: Mood = { ...MOODS.safak };
  private moodT = 1;
  private moodDur = 1;
  private skyAge = 0;
  private last = 0;
  readonly gov = new Governor();
  autoScale = true;
  onFrame: (dt: number) => void = () => {};
  readonly focus = new THREE.Vector3();
  private occl = 1;
  private occlT = 0;
  private frustum = new THREE.Frustum();
  private vm = new THREE.Matrix4();

  constructor(readonly canvas: HTMLCanvasElement, readonly r: THREE.WebGLRenderer, tier: Tier, texSize?: number) {
    this.q = makeQuality(tier);
    if (texSize) this.q.texture = texSize;
    this.input = new Input(canvas);
    r.autoClear = false;
    r.toneMapping = THREE.NoToneMapping;
    r.info.autoReset = false;
  }

  async load(progress: (f: number, label: string) => Promise<void>) {
    const { r, q, scene } = this;
    U.uNoise.value = bakeNoise(r);
    U.uWave.value = bakeWaves(r, q.texture < 512 ? 256 : 512, q.tier === 'low' ? 4 : 8);
    U.uDetail.value = bakeDetail(r, q.tier === 'low' ? 256 : 512);
    const tex = await bakeSurfaces(r, q.texture, (f) => progress(f * 0.12, 'tex'));
    this.sky = new Sky(r, scene);
    this.sky.apply(this.moodA, 0, true);
    this.pipe = new Pipeline(r, scene, this.cam, q, WATER_Y);
    this.world = new World(q);
    await this.world.build(tex, bakeLeaves(r), this.pipe.reflection, (f, l) => progress(0.12 + f * 0.7, l ?? ''));
    scene.add(this.world.root);
    this.pipe.casters = this.world.casters;
    this.player = new Player(this.world.col, this.fx, this.world.water, new Ortu(this.world.foliage.spots));
    this.pipe.casters.push(...this.player.bird.casters);
    this.player.engel = (x, y, z, ust) => this.world.col.yolKapali(x, y, z, ust);
    this.rig = new CameraRig(this.cam, this.world.col);
    this.yoklama = new Yoklama(r, scene, (x, z) => this.world.terrain.floor(x, z));
    this.ambient = new Ambient(q.tier === 'low' ? 160 : 420, q.tier === 'low' ? 1400 : q.tier === 'medium' ? 3000 : 5200);
    this.fires = new Fires(140, q.tier === 'low' ? 1 : q.tier === 'ultra' ? 4 : 3);
    scene.add(this.player.bird.root, ...this.player.bird.ribbonMeshes, ...this.player.trails.map((t) => t.strip.mesh), this.fx.mesh, this.ambient.root, this.fires.root, this.storm.root, this.thread.strip.mesh);
    const lamps = [...this.world.city.lamps, ...this.world.marks.lamps, ...this.world.kirsal.lamps].map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.smoke = new Smoke([...this.world.city.smokes, ...this.world.kirsal.smokes]);
    scene.add(new Lamps(lamps, this.fires.uE).mesh, this.smoke.mesh);
    await progress(0.86, 'kuslar');
    this.life = new Life(this);
    this.systems.push(this.life);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  /**
   * Perde kapalıyken her şeyi ekran kartına hazırlar: gölgelendiriciler derlenir, bütün örgüler yüklenir.
   * Böylece fırtına, ateş ya da uzak bir mahalle ilk görüldüğünde oyun takılmaz.
   */
  async prepare(progress: (f: number) => Promise<void>) {
    const { r, scene } = this;
    const gate = new Gate(new THREE.Vector3(0, -900, 0), new THREE.Vector3(0, 0, 1), 1);
    scene.add(gate.root);
    const undo: (() => void)[] = [() => scene.remove(gate.root)];
    const seen = new Set<THREE.BufferGeometry>();
    // gizli ne varsa görünür olur, her örgüden tek üçgen çizilir
    scene.traverse((o) => {
      if (!o.visible) {
        o.visible = true;
        undo.push(() => (o.visible = false));
      }
      const m = o as THREE.InstancedMesh;
      const geo = m.geometry;
      if (!geo) return;
      if (m.frustumCulled) {
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        m.frustumCulled = false;
        undo.push(() => (m.frustumCulled = true));
      }
      if (m.isInstancedMesh) {
        const n = m.count;
        m.count = 1;
        undo.push(() => (m.count = n));
      }
      if (seen.has(geo)) return;
      seen.add(geo);
      const { start, count } = geo.drawRange;
      geo.setDrawRange(start, 3);
      undo.push(() => geo.setDrawRange(start, count));
      const ig = geo as THREE.InstancedBufferGeometry;
      if (ig.isInstancedBufferGeometry) {
        const n = ig.instanceCount;
        ig.instanceCount = 1;
        undo.push(() => (ig.instanceCount = n));
      }
    });
    let ready = false;
    void this.pipe.compile().then(() => (ready = true));
    const t0 = performance.now();
    while (!ready && performance.now() - t0 < 40000) {
      const P = r.info.programs as unknown as { isReady(): boolean }[];
      await progress((0.85 * P.filter((p) => p.isReady()).length) / P.length);
      await new Promise((ok) => setTimeout(ok, 40));
    }
    await progress(0.9);
    const p = this.pipe.post;
    const { focus, aperture } = p;
    p.focus = 5;
    p.aperture = 0.4;
    this.pipe.render(MOODS.sabah, this.focus, true, 0);
    p.focus = focus;
    p.aperture = aperture;
    this.yoklama.hazirla(this.focus);
    while (undo.length) undo.pop()!();
    this.pipe.cut();
  }

  resize() {
    const w = Math.max(1, innerWidth);
    const h = Math.max(1, innerHeight);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.pipe.setSize(w, h);
  }

  /** Oyuncunun kuşu konar: hedef, çizilen yüzeye göre birkaç kare içinde kesinleşir. */
  kon(at: THREE.Vector3) {
    const p = this.player;
    const l = p.land(at);
    const { col } = this.world;
    if (col.dalda(at)) return; // yaprak ölçülmez, tacın tepesi bellidir
    const kapali = col.cast(p.pos, new THREE.Vector3(0, 1, 0), 14, 0) < 14;
    void this.yoklama.bak(at, col.waterY + 0.1, Math.max(p.pos.y, at.y + 1.6) + 0.2, kapali).then((y) => y && p.oturt(l, y));
  }

  private olcum = false;
  /** Konmuş kuş yürüdükçe çevresinin çizilen yüzeyini ölçer */
  private cevrele() {
    const p = this.player;
    const f = p.flight;
    if (!f.perched || p.puppet || this.olcum || this.world.col.dalda(f.pos)) return;
    const c = p.cevre?.p;
    if (c && Math.hypot(c.x - f.pos.x, c.z - f.pos.z) < 1 && Math.abs(c.y - f.pos.y) < 0.5) return;
    this.olcum = true;
    const at = f.pos.clone();
    void this.yoklama.cevre(at).then((y) => {
      this.olcum = false;
      if (y && f.pos.distanceTo(at) < 2) p.gor(y);
    });
  }

  /** Havayı ve ışığı `sec` saniyede hedefe taşır. */
  setMood(name: MoodName | Mood, sec = 0) {
    const m = typeof name === 'string' ? MOODS[name] : name;
    this.moodA = sec > 0 ? this.mood : m;
    this.moodB = m;
    this.moodDur = Math.max(0.001, sec);
    this.moodT = sec > 0 ? 0 : 1;
    if (sec <= 0) {
      this.sky.apply(m, 0, true);
      this.pipe.cut();
    }
  }
  get mood(): Mood {
    return this.moodT >= 1 ? this.moodB : lerpMood(this.moodA, this.moodB, smooth(0, 1, this.moodT));
  }
  get moodTarget() {
    return this.moodB;
  }
  private kept: { a: Mood; b: Mood; t: number; dur: number } | null = null;
  /** Geçici ışık denemesinden önce havayı, sürmekte olan geçişiyle birlikte saklar. */
  keepMood() {
    this.kept = { a: this.moodA, b: this.moodB, t: this.moodT, dur: this.moodDur };
  }
  restoreMood() {
    if (!this.kept) return;
    const { a, b, t, dur } = this.kept;
    this.kept = null;
    this.moodA = a;
    this.moodB = b;
    this.moodT = t;
    this.moodDur = dur;
    this.sky.apply(this.mood, 0, true);
    this.pipe.cut();
  }
  addGate(g: Gate) {
    this.gates.push(g);
    g.onPass = () => this.input.rumble(0.1, 0.45, 130);
    this.scene.add(g.root);
    return g;
  }
  clearGates() {
    for (const g of this.gates) this.scene.remove(g.root);
    this.gates.length = 0;
  }
  cut() {
    this.pipe.cut();
    this.player.trails.forEach((t) => t.reset());
  }

  /** Vurgu anı: zaman kısa süre ağırlaşır. */
  slowmo(k: number, sec: number) {
    this.slowK = k;
    this.slowT = sec;
  }

  start() {
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const raw = now - this.last;
      this.last = now;
      if (document.hidden) return;
      this.tune(raw);
      this.frame(Math.min(raw / 1000, 1 / 18));
    };
    requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
  }

  private tune(ms: number) {
    if (!this.autoScale || !this.gov.step(ms)) return;
    this.pipe.scale = this.gov.scale;
    this.lighten(this.gov.shed);
    this.resize();
  }
  /** Sahne yükünü kısar: 1 gölge ve ayrıntı mesafesi, 2 yansıma ve ot, 3 ekran efektleri ve hacimsel bulut. */
  lighten(k: number) {
    const w = this.world;
    this.pipe.shed(k);
    // kuşun üstünden geçtiği mahalle her kademede ayrıntılı kalır (parça 118 m)
    w.reach = Math.max([1, 0.7, 0.55, 0.5][k], Math.min(1, 125 / this.q.cityLod));
    w.foliage.reach([1, 0.62, 0.42, 0.32][k]);
    if (w.grass) w.grass.keep([1, 0.6, 0.25, 0][k]);
  }

  frame(dtReal: number) {
    this.input.update();
    this.onFrame(dtReal);
    this.slowT -= dtReal;
    this.timeScale = damp(this.timeScale, this.slowT > 0 ? this.slowK : 1, this.slowT > 0 ? 22 : 5, dtReal);
    const dt = this.paused ? 0 : dtReal * this.timeScale;
    if (dt > 0) this.simulate(dt);
    this.fade = this.fadeTarget > this.fade ? Math.min(this.fadeTarget, this.fade + dtReal * this.fadeRate) : Math.max(this.fadeTarget, this.fade - dtReal * this.fadeRate);
    this.render(dtReal);
    this.input.endFrame();
  }

  private basili = true;
  private elde = 0;
  /**
   * Konmuş kuş, kanat tuşu bir kez bırakılmadan ve kumanda yarım saniye oyuncuda kalmadan havalanmaz:
   * sözü boşlukla geçen ya da çırparak konan parmak kuşu istemeden kaldırmasın.
   */
  private bekle(live: boolean, dt: number) {
    const kon = this.player.flight.perched;
    if (!live || !kon) this.basili = true;
    else if (!this.input.flap) this.basili = false;
    this.elde = live ? this.elde + dt : 0;
    return kon && (this.basili || this.elde < 0.5);
  }

  simulate(dt: number) {
    this.time += dt;
    U.uTime.value = this.time;
    const i = this.input;
    const live = this.control && !this.rig.cinematic;
    const dur = this.bekle(live, dt);
    const yerde = live && this.player.flight.perched;
    const s: Stick = this.pilot ? this.pilot(dt) : live ? { turn: yerde ? i.bakX : i.turn, pitch: yerde ? i.bakY : i.pitch, lookX: i.lookX, lookY: i.lookY, flap: i.flap && !dur, dive: i.dive, takla: i.takla && !dur } : { ...NO_STICK };
    // hava
    if (this.moodT < 1) {
      this.moodT = Math.min(1, this.moodT + dt / this.moodDur);
      this.skyAge += dt;
      if (this.skyAge > 0.12 || this.moodT >= 1) {
        this.sky.apply(this.mood, this.skyAge, this.moodT >= 1);
        this.skyAge = 0;
      }
    }
    const m = this.sky.mood;
    U.uCloudSh.value.z += dt * 0.0035 * m.wind;
    U.uCloudSh.value.w += dt * 0.0012 * m.wind;
    this.pipe.drift.x += dt * 9 * m.wind;
    this.pipe.drift.y += dt * 3 * m.wind;
    // fırtına rüzgârı kuşu savurur
    const f = this.player.flight;
    const g = m.storm;
    f.wind.set(Math.sin(this.time * 0.9) * 3.1 + Math.sin(this.time * 2.3) * 1.7, Math.sin(this.time * 1.4 + 1) * 1.5, Math.cos(this.time * 0.7) * 2.6 + Math.sin(this.time * 2.9) * 1.4).multiplyScalar(g);
    for (const y of this.systems) y.update(dt, this.time);
    this.player.update(s, dt, yerde ? { x: i.yuruX, y: i.yuruY, kos: i.dive, izle: i.device !== 'keyboard' && !i.bakX } : null);
    if (live) this.cevrele();
    this.rig.update(f, dt, g, f.rush);
    this.gates = this.gates.filter((x) => {
      const keep = x.update(dt, m.exposure);
      if (!keep) this.scene.remove(x.root);
      return keep;
    });
    this.fx.update(dt);
    this.storm.rate = g > 0.6 ? 1 : 0;
    this.storm.update(dt, this.cam.position, this.pipe.clouds, m.cloudBase);
    this.surround(dt);
    this.thread.update(f.pos, f.dir, this.time, dt, m.exposure);
    const p = this.pipe.post;
    const sp = f.perched ? 0 : smooth(18, 37, f.speed) * 0.7 + f.rush * 0.18 + (f.taklaT >= 0 ? 0.15 : 0);
    p.speed = damp(p.speed, this.rig.cinematic ? 0 : sp, 5, dt);
    p.focus = this.rig.focus;
    p.aperture = this.rig.aperture;
  }

  /** Zaman durmuşken ışığı, ateşi ve havayı kameraya uydurur (fotoğraf modu). */
  still() {
    this.occlT = 0;
    this.surround(0);
    this.pipe.post.speed = 0;
  }

  /** Kameranın çevresi: ateş, yağmur ve toz, güneş parlaması, yüz ışığı. */
  private surround(dt: number) {
    const m = this.sky.mood;
    this.fires.update(this.cam.position, dt, m.exposure, this.time);
    const aboveClouds = smooth(m.cloudBase - 20, m.cloudBase + 60, this.cam.position.y);
    const rain = sat((m.storm - 0.35) / 0.65) * (1 - aboveClouds);
    const lens = rain * (this.rig.cinematic ? 0.4 : 1);
    this.rainLens = dt > 0 ? damp(this.rainLens, lens, 1.5, dt) : lens * 0.5;
    // tandır ve soba sabah akşam yanar; öğlen seyrelir, sağanakta dağılır
    this.smoke.amount.value = (1 - 0.6 * smooth(18, 46, m.sunEl) * (1 - sat(m.night))) * (1 - 0.65 * rain);
    this.ambient.update(this.cam.position, dt, rain, (1 - rain) * (m.night > 0.5 ? 0.35 : 1));
    this.occlT -= dt;
    if (this.occlT <= 0) {
      this.occlT = 0.07;
      this.occl = this.world.col.cast(this.cam.position, U.uSunDir.value, 420, 0) >= 419 ? 1 : 0;
    }
    const p = this.pipe.post;
    p.flare = dt > 0 ? damp(p.flare, this.occl * (1 - m.storm), 9, dt) : this.occl * (1 - m.storm);
    p.rain = this.rainLens;
    const nt = m.night > 0.5;
    U.uFill.value.set(1, nt ? 0.7 : 0.94, nt ? 0.48 : 0.86).multiplyScalar((this.rig.fill * (nt ? 0.62 : 0.34)) / m.exposure);
  }

  private waterSeen() {
    const c = this.cam;
    if (!this.pipe.reflects || c.position.y > 420) return false;
    this.frustum.setFromProjectionMatrix(this.vm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    const s = new THREE.Sphere(new THREE.Vector3(), 60);
    const inside = cityDist(c.position.x, c.position.z);
    for (const p of RIVER_F) {
      if (Math.abs(p[1] - c.position.z) > 1300) continue;
      s.center.set(p[0], WATER_Y, p[1]);
      s.radius = p[2] + 40;
      if (inside > 0 && c.position.y < 10 + (58 * inside) / Math.max(1, Math.hypot(p[0] - c.position.x, p[1] - c.position.z) + s.radius - inside)) continue; // surun arkasında
      if (this.frustum.intersectsSphere(s)) return true;
    }
    return false;
  }

  render(dt = 1 / 60) {
    const c = this.cam;
    c.updateMatrixWorld();
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    if (this.rig.cinematic) this.focus.copy(c.position).addScaledVector(c.getWorldDirection(new THREE.Vector3()), 9);
    else this.focus.copy(this.player.flight.pos);
    U.uFocus.value.copy(this.rig.cinematic ? this.focus : this.player.flight.pos);
    U.uYak.value = this.rig.cinematic || this.paused ? 0 : 1;
    this.world.update(c.position, this.focus);
    this.pipe.post.fade = clamp(this.fade, 0, 1);
    this.r.info.reset();
    this.pipe.render(this.sky.mood, this.focus, this.waterSeen(), dt);
    this.world.water.update(this.pipe.reflection, this.cam.position);
  }
}
