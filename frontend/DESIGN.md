# DESIGN.md — YerVar arayüz tasarımı

Kaan'ın kararları (12:30). Frontend bu dosyaya birebir uyar. Tüm arayüz metinleri Türkçe.

## Kararlar özeti

| Konu | Karar |
|---|---|
| Tema | Açık tema + PAÜ laciverti (tek tema, koyu mod yok) |
| Genel his | Temiz & yuvarlak: yuvarlak köşeler, yumuşak gölgeler, "bilet/kart" hissi |
| Kat planı | Kroki: masalar `x,y` konumunda; cam kenarı, cephe yönleri (K/G/D/B), kapı ve sessiz bölge çizili. Sinema koltuğu seçer gibi |
| Masa durum renkleri | Trafik ışığı (aşağıda) |
| Öğrenci menüsü | Alt sekme çubuğu: Harita · Oturumum · Şikâyet · Bildirimler (rozetli) |
| Görevli paneli | Masaüstü dashboard (projektöre uygun) |

## Renkler (CSS değişkenleri, `:root` içinde)

```css
:root {
  --lacivert: #1E3A8A;      /* ana renk: başlık çubuğu, birincil buton, aktif sekme */
  --lacivert-koyu: #172554; /* hover, başlık yazısı */
  --turkuaz: #0EA5A4;       /* vurgu: AI kutusu, öneri parlaması, linkler */
  --zemin: #F7F8FC;         /* sayfa arka planı */
  --kart: #FFFFFF;          /* kart arka planı */
  --cizgi: #E2E8F0;         /* ince kenarlıklar, kroki duvarları */
  --yazi: #0F172A;          /* ana metin */
  --yazi-soluk: #64748B;    /* ikincil metin */

  /* Masa durumları (trafik ışığı) */
  --bos: #16A34A;           /* yeşil */
  --rezerve: #2563EB;       /* mavi */
  --dolu: #DC2626;          /* kırmızı */
  --molada: #F59E0B;        /* turuncu */
  --supheli: #9333EA;       /* mor + yanıp sönme animasyonu */

  /* Güven skoru bandı */
  --skor-iyi: #16A34A;      /* 80–100 */
  --skor-orta: #F59E0B;     /* 50–79 */
  --skor-dusuk: #EA580C;    /* 20–49 */
  --skor-yasak: #DC2626;    /* 0–19 */

  --radius: 16px;           /* kartlar */
  --radius-sm: 10px;        /* buton, input, masa */
  --golge: 0 4px 16px rgba(30, 58, 138, 0.08);
  --golge-buyuk: 0 10px 30px rgba(30, 58, 138, 0.15);
}
```

- Güneşli masa: masanın sağ üst köşesinde küçük ☀ işareti (sarı `#FACC15`).
- Priz: küçük ⚡ ikonu. Sessiz bölge: kroki üzerinde açık lacivert taralı alan (`rgba(30,58,138,0.05)`) + "Sessiz Bölge" etiketi.
- `supheli` masa: `@keyframes` ile 1 sn'lik opaklık yanıp sönmesi (`prefers-reduced-motion` ise kapalı).
- **Görünüm anahtarı "Klasik görünüm / YerVar görünümü"** (hem öğrenci haritasında hem görevli panelinde, kat seçicinin yanında hap şeklinde iki seçenekli anahtar; varsayılan YerVar, seçim `localStorage`'da):
  - **Klasik görünüm** = sistemsiz bir kütüphane böyle görür: `bos` yeşil, diğer her şey (rezerve/dolu/molada/supheli) **kırmızı**. Eşyalı-boş masalar da kırmızı → "yer yok" algısı.
  - **YerVar görünümü** = normal trafik ışığı renkleri; ek olarak `esyaliBos === true` olan masalar **sarı `--esyali: #EAB308`** + küçük 🎒 ikonu (şüpheli olanlar ayrıca yanıp söner). Lejantta "Eşyalı boş" maddesi görünür.
  - Anahtarın altında tek satır: "Klasikte X masa dolu görünüyor, aslında Y tanesi eşyalı boş."
- AI önerisi parlaması: önerilen masalar turkuaz 3px dış halka + hafif nabız animasyonu.

## Yazı tipi

- **Plus Jakarta Sans** (Google Fonts, 400/500/600/700/800). Yedek: `system-ui, sans-serif`.
- Ölçek: gövde 16px; küçük 13px; kart başlığı 18px/700; ekran başlığı 24px/800; büyük sayı (geri sayım, doluluk %) 40–48px/800, `font-variant-numeric: tabular-nums`.

## Bileşenler

- **Üst çubuk:** lacivert zemin, beyaz "YerVar" logosu (solda), sağda güven skoru rozeti (yuvarlak hap; renk skor bandına göre; ör. "Güven 92") ve kullanıcı adı. Görevli panelinde "Görevli Paneli".
- **Alt sekme çubuğu (öğrenci):** sabit altta, beyaz, 4 sekme ikon + etiket: 🗺 Harita · ⏱ Oturumum · 📣 Şikâyet · 🔔 Bildirimler. Aktif sekme lacivert, diğerleri soluk. Bildirimlerde okunmamış sayısı kırmızı rozet. `env(safe-area-inset-bottom)` dikkate alınır.
- **Kart:** beyaz, `--radius`, `--golge`, 16–20px iç boşluk.
- **Butonlar:** birincil = lacivert dolgu beyaz yazı; ikincil = beyaz dolgu lacivert kenarlık; tehlike = kırmızı; min yükseklik 48px (parmakla basılabilir), `--radius-sm`.
- **Masa (kroki üzerinde):** yuvarlak köşeli kare (~36–44px), durum rengiyle dolgu, ortada masa kodu (ör. "A-3") beyaz 11–12px/700. Seçilince lacivert 3px kalın halka + hafif büyüme. Sadece `bos` masalar tıklanabilir; diğerleri `cursor: not-allowed` ve tıklayınca durumu gösteren küçük ipucu.
- **Lejant:** harita altında 5 renkli nokta + etiket (Boş, Rezerve, Dolu, Molada, Şüpheli).
- **Doluluk göstergesi:** harita üstünde kart: büyük "%62 dolu" + ince ilerleme çubuğu + "12 boş / 30 masa".
- **Kat seçici:** "1. Kat / 2. Kat" segment butonu (hap şeklinde).
- **Bilet kartı (rezervasyon onayı / aktif oturum):** üstte masa kodu büyük, ortada kesik çizgi (bilet yırtığı görünümü, yanlarda yarım daire kesikler), altta durum ve geri sayım.
- **Geri sayım:** büyük `mm:ss`, altında açıklama ("Kapı QR'ını okutman için kalan süre"). Son 5 dk turuncu, aşımda kırmızı.
- **AI öneri kutusu:** turkuaz kenarlıklı kart, "✨ Yapay zekâya sor" başlığı, metin alanı (placeholder: "ör. sabah, güneş almayan, prizli bir masa"), kişi sayısı seçici (1·2·3·4 segment), "Öner" butonu. Sonuçlar: her öneri için masa kodları + puan + "neden" metni + "Bunu rezerve et" butonu; önerilen masalar haritada parlar.
- **Toast:** üstten kayan kısa mesaj (başarı yeşil, hata kırmızı, bilgi lacivert), 3 sn.
- **Bildirim kartı:** sol kenarda tür rengine göre 4px şerit, mesaj, göreli zaman ("2 dk önce"), okunmamışsa kalın.

## Ekranlar

### Öğrenci uygulaması (`/` → `index.html`, mobil öncelikli, max-width ~480px ortalanmış)
1. **Giriş:** "YerVar" büyük logo + slogan ("Kütüphanede yerin hazır"), örnek kullanıcı kartları listesi (`/api/users`): ad + güven skoru rozeti. Seçince `x-user-id` olarak `localStorage`'a yazılır.
2. **Harita sekmesi:** doluluk kartı → kat seçici → kroki (cam kenarı duvarlarda açık mavi kalın çizgi, cephe harfleri K/G/D/B kenarlarda, kapı simgesi, sessiz bölge alanı) → lejant → AI öneri kutusu. Boş masa seçilince alttan çıkan "bilet" paneli: masa özellikleri (⚡ priz, 🪟 cam kenarı, ☀ güneşli, 🤫 sessiz) + "Rezerve et" butonu. Ceza varsa buton pasif + "Ceza bitişi: 13:42".
3. **Oturumum sekmesi:** aktif oturum yoksa boş durum ("Aktif oturumun yok — haritadan masa seç"). Varsa bilet kartı + duruma göre:
   - `rezerve`: kapı QR geri sayımı, "Rezervasyonu iptal et".
   - `iceride`: masa QR geri sayımı (10 dk).
   - `oturuyor`: oturum bitişine kalan süre, "Yemek molası (60 dk)" ve "İhtiyaç molası (15 dk)" butonları (çıkış QR'ı ile de alınabilir), "Süreyi uzat", "Hâlâ buradayım" (istenmişse vurgulu).
   - `molada`: mola geri sayımı, aşımda kırmızı uyarı + "Molayı uzat (−3 puan)".
   - `cikti`: dönüş için kalan süre (20 dk).
   - Altta güven skoru kartı: büyük skor, band etiketi ("Normal / Kısıtlı / Rezervasyon yok / Yasaklı") ve etkisi.
4. **Şikâyet sekmesi:** masa seçici (yakındaki masalar veya kod girişi), metin alanı, "Gönder". Cevapta AI analizi kartı: kategori ikonu (🔊 ses, 📱 telefon, 🚶 hareket, ❔ diğer), ciddiyet 1–3 nokta, özet. "Şikâyetin anonimdir" notu.
5. **Bildirimler sekmesi:** bildirim kartları listesi, 3 sn'de bir yoklama.

### `scan.html` (QR hedefi, mobil)
- Ortada büyük ikon + başlık ("Kapı girişi", "Masa A-3", "Çıkış"). Kapıda "Konumun doğrulanıyor…" (tarayıcı konumu istenir). Çıkışta 3 büyük buton: "Yemek molası", "İhtiyaç molası", "Çıkış yap". Sonuç: büyük ✓ yeşil / ✕ kırmızı + açıklama + "Uygulamaya dön" butonu. Rezervasyonsuz kapı girişinde önerilen boş masalar listesi.
- Kullanıcı seçili değilse kısa kullanıcı seçimi gösterilir.

### `qr.html` (yazdırma)
- A4'e uygun ızgara: her kart QR + başlık (Kapı / Çıkış / Masa A-1 …). `@media print` ile sekmeler/butonlar gizli, kartlar sayfa bölünmesinde kesilmez.

### `staff.html` (görevli paneli, masaüstü, ≥1024px)
- **En üstte büyük değer sayacı** (tam genişlik, lacivert→turkuaz degrade kart, beyaz yazı): "Bugün işgalden kurtarılan" + dev rakam `X masa-saat` (64px/800, tabular-nums, değer artınca kısa sayma animasyonu) + altında küçük üç rakam: "Yanan rezervasyon · Otomatik boşaltma · Aktif uyarı" (`GET /api/stats`, 3 sn'de bir).
- Üst çubuk: "YerVar · Görevli Paneli", simülasyon saati, **"+10 dk zamanı hızlandır"** (turkuaz) ve **"Sıfırla"** (ikincil, kırmızı kenarlık) butonları.
- İstatistik şeridi: 4 kart — Doluluk %, Boş, Molada, Şüpheli (şüpheli > 0 ise mor vurgulu).
- Sol (~65%): büyük canlı kroki, her iki kat yan yana veya kat seçici; masaya tıklayınca oturan kullanıcı/oturum durumu.
- Sağ (~35%): bildirim akışı (`?rol=gorevli`, 3 sn'de bir), en yeni üstte; her kartta aksiyon butonları: "Kontrol edildi", "Masayı boşalt", "Asılsız". Çözülen kart soluklaşır.
