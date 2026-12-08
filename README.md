<div align="center">

# 🕵️ İmposter

**Herkes aynı kelimeyi görüyor… biri hariç!**

Arkadaşlarınla tarayıcıdan oynayabileceğin, Türkçe, çok oyunculu bir sosyal çıkarım / kelime oyunu.
Kurulum yok, üyelik yok: oda kur → linki paylaş → herkes ismini yazıp katılsın.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-5FA04E?logo=nodedotjs&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4-010101?logo=socketdotio)
![Vanilla JS](https://img.shields.io/badge/Frontend-Vanilla%20JS-F7DF1E?logo=javascript&logoColor=black)
![Türkçe](https://img.shields.io/badge/Dil-T%C3%BCrk%C3%A7e-E30A17)

<img src="docs/ipuclari.jpg" alt="Masa etrafında oyuncular ve masaya konan ipucu kartları" width="760">

</div>

---

## 📸 Ekran görüntüleri

| Lobi & ayarlar | Gizli kart |
|:---:|:---:|
| <img src="docs/lobi.jpg" width="400" alt="Lobi"> | <img src="docs/kart.jpg" width="400" alt="Gizli kelime kartı"> |
| **Sıra sende** | **Oylar açıklandı (beraberlik)** |
| <img src="docs/sira-sende.jpg" width="400" alt="İpucu yazma"> | <img src="docs/oylama.jpg" width="400" alt="Oy okları ve sonuç"> |
| **Oyun sonu** | **Telefonda** |
| <img src="docs/sonuc.jpg" width="400" alt="Sonuç ekranı"> | <img src="docs/mobil.jpg" width="190" alt="Mobil görünüm"> |

---

## 🎲 Nasıl oynanır?

1. **Oda kur**, davet linkini arkadaşlarına gönder. Herkes bir isim ve avatar seçip katılır (en az 3, en fazla 15 kişi).
2. Herkese **aynı gizli kelime** gösterilir. **İmposter** ise sadece *"Sen İmposter'sın!"* yazısını görür (isteğe bağlı olarak kategoriyi de).
3. **Rastgele bir sırayla** herkes kelimeyi çağrıştıran **tek bir kelime** yazar. Çok açık verirsen imposter kelimeyi kapar, çok kapalı verirsen sen şüpheli olursun!
4. Turlar (varsayılan 2) bitince **oylama** başlar. Herkes imposter sayısı kadar kişi seçer ve kilitler. Oylar **herkes kilitleyince aynı anda** açılır, masada kim kimi gösterdi oklarla çizilir.
5. **En çok oy alan(lar) elenir.** Beraberlikte berabere kalanlar arasında tekrar oylama yapılır, yine beraberlik olursa kura çekilir.
6. Son olarak imposter **1 dakika içinde gizli kelimeyi tahmin etmeye** çalışır.
7. **Masumlar kazanır:** tüm imposter'lar yakalanır **ve** hiçbiri kelimeyi bilemezse. Aksi halde imposter kazanır 😈

### ⭐ Puanlama
| Durum | Puan |
|---|---|
| Masumlar kazanırsa, her masum | +1 |
| Yakalanmayan (kaçan) imposter | +2 |
| Kelimeyi doğru tahmin eden imposter | +1 |

---

## ✨ Özellikler

- 🔗 **Link ile katılma**: `https://…/?oda=KOD`. Telefonda yerel paylaş menüsü, masaüstünde tek tık kopyala
- 🗂️ **14 kategori, 420 kelime**: Durumlar & Anlar, Mekanlar, Meslekler, Sıra Dışı Hayvanlar, Yemek & Mutfak, Bilim & Teknoloji, Film & Pop Kültür, Türk Kültürü, Seyahat & Tatil, Spor & Oyunlar, Ev & Eşyalar, Kutlamalar, Masal & Fantastik, İş & Okul Hayatı. İstediğini seç ya da **🎲 Karışık**. Kelimeler bilerek "kedi, köpek" gibi düz değil, çağrışımı bol seçildi (*Ornitorenk, Kaçış Odası, Jet Lag, Kahve Falı…*). Aynı odada kelime tekrar etmez.
- 😈 **Birden fazla imposter** (1–4, oyuncu sayısına göre otomatik sınırlanır)
- ⏱️ **Ayarlanabilir süre**: kişi başı 30 sn – 2 dk, 1–3 ipucu turu
- 🪑 **Masa simülasyonu**: oyuncular yuvarlak masanın etrafında, sen hep alttasın. İpuçları masaya kart gibi konur, sıradakinin etrafında süre halkası döner
- 🗳️ **Açık ve eşzamanlı oylama** + oy okları + oy sayısı rozetleri
- 🎯 **Toleranslı tahmin**: büyük/küçük harf, Türkçe karakter (ı/i, ş/s…), boşluk ve küçük yazım hataları kabul edilir
- 👑 **Oda yöneticisi**: ayarları değiştirir, oyunu **her an baştan başlatır**, AFK oyuncunun sırasını geçer, oyuncu atar, puanları sıfırlar
- 😂 Emoji tepkileri, 🔊 ses efektleri (kapatılabilir), 🎉 konfeti, 📱 mobil uyumlu tasarım

---

## 🛡️ Hata durumları ve hile koruması

| Durum | Ne olur? |
|---|---|
| Sayfa yenilendi / internet koptu | Oyuncu otomatik olarak **aynı koltuğa** geri döner |
| Sırası gelen oyuncu çevrimdışı | 10 sn sonra sırası otomatik geçilir |
| Sıradaki oyuncu yazarken bağlantısı koptu | Süresi 20 sn'ye iner, geri dönerse ek süre alır |
| Oylama / tahmin sırasında biri çevrimdışı | Çevrimdışı oyuncular beklenmez |
| Oda yöneticisi ayrıldı | Yönetim otomatik başka bir oyuncuya geçer |
| İmposter oyundan çıktı | Oyun iptal edilir, kelime açıklanır, lobiye dönülür |
| 3 kişinin altına düşüldü | Oyun iptal, lobiye dönülür |
| Aynı isim, yanlış kod, dolu oda, kapanmış oda | Anlaşılır Türkçe hata mesajı |
| Oyun sürerken katılma | İzleyici olarak bekler, sonraki oyunda masaya oturur |
| Masum gizli kelimeyi (ya da bir parçasını) yazdı | Reddedilir: *"Gizli kelimeyi yazamazsın! 🙊"* |
| Aynı ipucu ikinci kez yazıldı | Reddedilir |
| Aynı oyuncu iki sekmede | Eski sekmeye bilgi verilir, yenisi devralır |
| Çok hızlı istek (spam) | Hız sınırı |

**Hile koruması:** oyunun tüm mantığı sunucuda çalışır (*server-authoritative*). İmposter'ın tarayıcısına gizli kelime **hiç gönderilmez**. Masumlara imposter listesi gönderilmez. Kimin kime oy verdiği oylar açılana kadar kimseye gönderilmez. Bu yüzden kaynak kodun herkese açık olması kimsenin hile yapmasını sağlamaz. Tüm metinler `textContent` ile basılır (XSS yok). Oyuncu oturum anahtarı diğer oyunculara asla gönderilmez.

---

## 🚀 Kendi sunucunda yayınla (ücretsiz)

> Google Sites, GitHub Pages gibi **statik** siteler bu oyunu çalıştıramaz, çünkü odaları, süreleri ve oylamayı yöneten canlı bir sunucu gerekir.

Tek bir yayın yeterli: herkes aynı linke girer, isterse kendi odasını kurar, isterse arkadaşının oda koduyla katılır. Aynı anda yüzlerce oda çalışabilir.

### Render.com (önerilen, ücretsiz)
1. Bu repoyu kendi GitHub hesabına fork'la ya da kopyala.
2. Render'da **New → Blueprint** seç, repoyu bağla. `render.yaml` her şeyi otomatik ayarlar, **Apply** de.
3. Birkaç dakika sonra `https://<isim>.onrender.com` gibi bir link alırsın. Arkadaşlarına bunu gönder 🎉

> ℹ️ Ücretsiz planda sunucu 15 dk kullanılmayınca uyur. İlk açılış ~1 dk sürebilir (oyun *"Sunucuya bağlanılıyor…"* gösterir). Odalar bellekte tutulur, sunucu yeniden başlarsa açık odalar silinir.

Herhangi bir Node.js barındırma (Railway, Fly.io, kendi VPS'in…) da olur: `npm install && npm start`, port `PORT` ortam değişkeninden okunur.

---

## 💻 Yerelde çalıştırma

```bash
npm install
npm start          # http://localhost:3000
```

**Tek başına denemek için botlar:** bir oda kur, sonra başka bir terminalde:
```bash
node test/bots.js ODAKODU 4     # 4 bot odaya katılır; hazır olur, ipucu yazar, oy verir, tahmin eder
```

**Testler** (sahte oyuncularla uçtan uca simülasyon: sıra, sızıntı kontrolü, gizli oylama, beraberlik/kura, yeniden bağlanma, iptal, atma):
```bash
npm test
```

---

## 🧱 Proje yapısı

```
├── server.js          # Express + Socket.IO sunucusu, tüm oyun mantığı ve zamanlayıcılar
├── words.js           # Kategoriler ve kelime havuzu
├── public/
│   ├── index.html     # Tek sayfa uygulama iskeleti
│   ├── style.css      # Pastel tema, masa, kartlar, animasyonlar
│   └── client.js      # Arayüz, masa çizimi, oy okları, ses, konfeti (framework yok)
├── test/
│   ├── sim.js         # Uçtan uca simülasyon testi
│   └── bots.js        # Yerel deneme için bot oyuncular
├── docs/              # README ekran görüntüleri
└── render.yaml        # Render.com tek tık yayınlama ayarı
```

**Oyun akışı:** `lobi → reveal (kart) → clues (ipucu turları) → voting → voteResult → [tekrar oylama] → guess (tahmin) → end`

### Özelleştirme
- **Kelime / kategori eklemek:** [`words.js`](words.js) dosyasına yeni bir `{ key, name, emoji, words: [...] }` nesnesi ekle.
- **Süreler ve limitler:** [`server.js`](server.js) başındaki `C` nesnesi (oylama süresi, tahmin süresi, maks. oyuncu…).

---

<details>
<summary>🇬🇧 English summary</summary>

**İmposter** is a browser-based multiplayer social-deduction word game in Turkish. Everyone gets the same secret word except the imposter(s). Players take turns (random order, up to 2 minutes each) writing a one-word clue. After the clue rounds, everyone reveals their votes simultaneously, choosing as many players as there are imposters. The most-voted players are eliminated (ties lead to a revote, then a random draw). Finally each imposter gets 60 seconds to guess the secret word. Crewmates win only if every imposter is caught **and** none guesses the word.

Built with Node.js, Express and Socket.IO, with a vanilla-JS frontend. The server is authoritative: imposters never receive the word and votes stay hidden until the reveal. It handles reconnects, host migration, offline players and kicks. A single deployment serves everyone: players open the same URL and create or join rooms by code. Deploy for free on Render (New → Blueprint, using `render.yaml`) or run locally with `npm install && npm start`.
</details>
