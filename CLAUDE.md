# CLAUDE.md

Bu dosya, bu repoda çalışan Claude Code ajanına yol gösterir. İki kişilik ekibiz ama **tüm kodu tek kişi (Kaan) tek bilgisayarda, tek Claude Code ile yazıyor.** Bu dosya ortak sözleşmemizdir; değiştirince commit + push yapın.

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

Sayfalar: `/` öğrenci uygulaması · `/staff.html` görevli paneli · `/scan.html?type=entrance` kapı QR hedefi · `/scan.html?type=table&id=A-1` masa QR hedefi · `/scan.html?type=exit` çıkış QR hedefi · `/qr.html` tüm QR'ları yazdırma sayfası.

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
