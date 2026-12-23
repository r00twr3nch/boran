/** Metin çifti: Türkçe asıl, İngilizce çeviri. */
export type T = { tr: string; en: string };
export const T = (tr: string, en: string): T => ({ tr, en });
export type Lang = 'tr' | 'en';
export const i18n = {
  lang: 'tr' as Lang,
  listeners: new Set<() => void>(),
  set(l: Lang) {
    this.lang = l;
    document.documentElement.lang = l;
    for (const f of this.listeners) f();
  },
};
export const tx = (t: T | string) => (typeof t === 'string' ? t : t[i18n.lang]);

export const M = {
  cont: T('Devam et', 'Continue'),
  start: T('Başla', 'Begin'),
  fresh: T('Baştan başla', 'Start over'),
  chapters: T('Bölümler', 'Chapters'),
  free: T('Serbest uçuş', 'Free flight'),
  book: T('Defter', 'Notebook'),
  photo: T('Fotoğraf', 'Photo mode'),
  bookFound: T('Deftere yazıldı', 'Added to the notebook'),
  bookHint: T('Yakınından geçtiğin yerler buraya yazılır.', 'Places you fly past are written down here.'),
  races: T('Yarışlar', 'Races'),
  noTime: T('Henüz uçulmadı', 'Not flown yet'),
  settings: T('Ayarlar', 'Settings'),
  controls: T('Kontroller', 'Controls'),
  resume: T('Uçmaya dön', 'Back to the sky'),
  restart: T('Bölümü yeniden başlat', 'Restart chapter'),
  toMenu: T('Ana menü', 'Main menu'),
  back: T('Geri', 'Back'),
  paused: T('Mola', 'Paused'),
  skip: T('geç', 'skip'),
  quality: T('Görüntü', 'Graphics'),
  auto: T('Otomatik', 'Automatic'),
  low: T('Düşük', 'Low'),
  medium: T('Orta', 'Medium'),
  high: T('Yüksek', 'High'),
  ultra: T('En yüksek', 'Ultra'),
  qualityNote: T('Görüntü değişikliği için oyun yeniden yüklenir.', 'Changing graphics reloads the game.'),
  sens: T('Bakış hassasiyeti', 'Look sensitivity'),
  invert: T('Dikey ekseni ters çevir', 'Invert vertical axis'),
  volume: T('Ses', 'Volume'),
  music: T('Müzik', 'Music'),
  sfx: T('Efektler', 'Effects'),
  shake: T('Kamera sarsıntısı', 'Camera shake'),
  rumble: T('Titreşim', 'Vibration'),
  lang: T('Dil', 'Language'),
  on: T('Açık', 'On'),
  off: T('Kapalı', 'Off'),
  locked: T('Henüz açılmadı', 'Not yet unlocked'),
  towers: T('burç', 'towers'),
  flap: T('Kanat çırp', 'Flap'),
  dive: T('Dalış', 'Dive'),
  takla: T('Takla', 'Tumble'),
  land: T('Kon', 'Land'),
  steer: T('Yön', 'Steer'),
  steerTouch: T('Sol yarıda parmağını sürükle, o yöne uç', 'Drag on the left half to steer'),
  look: T('Bakış ve yön', 'Look and steer'),
  pauseK: T('Mola', 'Pause'),
  far: T('m', 'm'),
  sound: T('Kulaklıkla oynayın.', 'Best with headphones.'),
  hintClick: T('Bakış için ekrana tıklayın', 'Click to capture the mouse'),
  dictHead: T('boran', 'boran'),
  dictA: T('Rüzgâr, şimşek ve sağanakla birlikte gelen fırtına.', 'A storm that comes with wind, lightning and sudden rain.'),
  dictB: T('Diyarbakır’da yabani güvercin. Onlar için yapılan kulelere boranhane denir.', 'In Diyarbakır, the wild pigeon. The towers built for them are called boranhane.'),
  noGl: T('Bu oyun WebGL 2 gerektiriyor. Tarayıcınızı güncelleyin ya da donanım hızlandırmayı açın.', 'This game needs WebGL 2. Update your browser or turn on hardware acceleration.'),
  lost: T('Ekran kartıyla bağlantı koptu. İlerlemen kayıtlı.', 'The connection to the graphics card was lost. Your progress is saved.'),
  reload: T('Yeniden yükle', 'Reload'),
  loadFail: T('Şehir yüklenemedi. Sayfayı yenileyin.', 'The city could not load. Refresh the page.'),
  place: T('Diyarbakır, bin dokuz yüz altmışlar. Bir güvercin, yarım kalmış bir türkü.', 'Diyarbakır, the nineteen-sixties. One pigeon, one unfinished song.'),
};
export const LOAD: Record<string, T> = {
  tex: T('Bazalt yontuluyor', 'Dressing the basalt'),
  terrain: T('Dicle yatağını buluyor', 'The Tigris finds its bed'),
  walls: T('Surlar örülüyor', 'Raising the walls'),
  city: T('Damlar seriliyor', 'Laying out the rooftops'),
  landmarks: T('Minare dört ayağına kalkıyor', 'The minaret stands on its four legs'),
  gardens: T('Hevsel yeşeriyor', 'Hevsel turns green'),
  kuslar: T('Kuşlar uyanıyor', 'The birds wake'),
  isik: T('Işık taşa değiyor', 'Light touches the stone'),
};
