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

---

## A Blok (13:55) — BAĞLAYICI. Bu bölüm eski kurallarla çelişirse bu bölüm geçerlidir.

Sahiplik (13:55–14:15): **Ajan A** `backend/rules.js, data.js, server.js` · **Ajan B** `frontend/app.js, index.html, ogrenci.css, kroki.js, scan.js, style.css` · **Ajan C** `frontend/staff.html, staff.js, staff.css`. `ai.js, ranking.js, filters.js, ai.test.js` DOKUNULMAZ (AI aynen kalır; `node --test backend/ai.test.js` geçmeye devam etmeli).

### Veri
- 40 masa `A-1…A-40`, hepsi `kat: 1`. Yerleşim 8 sütun × 5 satır: sütun c (0–7), satır r (0–4), `id = A-(r*8+c+1)`, `x = 8 + c*12`, `y = 10 + r*19` (yüzde). Sütun 0 → `pencereYonu:'bati', camKenari:true`; sütun 7 → `'dogu'`, camKenari; satır 0 (sütun 1–6) → `'kuzey'`, camKenari; diğerleri `pencereYonu:null`. `bolge:'sessiz'` = satır 0–1 ve sütun 0–3, diğerleri `'normal'`. `priz`: çift sütunlar + cam kenarı masalarının yarısı (çeşitli olsun). Geriye uyum (AI): `cephe = pencereYonu || 'ic'`, `sessizBolge = bolge==='sessiz'`.
- Kapı: güney duvarın ortası (kroki "🚪 Giriş"). Başlangıçta ~%45 dolu (karışık dolu/rezerve/molada); u1 (Ayşe, 100) ve u8 (Misafir Jüri, 100) boşta. Skorlar çeşitli (u4 ~65, u6 ~45 gibi) ki kademeler görünsün. Seed'de başka kullanıcıların bulunduğu masalar u2–u7'ye ait olsun; ayrıca masa sahibi olmayan "dolu" masalar için hayali kullanıcılar gerekmez (durum alanı yeterli).
- `Table.durum`: `bos | rezerve | dolu | molada` (rezerve = rezervasyon var ya da kapıdan girdi ama masaya oturmadı). `Table.kullaniciAd` (görevli detayı için).

### Konum (sunucu durumu, sıfırlamada `salonda`)
`GET /api/admin/location` → `{ mod }`; `POST {mod:"salonda"|"evde"|"kapali"}`. salonda: kapı kabul · evde: kapı GİRİŞİ 403 `"Kütüphanede değilsin: konumun salondan uzak (≤ 75 m olmalı)."` · kapali: kontrol yok.

### Kapı QR'ı — `POST /api/scan/door {lat,lng}` (konum kontrolü sadece GİRİŞ'te)
- Aktif oturum yok → rezervasyonsuz giriş: yeni Session `{durum:'iceride', tableId:null, sonGecerlilik: now+10dk}` → `{islem:'giris', session, oneriler}` (oneriler = `rankTables({tables, filtre: BOS_FILTRE, now}).oneriler`).
- `rezerve` → `iceride`, `kapiZamani=now`, `sonGecerlilik = now+10dk` → `{islem:'giris', session}`.
- `molada` → `{islem:'donus', session}` (durum değişmez; masa QR'ı molayı bitirir).
- `oturuyor` → `{islem:'cikis_menu', session}`; frontend 3 butonu gösterir → `POST /api/scan/exit {tur:'yemek'|'ihtiyac'|'cikis'}`.
- `iceride` → `{islem:'giris', session}` (tekrar okutma zararsız).
- Eski `/api/scan/entrance` = `/api/scan/door`'un giriş kısmı (geriye uyum), `/api/scan/return` = `/api/scan/table`.

### Masa QR'ı — `POST /api/scan/table {tableId}`
`iceride` + (rezervasyon masası ya da rezervasyonsuzsa boş masa) + `now ≤ sonGecerlilik` → `oturuyor` (rezervasyonsuz oturumda `sureSaat=2`). `molada` + kendi masası → `oturuyor` (mola biter). Kapıdan 10 dk içinde okutulmazsa oturum `bitti`, masa boşalır (puan yok, öğrenciye `masa_qr_suresi`).

### Rezervasyon — `POST /api/reservations {tableIds, tur:'anlik'|'onceden', baslangic?, sureSaat:1–4}`
- anlik: `baslangic = now`. onceden: skor ≥ 80 şart (yoksa 403 "Önceden rezervasyon sadece 80–100 puan için."), simülasyon gününde 1 kez (409), `baslangic` > now ve aynı gün.
- `cezaBitis > now` → 403 `"Rezervasyon yasağın var: HH:MM'e kadar."`. Aktif oturum varsa 409. `sureSaat` yoksa 2.
- `oturumBitis = baslangic + sureSaat`. Yanma: `baslangic + 20 dk` geçti ve `kapiZamani` yok → `yandi`, −5 "Rezervasyona gelmedi", yasak; öğrenciye `rezervasyon_yandi`, görevliye `yanma_bilgi` ("A-12 rezervasyonu yandı (Ayşe), masa boşaltıldı.").
- Önceden rezervasyonun masası hemen `rezerve` görünür (basit).
- Oturum süresi dolunca (`oturumBitis`) oturum `bitti` + `oturum_bitti` bildirimi; sorunsuzsa +2.

### Mola — `POST /api/scan/exit {tur}` (sadece `oturuyor` iken)
- `yemek`: 60 dk, oturumda 1 kez (`yemekMolasiKullanildi`). `ihtiyac`: 15 dk; `sonrakiIhtiyacMolasi` (= mola başlangıcı + 60 dk) gelmeden 409 `"Sonraki ihtiyaç molası hakkı: HH:MM"`. `cikis`: oturum `bitti`, sorunsuzsa +2 "Sorunsuz oturum".
- `POST /api/session/extend {tur:'mola'}`: sadece molada, her molada 1 kez, +15 dk, −1 "Mola uzatma" (yasak YOK). Cevap `{session, user}`.
- Bitime 5 dk kala öğrenciye `mola_hatirlatma` (1 kez). `molaBitis + 5 dk` geçti → oturum `bitti`, masa `bos`, −5 "Mola aşımı", yasak; öğrenciye `mola_asim`; görevliye `esya_olabilir` ("A-12: mola aşıldı, masa boşaltıldı — masada eşya olabilir.", tableId).

### Güven skoru — `rules.js` tek yer
`PUAN = { gelmeme:-5, molaAsimi:-5, molaUzatma:-1, sikayetDogrulandi:-10, sorunsuzOturum:+2 }`, 0–100 kırp. `puanDegistir(user, degisim, sebep)` → `user.puanGecmisi.unshift({zaman, degisim, sebep, skor})`; degisim<0 ve uzatma değilse `cezaBitis = now + kademe(yeniSkor).yasakDk`. Sorunlu olay olan oturum (`session.sorunVar`) +2 almaz. Seed kullanıcılara 1–3 satırlık örnek puan geçmişi konabilir.
`KADEMELER = [{ad:'Güvenilir',min:80,max:100,yasakDk:30},{ad:'İyi',min:60,max:79,yasakDk:50},{ad:'Orta',min:40,max:59,yasakDk:90},{ad:'Düşük',min:20,max:39,yasakDk:240},{ad:'Kritik',min:0,max:19,yasakDk:720}]`. `User.kademe` = skorun kademesi; `User.sonrakiKademeIcin` = bir üst kademenin `min − skor` (en üstteyse null); `User.seviye = kademe.ad`.

### Şikâyet — `POST /api/complaints {tableId, kategori, metin?}`
- Şikâyet eden `oturuyor` olmalı (409 `"Şikâyet için masanda oturuyor olmalısın."`); hedef masa `dolu|molada` ve başkasının; kendi masası 400.
- Ağırlık = şikâyetçinin skoru/100. Hedef masanın son 15 dk'lık `bekliyor` grubuna eklenir (yoksa yeni grup); aynı kişi grupta 1 kez (409 `"Bu masayı zaten şikâyet ettin."`).
- Grup toplamı ≥ 2 (ilk kez) → masadaki öğrenciye `sikayet_uyari` ("Masandan Gürültü şikâyeti geldi. Lütfen çevreni rahatsız etme."). ≥ 4 (ilk kez) → görevliye `kontrole_git` (tableId, mesaj: "A-12 kontrole git: Gürültü, Telefon (4 kişi) — <AI özet>").
- `metin` varsa `ai.analyzeComplaint` → `ozet` (yoksa kategori adı). Cevap `{ ok, analiz:{kategori, ciddiyet, ozet}, grup:{toplamAgirlik, sayi} }`.
- `GET /api/staff/complaints` → tüm gruplar (yeni önce): `{id, tableId, kategoriler, toplamAgirlik, sayi, ozet, zaman, durum, kullaniciAd}`. `POST /api/staff/complaints/:id/resolve {karar}`: `dogrula` → masadakine −10 "Doğrulanmış şikâyet" + yasak + `sikayet_dogrulandi`; `sorun_yok` → masadakine `sikayet_kapandi` ("Hakkındaki şikâyet incelendi, sorun bulunmadı."). İlgili `kontrole_git` bildirimi `cozuldu=true`. Masadaki kişi artık yoksa da çalışsın (puan son oturan kullanıcıya).
- Kategori adları: gurultu "Gürültü", telefon "Telefon", yemek "Yemek", masa_isgali "Masa işgali", diger "Diğer".

### Bildirim türleri (`Notification.tur`)
Öğrenci: `rezervasyon_yandi, masa_qr_suresi, mola_hatirlatma, mola_asim, sikayet_uyari, sikayet_dogrulandi, sikayet_kapandi, oturum_bitti`. Görevli (`rol:'gorevli'`): `yanma_bilgi` (bilgi, aksiyon yok), `esya_olabilir` (orta; aksiyon `POST /api/staff/notifications/:id/resolve {aksiyon:'kontrol_edildi'}`), `kontrole_git` (yüksek; çözüm şikâyet kuyruğundan). Hepsinde `tableId` (varsa), `mesaj` Türkçe tam cümle.

### Kroki API (kroki.js — Ajan B yazar, Ajan C kullanır)
- `krokiCiz(el, { tables, mod:'ogrenci'|'gorevli', seciliIds, oneriIds, benimIds, tiklanabilir, onMasa })` — tek salon, `kat` parametresi YOK (verilirse yok sayılır). Masa sınıfı her iki modda `bos|rezerve|dolu|molada` (aynı renkler); `benimIds` → ek sınıf `benim` (kalın lacivert çerçeve), `oneriIds` → `oneri` parlama.
- `lejantCiz(ul, { mod, oneriVar })` — her zaman 4 renk: Boş · Rezerve · Dolu · Molada (+ öğrenci modunda "Senin masan (çerçeveli)", oneriVar ise "Yapay zekâ önerisi").
- `masaEtiketi(t)` → 'Boş'|'Rezerve'|'Dolu'|'Molada'; `ozellikListesi/ozellikMetni` korunur (`pencereYonu`, `bolge`). `gorunumAl/gorunumYaz/klasikSatiri/segmentBagla` export'ları kalır (staff kırılmasın).
- Renkler `style.css`'te: `--bos #16A34A`, `--rezerve #2563EB`, `--dolu #DC2626`, `--molada #EAB308` (sarı üstünde koyu yazı).

### Görevli Demo menüsü (Ajan C)
⏩ Zamanı ileri sar: 5 / 20 / 60 dk (`/api/admin/time-skip`) · 📍 Konum: Salonda / Evde / Kapalı (`/api/admin/location`, seçili olan işaretli) · 👤 Öğrenci olarak aç: kullanıcı listesi → `localStorage['yervar.userId']=id` + `window.open('/#oturum', 'ogrenci')` · ↺ Sıfırla. Şikâyet kuyruğu: grup kartları (masa, kategoriler, toplam ağırlık "2,4 / 4", kişi sayısı, AI özet, zaman) + **Doğrula (−10)** / **Sorun yok**. Panel 3 sn'de bir yoklar.
