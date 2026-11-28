# YerVar

**Kütüphanede yer yok değil; yer var ama boş duruyor. YerVar, çantaların tuttuğu masaları öğrencilere geri veriyor.**

PAÜ Hackathon 2026 · PAÜ kütüphanesi için masa rezervasyonu ve doluluk takibi.

## Problem

Sınav haftasında kütüphanede yer bulunmuyor. Masalar üzerlerine çanta ya da kitap bırakılarak saatlerce tutuluyor, oysa çoğunda kimse oturmuyor. Yer arayan öğrenciler kat kat dolaşıyor ve gerçekten çalışanların da dikkatini dağıtıyor.

## Çözüm

Öğrenci telefonundan kütüphanenin canlı kat planını açar, boş masayı görür ve bilet alır gibi rezerve eder. Kapı QR'ı (konum doğrulamalı) ve masa QR'ı ile giriş yapar. Mola süreleri takip edilir; süresi aşılan ya da kimsenin gelmediği masalar kendiliğinden boşalır. Güven skoru kuralları adil tutar. Yapay zekâ serbest metinle masa önerir ve şikâyetleri sınıflandırır. Görevli tek ekrandan şüpheli masaları ve şikâyetleri görür; sistemin işgalden kurtardığı süreyi de "masa-saat" olarak canlı izler.

## Özellikler

- **Canlı kat planı:** 2 kat, 30 masa (A-1…A-15, B-1…B-15). Masa renkleri: boş (yeşil), rezerve (mavi), dolu (kırmızı), molada (turuncu), şüpheli (mor, yanıp söner). Ayrıca doluluk oranı ve priz, cam kenarı, güneş, sessiz bölge işaretleri.
- **Klasik / YerVar görünüm anahtarı:** Klasik görünüm sistemsiz bir kütüphanenin gördüğünü gösterir (boş olmayan her masa kırmızı). YerVar görünümü eşyalı-boş masaları **sarı 🎒** ile ayırır.
- **Rezervasyon:** bilet kartı ve geri sayımlar. Gelinmeyen rezervasyon yanar, ceza süresi başlar.
- **QR akışı:** kapı (konum ≤ 100 m), masa, çıkış (yemek molası / ihtiyaç molası / çıkış), moladan dönüş.
- **Mola ve oturum takibi:** hatırlatma, mola aşımı uyarısı, uzatma, otomatik boşaltma ve "Hâlâ burada mısın?" kontrolü.
- **Güven skoru:** 100'den başlar. Olaylarla değişir ve rezervasyon haklarını belirler.
- **AI masa önerisi:** "sabah, güneş almayan, prizli" gibi bir cümleden en uygun boş masaları bulur ve her biri için bir "neden" açıklaması yazar. 2–4 kişilik gruplara yan yana masalar önerir.
- **AI şikâyet analizi:** kategori (ses/telefon/hareket/diğer), ciddiyet (1–3) ve özet. Şikâyetler anonimdir ve sadece yakın masalardan yapılabilir.
- **Görevli paneli:** "Bugün işgalden kurtarılan: X masa-saat" sayacı, canlı kroki, bildirim akışı ve aksiyonlar (Kontrol edildi / Masayı boşalt / Asılsız). Demo için zamanı hızlandırma ve sıfırlama butonları da burada.

## Sayfalar

| Adres | Ekran |
|---|---|
| `/` | Öğrenci uygulaması (mobil): giriş, Harita, Oturumum, Şikâyet, Bildirimler |
| `/staff.html` | Görevli paneli (masaüstü/projektör) |
| `/scan.html?type=entrance` | Kapı QR'ının hedefi |
| `/scan.html?type=table&id=A-1` | Masa QR'ının hedefi (masa kodu değişir) |
| `/scan.html?type=exit` | Çıkış QR'ının hedefi |
| `/qr.html` | Tüm QR'ları yazdırma sayfası. Üstteki "Sunucu adresi" alanına LAN adresi girilir. |

## Kurulum ve çalıştırma

Node.js 22 veya üstü gerekir. Tek bağımlılık Express 5.

```powershell
cd backend; npm install
npm start        # http://localhost:3000  (sağlık kontrolü: /api/health)
```

Backend `frontend/` klasörünü de sunar: tek sunucu, tek port, build adımı yok.

### Ortam değişkenleri (`backend/.env`)

`backend/.env` dosyasını oluşturun. Bu dosya `.gitignore`'da, **asla commit'lenmez**.

```ini
GEMINI_API_KEY=buraya-kendi-anahtariniz
# GEMINI_MODEL=gemini-2.5-flash
# SIMULATE_LOCATION=1
# PORT=3000
```

| Değişken | Anlamı |
|---|---|
| `GEMINI_API_KEY` | Google Gemini anahtarı. **Yoksa AI kural tabanlı yedekle çalışır**, uygulama yine tam çalışır. |
| `GEMINI_MODEL` | Varsayılan `gemini-2.5-flash` |
| `SIMULATE_LOCATION` | `1` ise kapı QR'ındaki konum kontrolü atlanır (demo için) |
| `PORT` | Varsayılan `3000` |

### Konum simülasyonu (`SIMULATE_LOCATION`)

Tarayıcılar konumu yalnızca güvenli sayfalara (`https://` ya da `localhost`) verir. Telefonlar laptopa `http://<LAN-IP>:3000` ile bağlandığında konum alınamaz; bu yüzden demoda konum kontrolünü kapatın:

```powershell
cd backend; $env:SIMULATE_LOCATION="1"; npm start
```

Bash'te `SIMULATE_LOCATION=1 npm start`, ya da `.env` dosyasına `SIMULATE_LOCATION=1` satırı.

**Alternatif, gerçek konumla:** laptopu bir HTTPS tüneliyle dışarı açın (ör. `cloudflared tunnel --url http://localhost:3000` veya `ngrok http 3000`). Telefonlar tünel adresini kullanır, `qr.html`'deki "Sunucu adresi" alanına da tünel adresi yazılır. Bu durumda telefon, backend'de tanımlı kütüphane konumuna gerçekten 100 m'den yakın olmalıdır.

## Telefonlardan erişim (aynı Wi-Fi)

1. Laptopun LAN IP'sini bulun: `ipconfig` → Wi-Fi bağdaştırıcısının **IPv4 Adresi** (ör. `192.168.1.34`).
2. Windows Güvenlik Duvarı'nda 3000 portuna izin verin (yönetici PowerShell):
   ```powershell
   New-NetFirewallRule -DisplayName "YerVar 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
   ```
   İlk açılışta Windows sorarsa Node.js için **Özel ağlar** kutusunu işaretleyin.
3. Telefonlar laptopla aynı Wi-Fi'da olmalı. Telefondan `http://<LAN-IP>:3000` açın. Ağ cihazların birbirini görmesine izin vermiyorsa mobil hotspot kullanın.
4. `http://localhost:3000/qr.html` sayfasında "Sunucu adresi" alanına `http://<LAN-IP>:3000` yazıp QR'ları yazdırın.

Demonun ayrıntılı akışı ve sunum metni: [`demo/SENARYO.md`](demo/SENARYO.md).

## Yapay zekâ nasıl çalışıyor?

**Masa önerisi:**
1. Gemini, kullanıcının serbest metnini bir filtreye çevirir: `{ priz, camKenari, sessiz, gunes, kat }`.
2. Puanlama algoritması boş masaları bu filtreye göre puanlar. Güneş durumu saat ve cepheden hesaplanır: sabah doğu, öğleden sonra batı, öğle saatlerinde güney cephe güneş alır. Grup isteklerinde aynı kattaki birbirine en yakın N boş masa bulunur.
3. Gemini, seçilen masalar için kısa bir "neden bu masa" cümlesi yazar.

**Masayı her zaman algoritma seçer**; LLM yalnızca filtre ve açıklama üretir. LLM'in uydurduğu masa kodları kabul edilmez.

**Şikâyet analizi:** serbest metin → `{ kategori: ses|telefon|hareket|diger, ciddiyet: 1–3, ozet }`. Görevliye giden bildirim bu özeti içerir.

**Yedek:** anahtar yoksa ya da HTTP hatası, 5 sn zaman aşımı veya geçersiz JSON olursa kural tabanlı yedek (anahtar kelime eşleme) devreye girer. AI fonksiyonları hiçbir zaman hata fırlatmaz; uygulama LLM yüzünden çökmez.

## Kurallar

| Kural | Değer |
|---|---|
| Rezervasyon en erken | başlangıçtan 20 dk önce (güven skoruna göre değişir) |
| Rezervasyon sonrası kapı QR'ı okutma süresi | 20 dk, okutmazsa rezervasyon **yanar** |
| Yanma cezası | 30 dk yeni rezervasyon yasağı (skora göre uzar) |
| Kapıdan sonra masa QR'ı | 10 dk içinde, yoksa masa boşalır |
| Maks. oturum | 3 saat; bekleyen yoksa uzatılabilir |
| Yemek molası | 60 dk, 4 saatte 1 kez |
| İhtiyaç molası | 15 dk, saatte 1 kez |
| Mola bitimine 5 dk kala | hatırlatma bildirimi |
| Mola aşımı | bildirim → uzatabilir (−3 puan) → +10 dk sonra masa boşalır, görevliye bildirim |
| Molasız çıkış | çıkış QR'ı okutup mola seçmediyse 20 dk içinde dönmezse otomatik çıkış, masa boşalır |
| "Hâlâ burada mısın?" | belirli aralıklarla; 15 dk cevap yoksa masa "şüpheli" + görevliye bildirim |
| Konum doğrulama | kapı QR'ı okutulurken konum kütüphaneye ≤ 100 m (demoda `SIMULATE_LOCATION` ile atlanabilir) |
| Şikâyet | sadece check-in yapmış ve ≤ 2 masa mesafedeki kişiler; 15 dk içinde 2 farklı kişi → kullanıcıya uyarı, 3+ farklı kişi → görevliye "masaya kontrole git"; şikâyet eden anonim |
| Rezervasyonsuz gelen | kapı QR'ından sonra AI önerisiyle boş masalar gösterilir, masa QR'ı okutarak doğrudan oturur |

### Güven skoru (100'den başlar, en fazla 100)

| Olay | Puan |
|---|---|
| Rezervasyona gelmeme (yanma) | −15 |
| Mola aşımı | −5 (her 10 dk) |
| Mola/oturum uzatma (aşım sonrası) | −3 |
| Gürültü uyarısı alma | −10 |
| Görevli müdahalesi | −20 |
| Asılsız şikâyet (şikâyet edene) | −5 |
| Sorunsuz biten oturum | +2 |

| Skor | Etki |
|---|---|
| 80–100 | normal: 20 dk önceden rezervasyon, maks 3 saat, ceza 30 dk |
| 50–79 | 10 dk önceden, maks 2 saat, ceza 60 dk |
| 20–49 | rezervasyon yok, sadece rezervasyonsuz oturma |
| 0–19 | 24 saat yasak |

## Mimari

```
backend/   Express 5 (ESM, Node 22+)
  server.js   rotalar, .env yükleme, 5 sn'lik kontrol döngüsü, frontend/'i statik sunar
  data.js     örnek veri + bellek içi durum + sıfırlama
  rules.js    tüm kural sabitleri ve kural motoru
  clock.js    now() ve zaman kaydırma
  ai.js       Gemini + kural tabanlı yedek (recommendTables, analyzeComplaint)
frontend/  vanilla HTML/CSS/JS, build yok
  index.html  öğrenci uygulaması · staff.html görevli paneli · scan.html QR hedefi · qr.html QR yazdırma
```

- **Veri bellekte tutulur**, veritabanı yok. Sunucu yeniden başlarsa ya da görevli panelinden "Sıfırla"ya basılırsa örnek veriye döner. Gerçek öğrenci verisi yoktur; tüm kullanıcılar uydurmadır.
- **Zaman:** tüm kurallar `now() = Date.now() + zamanKaydirma` kullanır. Görevli panelindeki "zamanı hızlandır" butonları (`POST /api/admin/time-skip`) bu kaydırmayı artırır. Kontroller her istekte ve 5 sn'de bir çalışır.
- **Kimlik:** giriş, örnek bir kullanıcıyı seçmekten ibarettir. Kullanıcı kimliği `x-user-id` başlığıyla gönderilir.
- **API:** tüm endpoint'ler `/api` altında, JSON. Tam sözleşme [`CLAUDE.md`](CLAUDE.md), modül arayüzü [`backend/CONTRACT.md`](backend/CONTRACT.md), arayüz tasarımı [`frontend/DESIGN.md`](frontend/DESIGN.md).

## Ekip

- **Kaan:** tüm kod (backend + frontend)
- **Kerem:** sunum, demo senaryosu, test, QR'lar

PAÜ Hackathon 2026
