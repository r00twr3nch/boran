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
Hikâyeli, üçüncü şahıs uçuş macerası. ~30-40 dakika. Ölüm yok, savaş yok; gerilim hız, hava ve zaman üzerinden.

## Mekân (gerçek coğrafya, ~0.6 ölçek, 1960'ların sonbaharı)
Surlar (82 burç, "kalkan balığı" planı) · Dağ/Urfa/Mardin/Yeni Kapı · Keçi Burcu · Ulu Beden · Yedi Kardeş ·
İçkale · Ulu Cami ve El-Cezerî'nin güneş saati · Hasan Paşa Hanı · Dört Ayaklı Minare · Surp Giragos ·
Hevsel Bahçeleri · boranhaneler · Dicle · On Gözlü Köprü · Kırklar Dağı · ufukta Karacadağ.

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
katman katman açılır. Tamamı `tools/audio` altındaki kodla sentezlenir.

## Görsel ilke
Kara bazalt + kireç beyazı + bakır rengi ışık. Bütün doku, model ve sesler kodla üretilir; hazır asset yok.

## Teknik
TypeScript + Three.js (WebGL2) + Vite. Kendi render hattımız: fiziksel atmosfer, 3 kademeli gölge, hacimsel
bulut ve ışık huzmeleri, düzlemsel su yansıması, SSAO, bloom, film tonlaması; dört kalite kademesi ve dinamik çözünürlük.

## Yapmayacaklarımız
Siyaset, şiddet, gerçek kişiler, gerçek bir müzik eserinin kopyası. Dinî mekânlar saygıyla ve dekor olarak yer alır.
