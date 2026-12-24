# BORAN

![Bekir Emmi ile Boran gün batımında Dicle kıyısında, arkada On Gözlü Köprü](docs/kapak.jpg)

1960'ların bir sonbaharında, Diyarbakır'da bir dengbêj susar. Mirza Dede elli yıl önce, bir fırtına gecesi,
Dicle'de bir salı evine sesiyle getirmişti; şimdi o türküyü bilen kimse kalmadı. Dostları birer kıtasını saklıyor.
Sen de onun güvercinisin: **Boran**.

**Oyna: [r00twr3nch.github.io/boran](https://r00twr3nch.github.io/boran/)**

Tarayıcıda çalışan, hikâyeli, üçüncü şahıs bir uçuş oyunu. Yedi bölüm yaklaşık yarım saat sürer, ardından
Güvercin Postası'yla bütün şehir serbest uçuşa açılır. Ölüm ve savaş yok.
Metinler Türkçe ve İngilizce. Masaüstünde klavye, fare ve oyun koluyla, telefonda dokunarak oynanır.

| | |
|---|---|
| ![Boran, Dicle'nin üstünden On Gözlü Köprü'ye uçuyor](docs/ekran/ucus.jpg) | ![Zelal, Boran'ı kucağında tutuyor; arkada damdaki kahvaltı sofrası](docs/ekran/dam.jpg) |
| ![Çarşıda tezgâhlar ve yürüyen kalabalık](docs/ekran/carsi.jpg) | ![Boran, Hanna Usta'nın üstüne güvercin işlediği bazalt taşta](docs/ekran/tas.jpg) |
| ![Boran, İçkale'de kazılan sarayın havuzu üstünden selsebilli eyvana uçuyor](docs/ekran/ickale.jpg) | ![Boran, Yedi Kardeş Burcu'nda çift başlı kartal ile kanatlı aslan kabartmalarının önünden geçiyor](docs/ekran/kartal.jpg) |
| ![Damların üstünde akşam dumanı](docs/ekran/damlar.jpg) | ![Anızda koyun sürüsünün içinden alçak uçuş](docs/ekran/suru.jpg) |
| ![Fırtına gecesi Boran, keleğin fener direğine konmuş](docs/ekran/fener.jpg) | ![Fırtına bulutlarının üstünde ay ışığı](docs/ekran/bulut.jpg) |
| ![Keçi Burcu'nda ateşin önünde Mirza Dede, Boran, Havva Nine ve Zelal](docs/ekran/burc.jpg) | ![Haydar keleğinde babasının sesini duyuyor, arkasında surlar boyunca yanan ateşler](docs/ekran/ates.jpg) |
| ![Boran ile saksağan, On Gözlü Köprü'ye doğru yarışıyor](docs/ekran/yaris.jpg) | ![Surların önünde çift süren öküzler ve ardından yürüyen kargalar](docs/ekran/cift.jpg) |
| ![Boran, Hevsel'de lahana sıralarının üstünden boranhaneye doğru alçaktan uçuyor](docs/ekran/bahce.jpg) | ![Bostan korkuluğunun tepesinden bir karga havalanıyor, Boran yanından geçiyor](docs/ekran/korkuluk.jpg) |
| ![Mirza Dede gün batımında damda bir mektup okuyor, Boran yanındaki mindere konmuş](docs/ekran/mektup.jpg) | ![Akşam sofrası: dostlar Mirza Dede'nin damında kilimin çevresinde, yanlarında kocaman bir karpuz](docs/ekran/sofra.jpg) |
| ![Boran, damlardan uçurulan kâğıt bir uçurtmanın yanından geçiyor](docs/ekran/ucurtma.jpg) | ![Boran sabah sürüsüyle Hevsel'in üstünde; ileride Dicle ve On Gözlü Köprü](docs/ekran/final.jpg) |

## Çalıştırma

Node 22 ya da üstü gerekir.

```bash
npm install
npm run dev        # http://localhost:5173
```

Yayın için `npm run build`; `dist/` klasörü herhangi bir durağan sunucuya olduğu gibi konabilir.
`main` dalına itildiğinde `.github/workflows/pages.yml` testleri koşar ve oyunu GitHub Pages'e yükler
(depo ayarlarında **Settings → Pages → Source: GitHub Actions** seçili olmalı).

## Kontroller

| | Klavye ve fare | Oyun kolu | Dokunmatik |
|---|---|---|---|
| Uçarken yön | Fare | Sol çubuk | Ekranın solunu sürükle |
| Konmuşken yürü | `W A S D`, koşmak için `Shift` | Sol çubuk | Ekranın solunu sürükle |
| Kanat çırp | `Boşluk` ya da sol tık | A ya da RT | Kanat düğmesi |
| Dalış | `Shift` ya da sağ tık | B ya da LT | Dalış düğmesi |
| Takla | `F` | Y | Takla düğmesi |
| Kon / konuş | `E` | X | Kon düğmesi |
| Fotoğraf modu | `C` | Select | Duraklat, sonra Fotoğraf |
| Duraklat | `Esc` | Start | Sağ üstteki düğme |

Menülerde ok tuşları ve oyun kolu da çalışır. Dikey ekseni ters çevirmek için Ayarlar'a bak.

Uçuşun püf noktası: çırpmak soluk harcar, süzülmek geri verir. Dalıp hız topla, hızını yüksekliğe çevir.
Damlara, duvarlara ve suya yakın uçtukça hızın artar.

## İçinde ne var

- **Şehir:** Surlar 82 burcuyla, dört kapı, Dört Ayaklı Minare, Surp Giragos, Ulu Cami, Hasan Paşa Hanı, avlulu evler,
  çarşı, damlarda kuşluklar, çamaşır ipleri, kuruyan biberler. Plan gerçek coğrafyaya dayanır, ölçek küçültülmüştür.
- **İçkale:** Büyük kemerin altından girilir, höyüğe merdivenle çıkılır. Tepede kazı sürer: eski sarayın havuzu, selsebili, çinileri
  ve mozaiği topraktan yeni çıkmıştır. Yarım kalmış kemerlerin içinden uçulur.
- **Sur dışı:** Hevsel Bahçeleri, boranhaneler, Dicle ve tulumlu keleği, On Gözlü Köprü, Kırklar Dağı; sürülmüş ve biçilmiş tarlalar, kerpiç köyler,
  kıl çadır obası, bostan, otlayan sürüler, çift süren öküzler, yolda kervanlar. Alçaktan geçersen koyunlar ürker, köylüler el sallar.
- **Türkü:** Oyun için yazılmış beş kıtalık, on bir heceli bir türkü. Müzik tek bir ezginin eşzamanlı katmanlarından oluşur;
  her dost bir çalgıyı geri getirir.
- **Sesler:** Türkçe oynarken herkes kendi sesiyle konuşur, mektubu yazan okur, kıtayı sahibi söyler. Ayarlar'daki "Konuşmalar"
  sürgüsüyle kısılır; İngilizcede konuşmaların yerini kişilerin çalgıları tutar.
- **Hevsel'de güz:** Pazı, lahana, marul, mor reyhan ve ayakta kurumuş mısır; aralarında su arkları, tarlada bahçıvanlar, küfeler
  ve tepesine karga konmuş korkuluklar. Mısırın içinden uçarsan saplar iki yana açılır, serçeler topluca kalkar.
- **Uçurtmalar:** Çocuklar damlarda kâğıt uçurtma uçurur. Yanından geçersen savrulur, rüzgârı da nefesini tazeler.
- **Uçuş:** Kaldırma, sürükleme, soluk, yüzeye yakın uçuş, dalış, takla ve sürüyle uçma.
- **Güvercin Postası:** Hikâyeden sonra Zelal ayağına bir mektup bağlar; her mektup bir sonrakini yazdırır. Altı mektup taşırsın,
  her birinin eli, kâğıdı ve kalemi başkadır. Duvara çarparsan kâğıt buruşur, suya değerse ıslanır, saksağan da gümüş sanıp kapar;
  alan kişi mektubun hâline göre konuşur. Akşam herkes Mirza Dede'nin damında buluşur.
- **Defter:** Şehrin 22 gerçek ve gündelik yeri, harita üstünde. Yakınından geçtiğin yer kısa bir notla deftere yazılır.
  Hikâye bitince yarışların yolları ve taşıdığın mektuplar da burada durur; mektupları yeniden okuyabilirsin.
- **Serbest uçuş:** Hikâye bitince bütün gün döngüsüyle açılır. 82 burçta yakılacak meşaleler ve üç yarış vardır:
  Çarşı Yolu, Sur Turu, Dicle Akıntısı. Dereceler: Esinti, Rüzgâr, Boran. Rakibin saksağandır;
  en üst dereceyi alınca kendi en iyi uçuşun ak bir güvercin olarak yanında uçar.
- **Fotoğraf modu:** Kamerayı serbestçe gezdir, odağı, günün saatini ve havayı değiştir, kareyi kaydet.

Bütün modeller, dokular, müzik ve efektler bu depodaki kodla üretilir. Dışarıdan alınanlar açık lisanslı yazı tipleri,
Three.js kütüphanesi ve ElevenLabs ile seslendirilen Türkçe konuşmalardır (`public/audio/soz`).

## Teknik

TypeScript, Three.js (WebGL2) ve Vite. Başlıca parçalar:

| Klasör | İçerik |
|---|---|
| `src/render` | Atmosfer, hacimsel bulut, üç kademeli gölge, düzlemsel yansıma, ortam gölgesi, alan derinliği, göz uyumu, renk işleme, doku pişirme |
| `src/world` | Arazi, tarlalar, şehir planı, surlar, taş kabartmalar, anıtlar, yıkıntılar, damlar, tezgâhlar, köyler, ağaçlar, su, çarpışma |
| `src/bird` | Uçuş modeli ve tüylü güvercin |
| `src/people`, `src/life` | Mesafe alanından örülen insanlar, çarşı kalabalığı, kuş ve koyun sürüleri |
| `src/story` | Bölümler, sahneler, metin, Güvercin Postası, yarışlar |
| `src/ui` | Menüler, Defter ve harita, mektup kâğıtları, fotoğraf modu |
| `src/audio`, `tools/audio` | Oyun içi ses ve müziği sentezleyen betikler |
| `tools/ses` | Seslendirilen sözlerin listesi (`node tools/ses/replik.mjs 1`); metni değişen sözün kaydı yenilenmezse `npm test` söyler |
| `dev` | Yalnız geliştirmede yüklenen kare alma ve otomatik pilot arayüzü (`?dev=1`) |

Dört kalite kademesi vardır, oyun ekran kartına göre seçer; Ayarlar'dan değiştirilebilir. Kare süresi uzarsa önce çözünürlük,
o işe yaramıyorsa sahne yükü kısılır (`src/core/governor.ts`).

Tasarım kararları: [docs/TASARIM.md](docs/TASARIM.md)

## Denetim

```bash
npm test                    # birim testleri
npm run dev                 # aşağıdakiler çalışan sunucu ister
node tools/e2e.mjs          # otomatik pilot yedi bölümü ve postayı baştan sona oynar; oynarken derlenen gölgelendiriciyi hata sayar
node tools/play.mjs         # gerçek klavye, fare ve dokunma olaylarıyla dener
node tools/stats.mjs        # kademe kademe üçgen ve çizim çağrısı dökümü
node tools/galeri.mjs       # bu sayfadaki kareleri oyundan yeniden çeker
```

Tarayıcılı denemeler için Playwright gerekir (`npm i -D playwright && npx playwright install chromium`).

## In English

BORAN is a story-driven flight game set in 1960s Diyarbakır, playable in the browser. You are Boran, the pigeon of an old
bard who has lost his voice. Fly over the basalt walls, the bazaar, the Hevsel Gardens and the Tigris, gather the five
verses of his song from the friends who kept them, and carry it back through the storm. Seven chapters, about half an hour,
no combat. The game is fully bilingual; pick the language on the first screen or in Settings.

After the story comes the Pigeon Post: six letters, each one prompting the next, carried over the roofs, the gardens and the river.
Paper creases when you hit a wall, gets wet when you touch the water, and a magpie takes it for silver; whoever opens it will
mention its condition. The whole region is then open for free flight with a full day cycle: 82 towers to light, three races
against that same magpie (and then against the ghost of your own best flight), a notebook of 22 places to find, and a photo
mode (`C`). It plays with mouse and keyboard, a gamepad, or touch.

Run it with `npm install && npm run dev`. Every model, texture, sound effect and piece of music is generated by the code in this
repository; the outside pieces are a few open-licensed typefaces, Three.js, and the Turkish character voices, made with ElevenLabs.
With the game set to English, each character speaks through an instrument instead.

## Lisans

Kod ve içerik MIT lisanslıdır ([LICENSE](LICENSE)); `public/audio/soz` içindeki yapay sesler ElevenLabs'in kullanım koşullarına tabidir. Yazı tipleri SIL Open Font License ile dağıtılır:
Alegreya ve Alegreya Sans; mektuplarda Mali, Kalam, Marck Script, Caveat, Patrick Hand ve Bad Script.
