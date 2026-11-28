# CLAUDE.md

Bu dosya, bu repoda çalışan Claude Code ajanlarına yol gösterir. İki kişilik ekibiz ve iki ayrı bilgisayarda iki ayrı Claude ile aynı repo üzerinde çalışıyoruz. Bu dosya ortak sözleşmemizdir; değiştirince commit + push yapın.

## Proje: PAÜ Kütüphane Otomasyonu (çalışma adı: **YerVar**)

- **Problem (1 cümle):** Sınav haftası kütüphanede yer bulunamıyor; masalar çanta bırakılarak saatlerce işgal ediliyor, yer arayanlar dolaşıp çalışanların dikkatini dağıtıyor.
- **Çözümümüz (1 cümle):** Telefondan canlı kat planında boş masayı görüp bilet alır gibi rezervasyon yapılan, QR + konumla giriş/oturma/mola takibi yapan, güven skoru ve yapay zekâ destekli masa önerisi/şikâyet analizi olan bir kütüphane sistemi.
- **Demo akışı:** Öğrenci telefondan haritaya bakar → AI'a "sabah, güneş almayan, prizli" der → önerilen masayı rezerve eder → kapı QR'ı (konum doğrulamalı) → masa QR'ı → yemek molası alır → "zamanı hızlandır" ile mola aşılır → uyarı, uzatma, güven skoru düşer → yan masalardan gürültü şikâyeti → AI sınıflandırır → uyarı → görevli paneline bildirim.

## Kurallar (iş mantığı) — sabitler `backend/rules.js` içinde tek yerde durur

| Kural | Değer |
|---|---|
| Rezervasyon en erken | başlangıçtan 20 dk önce (güven skoruna göre değişir) |
| Rezervasyon sonrası kapı QR'ı okutma süresi | 20 dk, okutmazsa rezervasyon **yanar** |
| Yanma cezası | 30 dk yeni rezervasyon yasağı (skora göre uzar) |
| Kapıdan sonra masa QR'ı | 10 dk içinde, yoksa masa boşalır |
| Maks. oturum | 3 saat; bekleyen yoksa uzatılabilir (uzun çalışma için "süre uzat") |
| Yemek molası | 60 dk, 4 saatte 1 kez |
| İhtiyaç molası | 15 dk, saatte 1 kez |
| Mola bitimine 5 dk kala | hatırlatma bildirimi |
| Mola aşımı | bildirim → uzatabilir (−3 puan) → +10 dk sonra masa boşalır, görevliye bildirim |
| Molasız çıkış | çıkış QR'ı okutup mola seçmediyse 20 dk içinde dönmezse otomatik çıkış, masa boşalır |
| "Hâlâ burada mısın?" | belirli aralıklarla; 15 dk cevap yoksa masa "şüpheli" + görevliye bildirim |
| Konum doğrulama | kapı QR'ı okutulurken tarayıcı konumu kütüphaneye ≤ 100 m olmalı (QR fotoğrafının paylaşılmasını önler). Demoda `SIMULATE_LOCATION` ile atlanabilir |
| Şikâyet | sadece check-in yapmış ve şikâyet edilen masaya ≤ 2 masa mesafedeki kişiler; 15 dk içinde **2 farklı kişi → kullanıcıya uyarı**, **3+ farklı kişi → görevliye "masaya kontrole git"** bildirimi; şikâyet eden anonim |
| Rezervasyonsuz gelen | kapı QR'ından sonra AI önerisiyle boş masalar gösterilir, masa QR'ı okutarak doğrudan oturur |

### Güven skoru (100'den başlar, en fazla 100)

| Olay | Puan |
|---|---|
| Rezervasyona gelmeme (yanma) | −15 |
| Mola aşımı | −5 (her 10 dk) |
| Mola/oturum uzatma (aşım sonrası) | −3 |
| Gürültü uyarısı alma | −10 |
| Görevli müdahalesi | −20 |
| Asılsız şikâyet (görevli "asılsız" derse, şikâyet edene) | −5 |
| Sorunsuz biten oturum | +2 |

| Skor | Etki |
|---|---|
| 80–100 | normal: 20 dk önceden rezervasyon, maks 3 saat, ceza 30 dk |
| 50–79 | 10 dk önceden, maks 2 saat, ceza 60 dk |
| 20–49 | rezervasyon yok, sadece rezervasyonsuz oturma |
| 0–19 | 24 saat yasak |

## Yapay zekâ

- **Masa önerisi:** Her masanın verisi: `priz`, `camKenari`, `cephe` (dogu/bati/kuzey/guney/ic), `sessizBolge`, `kat`, `x`,`y`. Güneş durumu saat + cepheden hesaplanır (sabah doğu, öğleden sonra batı güneşli). LLM kullanıcının serbest metnini filtre JSON'una çevirir → puanlama algoritması boş masaları sıralar → LLM kısa "neden bu masa" açıklaması yazar.
- **Grup önerisi (2/3/4):** algoritma birbirine en yakın N boş masa kümesini bulur (mesafe toplamı en küçük), tercihler LLM ile ayrıştırılır.
- **Şikâyet analizi:** serbest metin → LLM ile `{kategori: ses|telefon|hareket|diger, ciddiyet: 1-3, ozet}`. Görevliye giden bildirimi LLM özetler.
- **LLM:** Google Gemini (`GEMINI_API_KEY`, `.env` içinde, ASLA commit'lenmez). Anahtar yoksa veya hata olursa **kural tabanlı yedek** çalışır; demo asla LLM yüzünden çökmez.

## Ekip ve sorumluluklar

- **Kerem:** `backend/` — veri (bellekte + örnek veri), kural motoru, zamanlayıcı, tüm API'ler, Gemini entegrasyonu.
- **Kaan:** `frontend/` — öğrenci uygulaması (mobil öncelikli), QR sayfaları, görevli paneli, sunum.
- Kendi klasörünüzün dışındaki dosyaları değiştirmeden önce ekip arkadaşına haber verin.
- Frontend, backend hazır olmadan `frontend/mock.js` ile sahte veriyle çalışabilir; API sözleşmesine birebir uyar.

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

Sayfalar: `/` öğrenci uygulaması · `/staff.html` görevli paneli · `/scan.html?type=entrance` kapı QR hedefi · `/scan.html?type=table&id=A-1` masa QR hedefi · `/scan.html?type=exit` çıkış QR hedefi · `/qr.html` tüm QR'ları yazdırma sayfası.

## API sözleşmesi

Tüm istek ve cevaplar JSON. Tüm endpoint'ler `/api` ile başlar. Kullanıcı kimliği `x-user-id` başlığıyla gönderilir (giriş = örnek kullanıcı seçimi).
Hata formatı: `{ "error": { "message": "..." } }` ve uygun durum kodu (400, 401, 403, 404, 409, 500).

**Tipler**
- `Table`: `{ id, kat, x, y, priz, camKenari, cephe, sessizBolge, durum: "bos"|"rezerve"|"dolu"|"molada"|"supheli", gunesli }`
- `User`: `{ id, ad, guvenSkoru, cezaBitis: ISO|null, aktifOturum: Session|null }`
- `Session`: `{ id, userId, tableId, durum: "rezerve"|"iceride"|"oturuyor"|"molada"|"cikti"|"bitti"|"yandi", rezervasyonZamani, sonGecerlilik, molaTuru: "yemek"|"ihtiyac"|null, molaBitis, oturumBitis }`
- `Notification`: `{ id, userId|null, rol: "ogrenci"|"gorevli", tur, mesaj, zaman, okundu }`

| Metot | Yol | İstek (body) | Cevap |
|---|---|---|---|
| GET | /api/health | - | `{ ok, time }` |
| GET | /api/users | - | `User[]` (giriş ekranı için) |
| GET | /api/me | - | `User` |
| GET | /api/tables | - | `{ tables: Table[], doluluk: { toplam, bos, oran } }` |
| POST | /api/reservations | `{ tableIds: string[] }` (grup için birden fazla; ilk masa isteyen kişinin) | 201 `Session` / 403 ceza / 409 masa dolu |
| DELETE | /api/reservations/:id | - | `{ ok }` |
| POST | /api/scan/entrance | `{ lat, lng }` | `{ session, oneriler? }` (rezervasyonsuzsa AI önerileri) |
| POST | /api/scan/table | `{ tableId }` | `Session` |
| POST | /api/scan/exit | `{ tur: "yemek"|"ihtiyac"|"cikis" }` | `Session` |
| POST | /api/scan/return | `{ tableId }` | `Session` (moladan dönüş = masa QR) |
| POST | /api/session/extend | `{ tur: "mola"|"oturum" }` | `{ session, user }` |
| POST | /api/session/still-here | - | `Session` |
| POST | /api/complaints | `{ tableId, metin }` | `{ ok, analiz: { kategori, ciddiyet, ozet } }` |
| POST | /api/ai/recommend | `{ metin, kisiSayisi }` | `{ filtre, oneriler: [{ tableIds, puan, neden }] }` |
| GET | /api/notifications | `?rol=gorevli` (yoksa x-user-id'ye göre) | `Notification[]` |
| POST | /api/staff/notifications/:id/resolve | `{ aksiyon: "kontrol_edildi"|"masa_bosalt"|"asilsiz" }` | `{ ok }` |
| POST | /api/admin/time-skip | `{ dakika }` | `{ simdi }` |
| POST | /api/admin/reset | - | `{ ok }` |

Sözleşmede olmayan bir alan adı ya da endpoint uydurmayın. Değişiklik gerekiyorsa önce bu tabloyu güncelleyin.

## Yol haritası (son commit 14:45, kesin sınır 15:00)

| Saat | Kerem (backend) | Kaan (frontend + sunum) |
|---|---|---|
| 12:15–12:45 | Örnek veri (2 kat, ~30 masa), `rules.js`, `now()`/time-skip, GET tables/users/me | `mock.js`, kat planı (renkli masalar), giriş ekranı, doluluk oranı |
| 12:45–13:30 | Rezervasyon, yanma + ceza, scan entrance/table/exit/return, mola, otomatik çıkış, güven skoru | Rezervasyon akışı, QR sayfaları (`scan.html`, `qr.html`), mola ekranı, bildirim kutusu, güven skoru göstergesi |
| 13:30–14:00 | Şikâyet kuralı + Gemini analizi, AI masa/grup önerisi + kural tabanlı yedek, bildirimler | AI öneri arayüzü (metin kutusu + grup sayısı, önerilen masalar parlar), şikâyet ekranı, görevli paneli |
| 14:00–14:20 | **Entegrasyon:** mock'tan gerçek API'ye geçiş, uçtan uca demo akışı | aynı |
| 14:20–14:30 | Hata düzeltme | Hata düzeltme, ekran görüntüsü/yedek video |
| **14:30** | **Kod donması — yeni özellik yok** | Sunum (3 dk: problem, çözüm, AI, değer) |
| **14:45** | **Son commit + push, GitHub'da kontrol** | Prova |

Zaman kalırsa: bekleme listesi, engelli masaları, dinamik QR.

## Kurallar

- Arayüz metinleri Türkçe.
- Küçük adımlarla ilerleyin; her çalışan adımdan sonra commit + push. Çalışmaya başlamadan ve push'tan önce `git pull`.
- `.env` ve API anahtarları asla commit'lenmez.
- Yeni npm paketi eklemeden önce gerçekten gerekli mi düşünün.
- Kod değiştirdikten sonra sunucuyu çalıştırıp endpoint'i çağırarak doğrulayın.
