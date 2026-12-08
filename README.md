# 🕵️ İmposter — Türkçe çok oyunculu kelime oyunu

Herkese aynı gizli kelime gösterilir, **imposter hariç**. Sırayla herkes kelimeyi çağrıştıran tek bir kelime yazar, sonra herkes aynı anda oyunu açıklar. En çok oy alan(lar) elenir, imposter son olarak kelimeyi tahmin etmeye çalışır.

## Özellikler
- 🔗 Oda kur → linki paylaş → arkadaşların sadece isim yazıp katılır
- 🗂️ 14 kategori (Durumlar & Anlar, Mekanlar, Sıra Dışı Hayvanlar, Türk Kültürü…), birkaçını seç ya da **Karışık**
- 😈 1–4 imposter (oyuncu sayısına göre sınırlı), istersen imposter kategoriyi ipucu olarak görür
- 🎲 Rastgele konuşma sırası (ilk konuşan asla imposter olmaz), 1–3 tur, kişi başı 30 sn – 2 dk
- 🗳️ Gizli oylama, herkes kilitleyince oylar **aynı anda** açılır; masada kim kimi gösterdi okları
- ⚖️ Beraberlikte tekrar oylama, yine beraberlikte kura
- 🎯 İmposter 1 dakikada kelimeyi tahmin eder (Türkçe karakter / ufak yazım hatası toleranslı)
- ⭐ Puan tablosu, 😂 emoji tepkileri, ses efektleri, konfeti
- ↺ Yönetici oyunu her an baştan başlatabilir, sıra geçebilir, oyuncu atabilir

### Düşünülen hata durumları
- Sayfa yenilenirse / internet koparsa oyuncu **aynı koltuğa geri döner**
- Sırası gelen oyuncu çevrimdışıysa 10 sn sonra otomatik geçilir; oylama/tahmin çevrimdışıları beklemez
- Yönetici giderse yönetim otomatik başkasına geçer
- İmposter oyundan çıkarsa oyun iptal olur, 3 kişinin altına düşülürse lobiye dönülür
- Aynı isim, geçersiz kod, dolu oda, kapanmış oda, oyun sırasında katılma (izleyici olarak bekler)
- Masumlar gizli kelimeyi ya da bir parçasını ipucu olarak yazamaz; aynı ipucu iki kez söylenemez
- Hile önleme: imposter'a kelime, masumlara imposter listesi, oylar açılmadan kimin kime oy verdiği **asla gönderilmez**

## Yerelde çalıştırma
```powershell
npm install
npm start
```
Tarayıcıda http://localhost:3000 aç. Tek başına denemek için oda kur, sonra başka bir terminalde bot ekle:
```powershell
node test/bots.js ODAKODU 4
```
Testler: `npm test`

## İnternete yükleme (ücretsiz, Render.com)
Google Sites gibi statik siteler bu oyunu çalıştıramaz, çünkü odaları ve oylamayı yöneten canlı bir sunucu gerekiyor. Render'ın ücretsiz planı yeterli:

1. Bu klasörü GitHub'da yeni bir repoya yükle.
2. https://render.com → GitHub ile giriş → **New → Blueprint** → repoyu seç (`render.yaml` her şeyi otomatik ayarlar).
   *(Alternatif: New → Web Service → Build: `npm install`, Start: `npm start`, Plan: Free)*
3. Birkaç dakika sonra `https://imposter-oyunu-xxxx.onrender.com` gibi bir link alırsın. Arkadaşlarına bunu gönder 🎉

> ℹ️ Ücretsiz planda sunucu 15 dk kullanılmayınca uyur. İlk açılış ~1 dakika sürebilir (oyun ekranda "Sunucuya bağlanılıyor…" yazar). Sunucu yeniden başlarsa açık odalar silinir.

Google Sites'ta göstermek istersen: Sites → **Ekle → Yerleştir → URL** ile Render linkini ekleyebilirsin. Yine de doğrudan linki paylaşmak (özellikle telefonda) daha rahat olur.
