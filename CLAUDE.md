# CLAUDE.md

Bu dosya, bu repoda çalışan Claude Code ajanına yol gösterir. İki kişilik ekibiz ama **tüm kodu tek kişi (Kaan) tek bilgisayarda, tek Claude Code ile yazıyor.** Bu dosya ortak sözleşmemizdir; değiştirince commit + push yapın.

## Proje: PAÜ Kütüphane Otomasyonu (çalışma adı: **YerVar**)

- **Problem (1 cümle):** Sınav haftası kütüphanede yer bulunamıyor; masalar çanta bırakılarak saatlerce işgal ediliyor, yer arayanlar dolaşıp çalışanların dikkatini dağıtıyor.
- **Çözümümüz (1 cümle):** Telefondan canlı kat planında boş masayı görüp bilet alır gibi rezervasyon yapılan, QR + konumla giriş/oturma/mola takibi yapan, güven skoru ve yapay zekâ destekli masa önerisi/şikâyet analizi olan bir kütüphane sistemi.
- **Demo akışı:** Öğrenci telefondan haritaya bakar → AI'a "sabah, güneş almayan, prizli" der → önerilen masayı rezerve eder → kapı QR'ı (konum doğrulamalı) → masa QR'ı → yemek molası alır → "zamanı hızlandır" ile mola aşılır → uyarı, uzatma, güven skoru düşer → yan masalardan gürültü şikâyeti → AI sınıflandırır → uyarı → görevli paneline bildirim.

## Kurallar (iş mantığı) — A BLOK (13:55) — sabitler `backend/rules.js` içinde tek yerde durur

**Mekân:** A Blok tek salon, **6 masa × 4 koltuk = 24 koltuk** (14:05 düzeni: 2 sıra × 3 masa, aralarda koridor; Batı pencere Masa 1/4, Doğu pencere Masa 3/6, Kuzey pencere üst sıra). Rezervasyon, QR ve API'deki `Table` = **koltuk**; id `1-A … 6-D` (A sol üst, B sağ üst, C sol alt, D sağ alt), `masaNo: 1–6`, `koltuk: A–D` (kat sekmesi yok; geriye uyum için `kat: 1`). Koltuk: `priz` (her masada 2), `camKenari`, `pencereYonu` (dogu/bati/kuzey/null), `bolge` (sessiz = Masa 1 ve 2 / normal). Grup önerisi (2–4 kişi) önce aynı masadaki koltukları önerir.
**Renkler (öğrenci ve görevli AYNI):** yeşil boş · mavi rezerve · kırmızı dolu · sarı molada. Lejant her zaman görünür.

| Kural | Değer |
|---|---|
| Kapı QR'ı | **Tek kapı QR'ı.** İçeride değilse → GİRİŞ; içerideyse (oturuyor) → ÇIKIŞ menüsü: tamamen çık / yemek molası / ihtiyaç molası |
| Masa QR'ı | Kapıdan (giriş) sonra 10 dk geçerli; yoksa masa boşalır |
| Konum | Kapıda ≤ 75 m. Görevli Demo menüsünden simüle konum: **Salonda** (kabul) / **Evde** (kapı reddedilir, 403) / **Kapalı** (kontrol yok) |
| Rezervasyon türü | **anlık** (herkes; başlangıç şimdi) · **önceden** (sadece skor 80–100, günde 1; başlangıç ileri saat) |
| Rezervasyon süresi | 1 / 2 / 3 / 4 saat |
| Yanma | Başlangıçtan 20 dk içinde kapı QR'ı yoksa rezervasyon yanar (öğrenciye + görevliye bilgi bildirimi) |
| Yemek molası | 60 dk, oturumda 1 kez |
| İhtiyaç molası | 15 dk, saatte 1 kez; ekranda "Sonraki ihtiyaç molası hakkı: HH:MM" |
| Mola uzatma | 1 kez +15 dk (−1 puan) |
| Mola bitimine 5 dk kala | bildirim |
| Mola aşımı | 5 dk tolerans → masa boşalır, −5, görevliye "masada eşya olabilir" |
| Şikâyet | Masaya yapılır; kategori: gürültü / telefon / yemek / masa işgali / diğer (+ isteğe bağlı metin → AI özet). Şikâyet eden masasında oturuyor olmalı. Ağırlık = şikâyetçi skoru/100; 15 dk içinde farklı kişiler toplanır: toplam ≥ 2 → masadakine uyarı; ≥ 4 → görevliye "kontrole git". Görevli kuyruğu: **Doğrula** (masadakine −10) / **Sorun yok**. Şikâyet eden anonim |
| Rezervasyonsuz gelen | Kapı GİRİŞ'inden sonra boş masanın QR'ını okutarak doğrudan oturur (AI önerisi gösterilir) |

### Güven skoru (100'den başlar, en fazla 100)

| Olay | Puan |
|---|---|
| Rezervasyona gelmeme (yanma) | −5 |
| Mola aşımı (tolerans sonrası boşaltma) | −5 |
| Mola uzatma | −1 |
| Doğrulanmış şikâyet (görevli "Doğrula") | −10 |
| Sorunsuz biten oturum | +2 |

**Yasak kademesi** — puan düşüren her olaydan sonra (uzatma −1 hariç), düşüş SONRASI skora göre yeni rezervasyon yasağı:

| Skor | Yasak |
|---|---|
| 80–100 | 30 dk |
| 60–79 | 50 dk |
| 40–59 | 1,5 saat |
| 20–39 | 4 saat |
| 0–19 | 12 saat |

Öğrenci ekranında **puan geçmişi** (sebep + saat + değişim) ve "sonraki kademeye X puan" gösterilir.

## Yapay zekâ

- **Filtre şeması tek kaynak:** `backend/filters.js` → `{ priz, camKenari, sessiz, gunesAlmayan: bool|null; kisi: 1–4; kat: 1|2|null; sure: dakika|null }` (null = fark etmez) + `parseQuery`, `toQuery`, `validate`. Frontend aynı dosyayı `/filters.js` olarak kullanır. Öneri = query string: hızlı etiketler LLM'siz `GET /api/tables?…` çağırır; sohbet LLM'le filtre üretir, aynı query'ye çevrilir.
- **Masa önerisi:** Her masanın verisi: `priz`, `camKenari`, `cephe` (dogu/bati/kuzey/guney/ic), `sessizBolge`, `kat`, `x`,`y`. Güneş durumu saat + cepheden hesaplanır (sabah doğu, öğleden sonra batı güneşli). LLM kullanıcının serbest metnini filtre JSON'una çevirir → puanlama algoritması boş masaları sıralar → LLM kısa "neden bu masa" açıklaması yazar.
- **Grup önerisi (2/3/4):** algoritma birbirine en yakın N boş masa kümesini bulur (mesafe toplamı en küçük), tercihler LLM ile ayrıştırılır.
- **Şikâyet analizi:** serbest metin → LLM ile `{kategori: ses|telefon|hareket|diger, ciddiyet: 1-3, ozet}`. Görevliye giden bildirimi LLM özetler.
- **LLM:** Google Gemini (`GEMINI_API_KEY`, `.env` içinde, ASLA commit'lenmez). Anahtar yoksa veya hata olursa **kural tabanlı yedek** çalışır; demo asla LLM yüzünden çökmez.

## Ekip ve sorumluluklar

- **Kaan:** tüm kod — `backend/` ve `frontend/` (tek proje, tek kişi). Tasarım kararlarını Kaan verir: Claude Code arayüz tasarımı (renk, tema, yerleşim, ekran yapısı) konusunda kod yazmadan önce Kaan'a kısa, numaralı seçeneklerle sorar.
- **Kerem:** sunum (3 dk), demo senaryosu ve provası, test etme, QR'ların hazırlanması, Gemini API anahtarı. Kerem koda dokunmaz; dokunması gerekirse önce Kaan'a haber verir.
- Tek kişi yazdığı için mock'a gerek yok: önce backend'in ilgili endpoint'i, hemen ardından onu kullanan ekran (dikey dilimler halinde ilerle).

## Teknoloji ve komutlar

- Node.js 22+. Backend: Express 5 (yeni paket eklemeden önce düşünün). Frontend: vanilla HTML/CSS/JS, build adımı yok.
- Backend, `frontend/` klasörünü de statik olarak sunar: tek sunucu, tek port.
- Veri bellekte tutulur (sunucu yeniden başlarsa örnek veriye döner). Veritabanı yok.
- Zaman: tüm kurallar `now()` fonksiyonunu kullanır; `now() = Date.now() + zamanKaydirma`. "Zamanı hızlandır" bu kaydırmayı artırır. Kontroller her istekte ve 5 sn'de bir çalışır.
- Gerçek öğrenci verisi YOK; örnek kullanıcılar: `u1`…`u8` (isimler uydurma).

```powershell
cd backend; npm install
npm start        # http://localhost:3000  (sağlık kontrolü: /api/health)
```

Sayfalar: `/` öğrenci uygulaması · `/staff.html` görevli paneli · `/scan.html?type=entrance` kapı QR hedefi · `/scan.html?type=table&id=1-A` masa QR hedefi · `/scan.html?type=exit` çıkış QR hedefi · `/qr.html` tüm QR'ları yazdırma sayfası.

## API sözleşmesi

Tüm istek ve cevaplar JSON. Tüm endpoint'ler `/api` ile başlar. Kullanıcı kimliği `x-user-id` başlığıyla gönderilir (giriş = örnek kullanıcı seçimi).
Hata formatı: `{ "error": { "message": "..." } }` ve uygun durum kodu (400, 401, 403, 404, 409, 500).

**Tipler**
- `Table`: `{ id, kat, x, y, priz, camKenari, cephe, sessizBolge, durum: "bos"|"rezerve"|"dolu"|"molada"|"supheli", gunesli }`
- `User`: `{ id, ad, guvenSkoru, cezaBitis: ISO|null, aktifOturum: Session|null }`
- `Session`: `{ id, userId, tableId, durum: "rezerve"|"iceride"|"oturuyor"|"molada"|"cikti"|"bitti"|"yandi", rezervasyonZamani, sonGecerlilik, molaTuru: "yemek"|"ihtiyac"|null, molaBitis, oturumBitis }`
- `Notification`: `{ id, userId|null, rol: "ogrenci"|"gorevli", tur, mesaj, zaman, okundu }`
- **Ek alanlar (ayrıntı `backend/CONTRACT.md`):** `User.seviye`; `Session.grupMasalari`, `Session.halaBuradaSoruldu`, `Session.uzatildi`; `Table.kullaniciAd`, `Table.esyaliBos`; `Notification.tableId`, `Notification.cozuldu`. `GET /api/me` ve `GET /api/tables` cevabında `simdi` (simülasyon saati, ISO); `/api/health` `time` = simülasyon saati.

| Metot | Yol | İstek (body) | Cevap |
|---|---|---|---|
| GET | /api/health | - | `{ ok, time }` |
| GET | /api/users | - | `User[]` (giriş ekranı için) |
| GET | /api/me | - | `User` |
| GET | /api/tables | sorgu (isteğe bağlı): `?priz=1&camKenari=1&sessiz=1&gunesAlmayan=1&kisi=2&kat=1&sure=120` (şema: `backend/filters.js`) | `{ tables: Table[], doluluk: { toplam, bos, oran }, simdi, filtre, query, oneriler: [{ tableIds, puan, eslesen: string[], eslesmeyen: string[] }], gevsetildi: string[] }` — sorgu yoksa `oneriler: []` |
| POST | /api/reservations | `{ tableIds: string[] }` (grup için birden fazla; ilk masa isteyen kişinin) | 201 `Session` / 403 ceza / 409 masa dolu |
| DELETE | /api/reservations/:id | - | `{ ok }` |
| POST | /api/scan/entrance | `{ lat, lng }` | `{ session, oneriler? }` (rezervasyonsuzsa AI önerileri) |
| POST | /api/scan/table | `{ tableId }` | `Session` |
| POST | /api/scan/exit | `{ tur: "yemek"|"ihtiyac"|"cikis" }` | `Session` |
| POST | /api/scan/return | `{ tableId }` | `Session` (moladan dönüş = masa QR) |
| POST | /api/session/extend | `{ tur: "mola"|"oturum" }` | `{ session, user }` |
| POST | /api/session/still-here | - | `Session` |
| POST | /api/complaints | `{ tableId, metin }` | `{ ok, analiz: { kategori, ciddiyet, ozet } }` |
| POST | /api/ai/recommend | `{ metin, oncekiFiltre? }` | `{ filtre, query, oneriler: [{ tableIds, puan, eslesen, eslesmeyen }], neden, gevsetildi }` |
| GET | /api/notifications | `?rol=gorevli` (yoksa x-user-id'ye göre) | `Notification[]` |
| POST | /api/staff/notifications/:id/resolve | `{ aksiyon: "kontrol_edildi"|"masa_bosalt"|"asilsiz" }` | `{ ok }` |
| GET | /api/stats | - | `{ kurtarilanMasaSaat, yananRezervasyon, otomatikBosaltma, aktifUyari }` (görevli paneli değer sayacı) |
| POST | /api/admin/time-skip | `{ dakika }` | `{ simdi }` |
| POST | /api/admin/reset | - | `{ ok }` |
| POST | /api/scan/door | `{ lat, lng }` | içeride değilse giriş: `{ islem:"giris", session, oneriler? }`; oturuyorsa `{ islem:"cikis_menu", session }` (sonra `POST /api/scan/exit`) |
| GET | /api/staff/complaints | - | `ComplaintGroup[]` |
| POST | /api/staff/complaints/:id/resolve | `{ karar: "dogrula"\|"sorun_yok" }` | `{ ok }` |
| GET/POST | /api/admin/location | POST `{ mod: "salonda"\|"evde"\|"kapali" }` | `{ mod }` |

**A Blok ekleri (13:55):** `POST /api/reservations { tableIds, tur: "anlik"|"onceden", baslangic?: ISO, sureSaat: 1–4 }`. `POST /api/complaints { tableId, kategori: "gurultu"|"telefon"|"yemek"|"masa_isgali"|"diger", metin? }` → `{ ok, analiz }`. `Table` += `pencereYonu, bolge, ileriRezerve: bool, rezervasyonlar: [{ baslangic, bitis }]` (başlangıcına > 20 dk olan rezervasyon haritada boş + 🕒; çakışma — aradaki 20 dk dahil — 409) (eski `cephe, sessizBolge, kat:1` AI için korunur); `durum` artık `bos|rezerve|dolu|molada` (supheli yok). `User` += `puanGecmisi: [{ zaman, degisim, sebep, skor }]`, `kademe: { ad, min, max, yasakDk }`, `sonrakiKademeIcin: number|null`. `Session` += `tur, baslangic, sureSaat, kapiZamani, yemekMolasiKullanildi, sonrakiIhtiyacMolasi: ISO|null`. `ComplaintGroup`: `{ id, tableId, kategoriler: string[], toplamAgirlik, sayi, ozet, zaman, durum: "bekliyor"|"dogrulandi"|"sorun_yok" }`. Ayrıntı: `backend/CONTRACT.md` "A Blok".

Sözleşmede olmayan bir alan adı ya da endpoint uydurmayın. Değişiklik gerekiyorsa önce bu tabloyu güncelleyin.

## Yol haritası (son commit 14:45, kesin sınır 15:00)

| Saat | Kaan (tüm kod) | Kerem (sunum + test) |
|---|---|---|
| 12:15–12:30 | Tasarım kararları (Claude Code sorar) + örnek veri (2 kat, ~30 masa), `rules.js`, `now()`/time-skip | Gemini API anahtarı, demo senaryosu taslağı |
| 12:30–13:00 | **Dilim 1:** GET tables/users/me + giriş ekranı + kat planı (renkli masalar, doluluk oranı) | Sunum iskeleti (problem, çözüm, AI, değer) |
| 13:00–13:35 | **Dilim 2:** rezervasyon, yanma + ceza, scan entrance/table/exit/return, mola, otomatik çıkış, güven skoru + bunların ekranları (`scan.html`, `qr.html`, mola, bildirim, skor) | Her biten dilimi telefonda test, hataları Kaan'a bildir |
| 13:35–14:05 | **Dilim 3 (AI):** masa/grup önerisi + şikâyet analizi (Gemini + kural tabanlı yedek) + ekranları | QR'ları yazdır/hazırla, ekran görüntüleri |
| 14:05–14:20 | **Dilim 4:** görevli paneli + "zamanı hızlandır" | Uçtan uca demo provası |
| 14:20–14:30 | Hata düzeltme | Yedek ekran kaydı |
| **14:30** | **Kod donması — yeni özellik yok** | Sunum son hali |
| **14:45** | **Son commit + push, GitHub'da kontrol** | Prova |

Her dilim bittiğinde çalışır durumda commit + push. Süre yetmezse öncelik sırası: Dilim 1 → 2 → 3 (AI) → 4; grup önerisi en son.

Zaman kalırsa: bekleme listesi, engelli masaları, dinamik QR.

## Kurallar

- Arayüz metinleri Türkçe.
- Küçük adımlarla ilerleyin; her çalışan adımdan sonra commit + push. Çalışmaya başlamadan ve push'tan önce `git pull`.
- `.env` ve API anahtarları asla commit'lenmez.
- Yeni npm paketi eklemeden önce gerçekten gerekli mi düşünün.
- Kod değiştirdikten sonra sunucuyu çalıştırıp endpoint'i çağırarak doğrulayın.
