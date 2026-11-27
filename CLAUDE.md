# CLAUDE.md

Bu dosya, bu repoda çalışan Claude Code ajanlarına yol gösterir. İki kişilik ekibiz ve iki ayrı bilgisayarda iki ayrı Claude ile aynı repo üzerinde çalışıyoruz. Bu dosya ortak sözleşmemizdir; değiştirince commit + push yapın.

## Proje

> Hackathon başlayınca doldurulacak.

- **Problem (1 cümle):** _..._
- **Çözümümüz (1 cümle):** _..._
- **Demo akışı:** kullanıcı _..._ yapar → sistem _..._ yapar → sonuç _..._ gösterilir.

## MVP (sadece bunlar, önce bunlar)

1. _..._
2. _..._
3. _..._

**Sonraya kalanlar:** MVP %100 çalışmadan bu listeden bir şey eklenmez.
- _..._

## Ekip ve sorumluluklar

- **Kerem:** `backend/` (API, veri, iş kuralları)
- **Ekip arkadaşı:** `frontend/` (arayüz, demo akışı) ve sunum
- Kendi klasörünüzün dışındaki dosyaları değiştirmeden önce ekip arkadaşına haber verin.

## Teknoloji ve komutlar

- Node.js 22+. Backend: Express 5 (tek bağımlılık). Frontend: vanilla HTML/CSS/JS, build adımı yok.
- Backend, `frontend/` klasörünü de statik olarak sunar: tek sunucu, tek port, CORS derdi yok.

```powershell
cd backend; npm install
npm start        # http://localhost:3000  (sağlık kontrolü: /api/health)
```

## API sözleşmesi

Tüm istek ve cevaplar JSON. Tüm endpoint'ler `/api` ile başlar.
Hata formatı: `{ "error": { "message": "..." } }` ve uygun durum kodu (400, 401, 404, 500).

| Metot | Yol           | İstek (body) | Cevap                                   |
|-------|---------------|--------------|-----------------------------------------|
| GET   | /api/health   | —            | 200 `{ "ok": true, "time": "<ISO>" }`   |
| _..._ | _..._         | _..._        | _..._                                   |

Sözleşmede olmayan bir alan adı ya da endpoint uydurmayın. Değişiklik gerekiyorsa önce bu tabloyu güncelleyin.

## Kurallar

- Arayüz metinleri Türkçe.
- Küçük adımlarla ilerleyin; her çalışan adımdan sonra commit + push. Çalışmaya başlamadan ve push'tan önce `git pull`.
- Yeni npm paketi eklemeden önce gerçekten gerekli mi düşünün.
- Kod değiştirdikten sonra sunucuyu çalıştırıp endpoint'i çağırarak doğrulayın.
