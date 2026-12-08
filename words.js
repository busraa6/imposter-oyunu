'use strict';
// Kelime havuzu. Bilerek "kedi/köpek" gibi çok düz kelimelerden kaçınıldı:
// çağrışımı bol, biraz düşündüren ama herkesin bildiği kelimeler.

const CATEGORIES = [
  {
    key: 'durumlar', name: 'Durumlar & Anlar', emoji: '🎭',
    words: ['İlk Buluşma', 'İş Görüşmesi', 'Sınav Gecesi', 'Trafik Cezası', 'Asansörde Mahsur Kalmak', 'Bayram Ziyareti',
      'Sahur', 'Ev Taşıma', 'Kaybolan Bavul', 'Elektrik Kesintisi', 'Diş Ağrısı', 'Uyuyakalmak', 'Kar Tatili',
      'Telefonun Şarjı Bitmesi', 'Sürpriz Doğum Günü', 'Ehliyet Sınavı', 'Hıçkırık', 'Deja Vu', 'Ayrılık',
      'Yanlış Kişiye Mesaj', 'Kapıda Kalmak', 'Piyango Bileti', 'Kuyrukta Beklemek', 'Gece Yarısı Atıştırması',
      'Güneş Yanığı', 'Kabus', 'İlk Maaş', 'Uçağı Kaçırmak', 'Kız İsteme', 'Taksi Pazarlığı'],
  },
  {
    key: 'mekanlar', name: 'Mekanlar', emoji: '📍',
    words: ['Kaçış Odası', 'Noter', 'Acil Servis', 'Planetaryum', 'Akvaryum', 'Antika Dükkanı', 'Botanik Bahçesi',
      'Tiyatro Kulisi', 'Hayvan Barınağı', 'Gece Kulübü', 'Laboratuvar', 'Matbaa', 'Rasathane', 'Kervansaray',
      'Deniz Feneri', 'Uzay İstasyonu', 'Denizaltı', 'Kayak Merkezi', 'Lunapark', 'Hapishane', 'Kütüphane',
      'Bit Pazarı', 'Tapu Dairesi', 'Vapur İskelesi', 'Su Parkı', 'Kuaför', 'Otogar', 'Müze', 'Şato', 'Hamam'],
  },
  {
    key: 'meslekler', name: 'Meslekler', emoji: '🧑‍🔧',
    words: ['Arkeolog', 'Dublör', 'Kuklacı', 'Anestezi Uzmanı', 'Arıcı', 'Dalgıç', 'Saat Tamircisi', 'Cankurtaran',
      'Simultane Çevirmen', 'Astronot', 'Dedektif', 'Sihirbaz', 'Hakem', 'Kaptan', 'Veteriner', 'Mimar',
      'Diş Hekimi', 'İtfaiyeci', 'Pilot', 'Avukat', 'Yazılımcı', 'Tattoo Sanatçısı', 'Meteorolog', 'Sunucu',
      'Pastacı', 'Fotoğrafçı', 'Bahçıvan', 'Kasap', 'Hostes', 'Seslendirme Sanatçısı'],
  },
  {
    key: 'hayvanlar', name: 'Sıra Dışı Hayvanlar', emoji: '🦦',
    words: ['Ornitorenk', 'Bukalemun', 'Denizatı', 'Tembel Hayvan', 'Armadillo', 'Lama', 'Narval', 'Mürekkep Balığı',
      'Karınca Yiyen', 'Vaşak', 'Pelikan', 'Ateş Böceği', 'Semender', 'Yarasa', 'Leylek', 'Kunduz', 'Su Samuru',
      'Tarantula', 'Akbaba', 'Komodo Ejderi', 'Mors', 'Denizanası', 'Balon Balığı', 'Sırtlan', 'Bizon',
      'Flamingo', 'Kanguru', 'Penguen', 'Ahtapot', 'Kirpi'],
  },
  {
    key: 'yemek', name: 'Yemek & Mutfak', emoji: '🍜',
    words: ['Kokoreç', 'Midye Dolma', 'Kumpir', 'Mantı', 'Künefe', 'Fondü', 'Ramen', 'Paella', 'Tiramisu',
      'Çiğ Köfte', 'Kelle Paça', 'Aşure', 'Lokma', 'Kazandibi', 'Sushi', 'Menemen', 'İskender', 'Lahmacun',
      'Düdüklü Tencere', 'Cezve', 'Pamuk Şeker', 'Mısır Gevreği', 'Turşu', 'Pişmaniye', 'Waffle', 'Taco',
      'Kahvaltı Tabağı', 'Gözleme', 'Sucuklu Yumurta', 'Kestane Kebap'],
  },
  {
    key: 'bilim', name: 'Bilim & Teknoloji', emoji: '🧪',
    words: ['Kara Delik', 'Yapay Zeka', 'Mikroskop', 'DNA', 'Güneş Tutulması', 'Drone', 'Kripto Para', '3D Yazıcı',
      'Sanal Gerçeklik', 'Mıknatıs', 'Aşı', 'Teleskop', 'Fotosentez', 'Mars', 'Uydu', 'Robot Süpürge',
      'Akıllı Saat', 'Hologram', 'Klonlama', 'Radar', 'Lazer', 'Algoritma', 'Powerbank', 'Bilgisayar Virüsü',
      'Bulut Depolama', 'Nükleer Santral', 'Yerçekimi', 'Kuyruklu Yıldız', 'Elektrikli Araba', 'Emoji'],
  },
  {
    key: 'popkultur', name: 'Film & Pop Kültür', emoji: '🎬',
    words: ['Zaman Yolculuğu', 'Zombi İstilası', 'Süper Kahraman', 'Korku Filmi', 'Romantik Komedi', 'Kovboy',
      'Uzaylı İstilası', 'Banka Soygunu', 'Korsan', 'Vampir', 'Ninja', 'Mumya', 'Paralel Evren', 'Spoiler',
      'Kırmızı Halı', 'Dublaj', 'Fragman', 'Belgesel', 'Animasyon', 'Reality Show', 'Yarışma Programı',
      'Influencer', 'Podcast', 'Meme', 'Canlı Yayın', 'Fan Kulübü', 'Paparazzi', 'Oscar Ödülü', 'Sitcom', 'Dizi Finali'],
  },
  {
    key: 'kultur', name: 'Türk Kültürü', emoji: '🧿',
    words: ['Nazar Boncuğu', 'Kına Gecesi', 'Asker Uğurlama', 'Kahve Falı', 'Hıdırellez', 'Karagöz ile Hacivat',
      'Tavla', 'Okey', 'Çay Bahçesi', 'Dolmuş', 'Simitçi', 'Bakkal', 'Martı', 'Bayram Harçlığı', 'Kolonya',
      'Semaver', 'Mangal', 'Lokum', 'Arabesk', 'Türk Kahvesi', 'Gelin Arabası', 'Ramazan Davulcusu', 'Kapalıçarşı',
      'Nasreddin Hoca', 'Keloğlan', 'Pazar Yeri', 'Halay', 'Kurban Bayramı', 'Mahalle Maçı', 'Yorgan'],
  },
  {
    key: 'seyahat', name: 'Seyahat & Tatil', emoji: '✈️',
    words: ['Pasaport', 'Valiz', 'Gümrük', 'Jet Lag', 'Her Şey Dahil', 'Kamp', 'Karavan', 'Otostop', 'Rehber',
      'Kartpostal', 'Hediyelik Eşya', 'Rötar', 'Safari', 'Kruvaziyer', 'Teleferik', 'Güneş Kremi', 'Sörf',
      'Sıcak Hava Balonu', 'Hostel', 'Vize', 'Döviz Bürosu', 'Pusula', 'Duty Free', 'Check-in', 'Interrail',
      'Plaj Şemsiyesi', 'Tekne Turu', 'Kapadokya', 'Venedik', 'Mısır Piramitleri'],
  },
  {
    key: 'spor', name: 'Spor & Oyunlar', emoji: '⚽',
    words: ['Penaltı', 'Ofsayt', 'Maraton', 'Satranç', 'Bowling', 'Eskrim', 'Okçuluk', 'Sumo', 'Bilardo', 'Dart',
      'Paintball', 'Bungee Jumping', 'Paraşüt', 'Formula 1', 'Olimpiyat', 'Halter', 'Buz Hokeyi', 'Golf', 'Yoga',
      'Kaykay', 'Masa Tenisi', 'Kick Boks', 'Su Topu', 'Duvar Tırmanışı', 'Rafting', 'Curling', 'Madalya',
      'Derbi', 'Saklambaç', 'Yakan Top'],
  },
  {
    key: 'ev', name: 'Ev & Eşyalar', emoji: '🏠',
    words: ['Kum Saati', 'Avize', 'Şömine', 'Hamak', 'Kumbara', 'Mutfak Tartısı', 'Fön Makinesi', 'Bulaşık Makinesi',
      'Çamaşır Mandalı', 'Termos', 'Çalar Saat', 'Vantilatör', 'Kilim', 'Uzatma Kablosu', 'Alet Çantası',
      'Matkap', 'Yangın Söndürücü', 'İlk Yardım Çantası', 'Saksı', 'Ütü', 'Şemsiye', 'Ayna', 'Mum', 'Kumanda',
      'Diş Fırçası', 'Anahtarlık', 'Kapı Zili', 'Battaniye', 'Puzzle', 'Fotoğraf Albümü'],
  },
  {
    key: 'kutlama', name: 'Kutlamalar & Etkinlikler', emoji: '🎉',
    words: ['Mezuniyet', 'Bekarlığa Veda', 'Baby Shower', 'Yılbaşı', 'Festival', 'Kermes', 'Kostüm Partisi', 'Nişan',
      'Düğün', 'Balo', 'Karaoke Gecesi', 'Havai Fişek', 'Konfeti', 'Hediye Paketi', 'Sevgililer Günü',
      'Cadılar Bayramı', 'Sirk', 'Fuar', 'Ödül Töreni', 'Açılış Kurdelesi', 'Konser', 'Doğum Günü Pastası',
      'Piknik', 'Yılbaşı Çekilişi', 'Maskeli Balo', 'Kamp Ateşi', 'Bahar Şenliği', 'Mezuniyet Kepi', 'Dans Pisti', 'Tombala'],
  },
  {
    key: 'fantastik', name: 'Masal & Fantastik', emoji: '🧙',
    words: ['Ejderha', 'Deniz Kızı', 'Tek Boynuzlu At', 'Anka Kuşu', 'Sihirli Halı', 'Kaf Dağı', 'Tepegöz', 'Büyücü',
      'Cadı Kazanı', 'Peri', 'Hayalet', 'Kurt Adam', 'Hazine Sandığı', 'Sihirli Değnek', 'Uçan Süpürge', 'Cüce',
      'Dev', 'Lamba Cini', 'Zaman Makinesi', 'Görünmezlik Pelerini', 'Kristal Küre', 'Perili Köşk',
      'Altın Yumurta', 'Pamuk Prenses', 'Külkedisi', 'Pinokyo', 'Kırmızı Başlıklı Kız', 'Şövalye', 'Uzaylı', 'Robot'],
  },
  {
    key: 'isokul', name: 'İş & Okul Hayatı', emoji: '💼',
    words: ['Mesai', 'Toplantı', 'Maaş Zammı', 'İstifa', 'Staj', 'Özgeçmiş', 'Patron', 'Kahve Molası', 'Teneffüs',
      'Karne', 'Kopya', 'Bitirme Tezi', 'Yurt', 'Kantin', 'Okul Servisi', 'Devamsızlık', 'Final Haftası',
      'Online Toplantı', 'Excel', 'Sunum', 'Yemek Kartı', 'Yıllık İzin', 'Plaza', 'Uzaktan Çalışma',
      'Veli Toplantısı', 'Bütünleme', 'Kampüs', 'Laboratuvar Önlüğü', 'Not Ortalaması', 'Fazla Mesai'],
  },
];

module.exports = { CATEGORIES };
