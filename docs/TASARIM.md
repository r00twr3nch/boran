# BORAN — Tasarım Belgesi

> *"Taş durur, su gider. İkisinin arasında kalan sestir."*

## Tek cümle
Diyarbakır surlarının üstünde uçan bir güvercin oyunu: sesini kaybeden son dengbêjin şarkısını, onu
elli yıldır saklayan dostlarından mısra mısra toplar, fırtına gecesi surların burçlarını yakar ve nehirde
kaybolan bir salı eve getirirsin.

## Neden güvercin?
- Diyarbakır'ın gerçek kültürü: damlarda güvercincilik, taklacı kuşlar, Hevsel'deki **boranhaneler**.
- *Boran* hem yabani güvercin hem fırtına demek. Oyunun adı da, kahramanı da, finali de aynı kelime.
- Uçuş, tarayıcıda elde edilebilecek en iyi "el hissi"ni verir; geniş manzara ve ışık oyunu öne çıkar.

## Tür
Hikâyeli, üçüncü şahıs uçuş macerası. Yaklaşık yarım saat; ardından serbest uçuş. Ölüm yok, savaş yok; gerilim hız, hava ve zaman üzerinden.

## Mekân (gerçek coğrafya, ~0.6 ölçek, 1960'ların sonbaharı)
Surlar (82 burç, "kalkan balığı" planı) · Dağ/Urfa/Mardin/Yeni Kapı · Keçi Burcu · Ulu Beden · Yedi Kardeş ·
İçkale · Ulu Cami ve El-Cezerî'nin güneş saati · Hasan Paşa Hanı · Dört Ayaklı Minare · Surp Giragos ·
Hevsel Bahçeleri · boranhaneler · Dicle · On Gözlü Köprü · Kırklar Dağı · ufukta Karacadağ.

Sur dışı gündelik hayattır: sürülmüş, biçilmiş ve nadasa bırakılmış tarlalar, taş duvarlar, üç kerpiç köy, kıl çadır obası,
Dicle kumunda bostan, otlayan koyunlar ve keçiler, sığda mandalar, yolda heybeli eşekler. Hikâyenin salı, keçi tulumları üstüne
sırık çatılarak kurulan gerçek Dicle *kelek*lerinden örneklenmiştir.

İçkale, höyüğün üstündeki sarayın kazıldığı yıllarda gösterilir: çadır, elek, el arabası, ipli kareler, yeni açılmış havuz.
Havuz ile selsebil kazı raporlarından bilinir; çininin ve mozaiğin deseni oyuna özeldir, belge yerine konmamalıdır.
Burçlardaki ve kemerdeki yazı kuşağı da süstür, okunur bir metin değildir.

Hevsel küçük parsellere bölünmüştür; her parselin kimliği ekinini, sürüm yönünü ve sıra aralığını belirler. Zemin, yakındaki
sebze ve ayaktaki mısır aynı işlevi okur, sıralar bu yüzden üst üste oturur. Sınırlardaki arklar kimi yerde akar, kimi yerde
kurumuştur. Bahçıvanlar eğilip toplar, küfeye koyar, arada belini doğrultur; alçaktan geçen kuşa bakar.

## Bölümler
| # | Ad | Vakit | Mekanik | Kazanılan ses |
|---|----|-------|---------|----------------|
| 0 | Dam | Şafak | Uçmayı öğrenme | dem (zemin ses) |
| 1 | Taşın Sesi | Sabah | Dört Ayaklı Minare'nin altından yedi geçiş | erbane + çekiç |
| 2 | Çarşının Sesi | Öğle | Saksağan kovalamacası, dar küçeler | bağlama |
| 3 | Bahçenin Sesi | İkindi | Sürü toplama, şahinden kaçış | kaval |
| 4 | Suyun Sesi | Gün batımı | On gözden geçiş, suya değerek uçuş | mey |
| 5 | Boran | Fırtına gecesi | Burçları yakma, bulutların üstüne çıkış, salı yönlendirme | koro |
| 6 | Sabah | Şafak | Serbest uçuş jeneriği | hepsi |

## Müzik
Hüseyni makamı, 10/8 curcuna. Tek bir ezginin altı ayrı kaydı (stem) eşzamanlı döner; hikâye ilerledikçe
katman katman açılır. Kovalamaca ve fırtına için iki katman daha vardır. Tamamı `tools/audio` altındaki kodla sentezlenir.

## Görsel ilke
Kara bazalt + kireç beyazı + bakır rengi ışık. Bütün doku, model ve sesler kodla üretilir; hazır asset yok.

Doygun kırmızı yalnız Boran'ın kurdelesinindir; öteki kırmızılar soldurulur ki göz oyuncuyu her karede bulsun.

## Hikâyenin yanında
- **Defter:** 22 yer. Yakınından alçak geçilince yazılır; bulunmamış yer yalnız yönünü söyler. Harita kodla çizilir,
  tarla sınırları oyundaki bölünmeyle aynı işlevden gelir. Seçilen yarışın yolu haritada belirir; teslim edilen mektuplar
  yolda aldıkları izlerle saklanır ve yeniden okunur.
- **Güvercin Postası:** Hikâyenin son sözü. Zelal'in sorusu bir mektup olur, her mektup bir sonrakini yazdırır; kırk yıllık bir gülün
  sırrı, bir davet, kurumla çizilmiş bir karpuz ve baba oğulun yüz yüze söyleyemedikleri elden ele geçer. Taşımanın bir bedeli vardır:
  çarpınca kâğıt buruşur, suya değince ıslanır, oyalanınca ya da Hevsel'e inerken saksağan dalar. Takla atan kurtulur, kaptıran kovalar.
  Mektup hiçbir hâlde kaybolmaz, yalnız alan kişinin sözü değişir. Akşam sofra damda kurulur; yedinci mektup Boran'a yazılmıştır.
- **Mektup kâğıdı:** Her evin kâğıdı başkadır: çizgili defter, kese kâğıdı, hanın hesap kâğıdı, takvim yaprağı, kareli kâğıt. Kâğıt ve izleri
  tuvale kodla çizilir, üstündeki el yazısı gerçek metindir; ekran okuyucu da okur.
- **Uçuş sakindir:** Güvercin süzülürken 10, kanat çırparken 17 m/s gider. Yön yalnız fareyle ya da çubukla verilir.
- **Yürüyüş:** Konduğu yerde durmaz; damda, korkulukta, tezgâhta yürür, alçak basamağa sıçrar, kenarda durur.
- **Çizilen katıdır:** Evler, tenteler, çamaşırlar, ağaçlar, insanlar ve hayvanlar çarpışma dünyasındadır. `MeshBuilder.katila` içinde çizilen her parça kendiliğinden katı olur.
- **Serbest uçuş:** Yedi bölüm bitince açılır. Gün döner, 82 burcun mangalı yakılabilir, üç yarış uçulur.
- **Rakip:** Yarış halkasının çevresinde saksağan bekler; önce orta derecenin, sonra en üst derecenin süresiyle uçar. O da geçilince
  oyuncunun kendi en iyi uçuşu ak bir güvercin olarak yanında uçar. Her halkada aradaki fark yazılır.
- **Fotoğraf modu:** Kare donar; kamera, açı, alan derinliği ve ışık değişir, yüksek çözünürlüklü kare kaydedilir.
- **Yakından geçince:** Sürüler ürküp açılır ve toplanır, köpek kuşu izler, köylüler başını çevirir, çocuklar el sallar.
  Gece ve fırtınada sokaklar tenhalaşır, sürü ağıla çekilir, uçurtmalar toplanır.
- **Yaprağa sürtünce:** Mısırın, kamışın, ağaç tacının içinden geçilir. Hışırtı yoğunluğa ve hıza uyar, kuru şeritler ve yapraklar kopar,
  oyun kolu hafifçe titrer.
- **Uçurtmalar:** On iki damda birer çocuk, altı ayrı desende kâğıt uçurtma. Yanından geçen kuş uçurtmayı savurur ve nefes kazanır.
  Desenlerde doygun kırmızı, bayrak ve simge çağrışımı yoktur.
- **Tarlada:** Üç çift öküz ovayı sürer; ardında toprak koyulaşır, kargalar sabanın açtığı evleğe iner.
- **Elde:** Kanat, konma, sürtünüp geçme ve yakın gök gürültüsü oyun kolunda ve telefonda titreşimle duyulur; Ayarlar'dan kapanır.

## Teknik
TypeScript, Three.js (WebGL2) ve Vite. Gölge, gök, su ve son işleme hattı oyuna özeldir.

**Işık.** Atmosfer saçılımı, zamansal birikimli hacimsel bulut, üç kademeli güneş gölgesi, düzlemsel su yansıması, ortam gölgesi,
ışık huzmesi, alan derinliği. Bulut ışını boşlukta uzun, bulutun içinde kısa adım atar; gövde kendi gölgesinde kalır, kenar parlar. Pozlama sabit değildir: göz uyumu karenin ortalama parlaklığını izler, küçeden göğe çıkınca göz kısılır.

**Su.** Dicle'nin kırışığı açılışta pişirilen tek bir döşemedir: eğim, eğimin karesi ve yükseklik. Karesi ayrı saklanınca uzakta
kaybolan pürüz hesaba katılır; su, titreşen noktalar yerine doğru genişleyen bir parıltı verir. Köprü ayakları, kayalar ve kelek
akıntıyı böler, köpük ve iz bırakır. Kameraya en yakın on iki engel her karede yeniden seçilir.

**Doku.** On altı yüzey katmanı açılışta grafik kartında pişirilir. Kilim, ekose, basma ve yazma desenleri gölgelendiricide çizilir.

**Örgü.** `MeshBuilder` tipli dizilere yazar; ince ayrıntı (`mb.detail`) yalnız yakında çizilir. Durağan örgüler karta yüklenince
bellekteki kopyaları bırakılır, bu yüzden sonradan okunamazlar. Şehir ve sur dışı doksan kadar parçadır; görünmeyen parça çizilmez,
uzaktakinin sade hâli çizilir.

**Taş.** Burçlardaki kartal, aslan ve gülceler yükseklik alanından yontulup duvarın eğrisine sarılır (`world/kabartma.ts`). Yazı kuşağının
dört ayrı bölmesi dokuya bir kez pişirilir (`render/yazi.ts`), bölmeler gülcelerde buluşur. Yıkık duvarlar taş sırası boyunca basamak basamak
kopar, kemerler taş taş örülür (`world/orgu.ts`); çarpışma da çizilen örgüyü izler, kemerlerin içinden uçulur.

**Canlılar.** İnsan, hayvan ve kuş gövdeleri mesafe alanından örülür (`render/sdf.ts`); boynuz, kulak, göz ve değnek gibi ızgaradan ince
parçalar boru olarak eklenir (`render/tube.ts`). Kalabalığın giysisi köşe rengiyle değil parça düzeyinde boyanır, sınırlar yakında da keskindir.

**Tarlalar.** Ovanın bölünmesi (`world/parcel.ts`) hem gölgelendiricide hem yerleşimde aynı işlevdir: çizilen sınır, duvarın ve kavak
dizisinin durduğu sınırdır. Yollar işaretli uzaklık olarak saklanır; 4 metrelik ızgarada bile teker izi pürüzsüz çıkar.

**Zemin.** `Terrain.height` çıplak araziyi verir. Meydan ve avlu döşemeleri biraz yukarıdadır; yürüyen, konan ve üstüne bir şey koyan
her kod `Terrain.floor` ya da `Collision.floorAt` kullanır.

**Rastlantı.** Yerleşim tohumludur. `City.rng` çekiliş sırası değişirse evler, çarpışma ve hikâye konumları kayar; yeni süs kendi
`Rng` dizisini kullanır.

**Akıcılık.** Dört kalite kademesi vardır. Kare uzarsa yönetici (`core/governor.ts`) önce çözünürlüğü, sonra sahne yükünü kısar.
Bütün gölgelendiriciler yükleme ekranında derlenir; ışık sayısı hiç değişmez, çünkü değişirse malzemeler oyun ortasında yeniden derlenir.
`tools/e2e.mjs` bunu her bölümde sayar. Ekran kartı bağlamı kaybolursa oyun bunu söyler ve yeniden yüklemeyi önerir.

## Yapmayacaklarımız
Siyaset, şiddet, gerçek kişiler, gerçek bir müzik eserinin kopyası. Dinî mekânlar saygıyla ve dekor olarak yer alır.
