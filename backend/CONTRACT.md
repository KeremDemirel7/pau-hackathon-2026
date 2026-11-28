# CONTRACT.md — modüller arası iç arayüz

CLAUDE.md'deki HTTP API sözleşmesini tamamlar. Paralel çalışan ajanlar çakışmasın diye her modülün sahibi ve dışa açtığı yüzey burada sabittir. Değişiklik gerekiyorsa koda değil, raporuna yaz; orkestratör bu dosyayı günceller.

## Dosya sahipliği

| Dosya | Sahip | Not |
|---|---|---|
| `backend/server.js` | Ajan A | Express rotaları, `.env` yükleme, 5 sn'lik zamanlayıcı |
| `backend/data.js` | Ajan A | Örnek veri + bellek içi durum + `resetData()` |
| `backend/rules.js` | Ajan A | Tüm sabitler + kural motoru |
| `backend/clock.js` | Ajan A | `now()`, `skip(dakika)`, `resetClock()` |
| `backend/filters.js` | Orkestratör | Filtre şeması tek kaynak (backend + frontend `/filters.js`) |
| `backend/ranking.js` | Backend ajanı | Eleme + puanlama + gruplama + gevşetme (saf, deterministik) |
| `backend/ai.js`, `backend/ai.test.js` | Backend ajanı | `recommendTables` + `analyzeComplaint` |
| `frontend/kroki.js`, `frontend/style.css`, `frontend/api.js` | Orkestratör | Ortak katman (13:05 sadeleştirmeden beri dondurulmuş; değişiklik orkestratörden) |
| `frontend/index.html`, `frontend/app.js`, `frontend/ogrenci.css` | Ajan 1 | Öğrenci uygulaması |
| `frontend/staff.html`, `frontend/staff.js`, `frontend/staff.css` | Ajan 2 | Görevli paneli |
| `frontend/scan.*`, `frontend/qr.*` | (ilk sürüm Ajan B) | |
| `demo/**`, `README.md` | Ajan D | |

Modül sistemi: **ESM** (`package.json` → `"type": "module"`), `import`/`export`. Node 22+. Yeni npm paketi yok.

## Ortam değişkenleri

- `.env` dosyası `backend/.env` konumundadır (commit'lenmez). `server.js` en başta `try { process.loadEnvFile(new URL('./.env', import.meta.url)) } catch {}` ile yükler (Node 22 yerleşik).
- `GEMINI_API_KEY` — yoksa AI kural tabanlı yedekle çalışır.
- `GEMINI_MODEL` — varsayılan `gemini-2.5-flash`.
- `SIMULATE_LOCATION` — `"1"` ise kapı QR'ında konum kontrolü atlanır.
- `PORT` — varsayılan 3000.
- `ai.js` ortam değişkenlerini **çağrı anında** okur (import anında değil), çünkü `.env` yüklemesi import'lardan sonra çalışabilir.

## Zaman

- `clock.js`: `export function now(): number` (ms, `Date.now() + kaydirma`), `export function skip(dakika): number` (yeni now), `export function resetClock()`.
- Saat dilimi: sunucunun yerel saati (Türkiye). "Saat" gereken her yerde `new Date(now).getHours()`.
- **Güneş kuralı** (hem `rules.js` → `Table.gunesli`, hem `ai.js` aynı kuralı kendi içinde uygular; ortak import yok):
  - `camKenari === true` değilse güneşli değil.
  - `cephe === "dogu"` → saat 07:00–11:59 arası güneşli.
  - `cephe === "bati"` → saat 13:00–18:59 arası güneşli.
  - `cephe === "guney"` → saat 10:00–15:59 arası güneşli.
  - `kuzey` ve `ic` → hiçbir zaman.

## Masa verisi (data.js)

- 2 kat, 30 masa: 1. kat `A-1`…`A-15` (`kat: 1`), 2. kat `B-1`…`B-15` (`kat: 2`).
- `x`, `y`: kat planı üzerinde **0–100 yüzde koordinat** (frontend mutlak konumlandırır). Komşu masalar arası ~12–15 birim.
- Her katta: doğu (x≈90) ve batı (x≈10) duvarında cam kenarı masalar, kuzey/güney kenarında birkaç masa, ortada `ic` masalar; her katta bir `sessizBolge` grubu (4–5 masa); priz yaklaşık yarısında.
- Kapı: 1. katta `y≈100` (alt kenar) ortası. Frontend kapı simgesini buraya çizer.
- Mesafe: aynı kattaki iki masa arası öklid mesafesi `(x,y)` üzerinden; farklı katlar = sonsuz.
- "≤ 2 masa mesafe" = aynı kat ve mesafe ≤ `rules.SIKAYET_MESAFE` (= 30).

## ai.js (Ajan C) — dışa açtığı yüzey, BAŞKA export yok

```js
export async function recommendTables({ metin, kisiSayisi, tables, now }) 
  // metin: string (boş olabilir), kisiSayisi: 1–4 tamsayı,
  // tables: Table[] (CLAUDE.md tipi; sadece durum === "bos" olanlar önerilir),
  // now: number (ms, clock.now())
  // → { filtre, oneriler: [{ tableIds: string[], puan: number, neden: string }] }

export async function analyzeComplaint(metin)
  // metin: string
  // → { kategori: "ses"|"telefon"|"hareket"|"diger", ciddiyet: 1|2|3, ozet: string }
```

- **filtre** şekli (her alan `null` = fark etmez):
  `{ priz: boolean|null, camKenari: boolean|null, sessiz: boolean|null, gunes: "istiyor"|"istemiyor"|null, kat: 1|2|null }`
- **oneriler**: en fazla 3, en iyi önce. `kisiSayisi > 1` ise her öneri aynı kattaki birbirine en yakın `kisiSayisi` boş masadır (`tableIds.length === kisiSayisi`); yeterli boş masa yoksa `oneriler: []`. `puan`: 0–100 tamsayı. `neden`: kısa Türkçe cümle (≤ 140 karakter).
- Gemini: Node yerleşik `fetch`, `POST https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, başlık `x-goog-api-key`, `generationConfig.responseMimeType: "application/json"`. Her çağrı `AbortSignal.timeout(5000)`.
- Anahtar yoksa, HTTP hatası, zaman aşımı veya geçersiz JSON olursa **kural tabanlı yedek** (anahtar kelime eşleme) — fonksiyonlar **asla throw etmez**, her zaman geçerli şekil döner.
- Çıktı doğrulaması: LLM'den gelen kategori/ciddiyet/filtre değerleri izinli kümede değilse yedeğe düşülür veya düzeltilir; LLM'in uydurduğu masa kodları kabul edilmez (masa seçimini her zaman algoritma yapar, LLM sadece filtre ve `neden` üretir).

## Öneri hattı (13:25 — query string tabanlı)

### filters.js (tek kaynak, saf ESM, tarayıcıda da çalışır)
- Filtre: `{ priz, camKenari, sessiz, gunesAlmayan: boolean|null; kisi: 1–4 (varsayılan 1); kat: 1|2|null; sure: dakika|null (15–480) }`. `null` = fark etmez. `false` = "olmasın" (ör. `priz:false` prizsiz).
- **Zorunlu (eler):** masa boş olmalı, `kisi` (kisi>1 → aynı katta yan yana N boş masa), `kat`. **Tercih (puanlar, gerekirse gevşetilir):** `priz, camKenari, sessiz, gunesAlmayan`. `sure` sadece bilgi (eleme/puan yok).
- Export: `TERCIHLER`, `GEVSETME_SIRASI = ['camKenari','gunesAlmayan','sessiz','priz']`, `ALANLAR`, `BOS_FILTRE`, `validate(x)` (beyaz liste; şemada olmayan alanı atar, tip düzeltir, aralık kırpar; asla throw etmez), `parseQuery(q)` (string | URLSearchParams | req.query nesnesi), `toQuery(f)` (kanonik, `?`'siz; null alanlar ve kisi=1 yazılmaz; `priz=1`/`priz=0`), `sorguVarMi(q)`, `bosMu(f)`, `tercihAdi(alan, deger)`, `etiketler(f)` → `[{alan, metin:"🔌 Prizli"}]`, `alanKaldir(f, alan)`.
- `server.js` bu dosyayı **`GET /filters.js`** olarak sunar (frontend `import … from './filters.js'`).

### ranking.js (yeni, saf, deterministik)
- `export function rankTables({ tables, filtre, now }) → { oneriler: [{ tableIds, puan, eslesen, eslesmeyen }], gevsetildi: string[] }`
  - Sadece `durum === "bos"` masalar; `kat` doluysa o kat; `kisi > 1` → aynı kattaki birbirine en yakın N boş masa kümesi (ikili mesafe toplamı küçük; "yan yana" = kümedeki en uzak ikili ≤ 35 birim).
  - Tercih eşleşmesi masa bazında: `priz`/`camKenari`/`sessiz(=sessizBolge)` → masanın değeri istenen bool'a eşit mi; `gunesAlmayan:true` → masa **şu an** güneş almıyor (güneş = CONTRACT "Güneş kuralı", `now` saati + cephe), `false` → güneş alıyor. Kümede bir tercih "eşleşti" sayılması için tüm üyeler eşleşmeli.
  - **Gevşetme:** önce tüm aktif tercihler zorunlu tutulur; tümünü sağlayan aday yoksa `GEVSETME_SIRASI`'na göre sıradaki aktif tercih bırakılır ve `gevsetildi`'ye eklenir; aday bulunana kadar tekrar. Zorunlular (boş/kisi/kat) asla gevşetilmez → yine yoksa `oneriler: []`.
  - Puan 0–100: aktif tercihlerin eşleşen oranı (tümü eşleşirse 100; aktif tercih yoksa 100); küme için üye ortalaması − mesafe cezası. Eşitlikte konfor özellik sayısı, sonra masa kodu. En fazla 3, örtüşmeyen.
  - `eslesen` / `eslesmeyen`: tercih alan adları (ör. `["priz","sessiz"]`, `["camKenari"]`).

### HTTP
- **`GET /api/tables?<query>`** → `{ tables, doluluk, simdi, filtre, query, oneriler, gevsetildi }`. Sorguda şema alanı yoksa (`sorguVarMi` false) `filtre: BOS_FILTRE, query: "", oneriler: [], gevsetildi: []` (eski kullanım bozulmaz). Şema dışı parametreler yok sayılır.
- **`POST /api/ai/recommend { metin, oncekiFiltre? }`** (x-user-id gerekli) → `{ filtre, query, oneriler, neden, gevsetildi }`. `filtre = validate(LLM çıktısı)`; `query = toQuery(filtre)`; `oneriler/gevsetildi = rankTables(...)` (GET /api/tables?query ile birebir aynı sonuç); `neden`: tek kısa Türkçe metin (≤ 220 karakter).
- `POST /api/scan/entrance` rezervasyonsuz gelene `oneriler` = `rankTables({ filtre: BOS_FILTRE })` (LLM yok).

### ai.js
- `export async function recommendTables({ metin, oncekiFiltre, tables, now }) → { filtre, query, oneriler, neden, gevsetildi }` (asla throw etmez).
  1. **Filtre:** Gemini `generationConfig: { responseMimeType: "application/json", responseSchema: <filters şeması> }`; girdi = kullanıcı metni + `oncekiFiltre` (sohbetle daraltma: "2. katta olsun" → önceki filtre korunur, `kat=2`; açıkça "baştan/sıfırla/yeni arama" derse boş filtreden başla). Çıktı **her zaman** `validate()`'ten geçer. LLM masa id'si ÜRETMEZ (şemada yok).
  2. **Yedek (anahtar yok/hata/zaman aşımı/bozuk JSON):** `oncekiFiltre` üzerine anahtar kelime eşleme; sadece metinde geçen alanlar değişir. Dolaylı ifadeler dahil: "şarj", "telefonum bitiyor", "laptop" → `priz`; "gözüm kamaşmasın", "güneş vurmasın", "gölge" → `gunesAlmayan`; "pencere", "manzara" → `camKenari`; "sessiz", "sakin", "kafa dinlemek" → `sessiz`; "2 kişiyiz", "arkadaşımla" → `kisi`; "üst kat/2. kat" → `kat`; "2 saat", "90 dakika" → `sure`.
  3. `rankTables` ile sırala (masa seçimi her zaman algoritma).
  4. **neden:** Gemini'ye SADECE seçilen masaların özellikleri (`eslesen`, `eslesmeyen`, kat, cephe, güneş) + `gevsetildi` verilir; gevşetme varsa dürüstçe söyler ("Cam kenarında boş yer kalmadı; …"). Öneride olmayan masa kodu geçerse veya hata olursa şablon `neden`. Öneri yoksa neden zorunlu kısıtı açıklar ("2. katta yan yana 3 boş masa yok").
  5. Her Gemini çağrısı `AbortSignal.timeout(5000)`; ilk çağrı başarısızsa ikincisi denenmez.
- `analyzeComplaint(metin)` değişmedi.

## server.js ↔ ai.js

- `server.js` ai.js'i **sadece** `recommendTables` ve `analyzeComplaint` üzerinden kullanır.
- ai.js henüz yoksa / yüklenemezse server.js geçici stub'a düşer:
  ```js
  let ai;
  try { ai = await import('./ai.js'); }
  catch { ai = { recommendTables: async () => ({ filtre: {}, oneriler: [] }),
                 analyzeComplaint: async (m) => ({ kategori: 'diger', ciddiyet: 1, ozet: String(m).slice(0, 80) }) }; }
  ```
- Kullanım yerleri: `POST /api/ai/recommend` (`recommendTables`), `POST /api/complaints` (`analyzeComplaint`). `GET /api/tables?…` ve `POST /api/scan/entrance` LLM'siz, doğrudan `ranking.rankTables` kullanır.

## HTTP sözleşmesine eklemeler (CLAUDE.md tablosuna da işlendi)

- `GET /api/health` → `time` = **simülasyon saati** `now()` (ISO).
- `GET /api/me` ve `GET /api/tables` cevabına `simdi: ISO` eklenir (frontend geri sayımları sunucu saatine göre hesaplar: `fark = Date.parse(simdi) - Date.now()`).
  - `GET /api/me` → `User & { simdi }`. `GET /api/tables` → `{ tables, doluluk, simdi }`.
- `User` ek alan: `seviye: "normal"|"kisitli"|"rezervasyonsuz"|"yasakli"` (skor bandı).
- `Session` ek alanlar: `grupMasalari: string[]` (grup rezervasyonunda diğer masalar, yoksa `[]`), `halaBuradaSoruldu: ISO|null`, `uzatildi: boolean`.
- `Session.sonGecerlilik` = mevcut durumun son anı: `rezerve` → kapı QR son anı; `iceride` → masa QR son anı; `oturuyor` → `oturumBitis`; `molada` → `molaBitis + 10 dk` (sonra masa boşalır); `cikti` → çıkış + 20 dk.
- `Table` ek alanlar: `kullaniciAd: string|null` (görevli paneli için), `esyaliBos: boolean` — masada kimse yok ama eşya duruyor: `durum === "supheli"`, veya mola süresi aşılmış (`now > molaBitis`), veya oturum `cikti` durumunda. Session `cikti` iken masa `durum: "molada"` görünür.
- **`GET /api/stats`** (başlıksız) → `{ kurtarilanMasaSaat: number (1 ondalık), yananRezervasyon: number, otomatikBosaltma: number, aktifUyari: number }`. Sayaçlar sunucu başlangıcından / reset'ten beri ("bugün"):
  - `yananRezervasyon`: yanan rezervasyon sayısı.
  - `otomatikBosaltma`: sistemin kendiliğinden boşalttığı masa sayısı (masa QR'ı okutulmadı, mola aşımı +10 dk, molasız çıkıştan 20 dk dönmeme, görevli "masa_bosalt").
  - `kurtarilanMasaSaat`: her yanma/otomatik boşaltmada masanın **geri kazanılan süresi** eklenir = `max(0, oturumBitis − boşaltma anı)`; `oturumBitis` yoksa (rezerve/iceride) kullanıcının seviyesine göre maks oturum süresi (3 veya 2 saat). Grup rezervasyonunda her masa ayrı sayılır. Saat cinsinden toplam.
  - `aktifUyari`: çözülmemiş (`cozuldu === false`) görevli bildirimi sayısı.
- `Notification` ek alanlar: `tableId: string|null`, `cozuldu: boolean`.
- `Notification.tur` değerleri: `"bilgi"`, `"mola_hatirlatma"`, `"mola_asim"`, `"hala_burada"`, `"gurultu_uyari"`, `"yandi"`, `"otomatik_cikis"`, `"supheli"`, `"kontrol"`, `"masa_bosaldi"`.
- Kimlik: `x-user-id` yoksa/bilinmiyorsa kullanıcı gerektiren endpoint'ler 401. `GET /api/users`, `GET /api/tables`, `GET /api/notifications?rol=gorevli`, `/api/staff/*`, `/api/admin/*` başlıksız çalışır.
- `POST /api/scan/entrance` rezervasyonsuz kullanıcı için `tableId: null`, `durum: "iceride"` olan yeni Session açar; ardından `POST /api/scan/table` boş bir masaya oturtur. Konum `{lat:null,lng:null}` gelebilir; `SIMULATE_LOCATION !== "1"` ise 403 "Konum doğrulanamadı".
- `GET /api/notifications` en yeni önce sıralı.
