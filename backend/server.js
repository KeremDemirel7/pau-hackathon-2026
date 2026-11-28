// .env (backend/.env) — yoksa sessizce geç. Import'lardan önce değerlendirilmesi şart değil: ai.js env'i çağrı anında okur.
try { process.loadEnvFile(new URL('./.env', import.meta.url)); } catch { /* .env yok */ }

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { now, skip, resetClock } from './clock.js';
import { db, resetData } from './data.js';
import * as rules from './rules.js';
import { BOS_FILTRE, parseQuery, toQuery, sorguVarMi, validate } from './filters.js';
import { rankTables } from './ranking.js';

let ai;
try { ai = await import('./ai.js'); } catch (e) {
  console.warn('ai.js yüklenemedi, geçici stub kullanılıyor:', e.message);
  ai = {
    recommendTables: async ({ oncekiFiltre, tables, now: t }) => {
      const filtre = validate(oncekiFiltre);
      return { filtre, query: toQuery(filtre), ...rankTables({ tables, filtre, now: t }), neden: '' };
    },
    analyzeComplaint: async (m) => ({ kategori: 'diger', ciddiyet: 1, ozet: String(m).slice(0, 80) }),
  };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const { HttpError } = rules;

app.use(express.json());

// Kural motoru her API isteğinde çalışır.
app.use('/api', (req, res, next) => {
  rules.tick();
  next();
});

// x-user-id → görünür kullanıcı (gizli arka plan kullanıcılarıyla giriş yapılamaz)
function kimlik(req) {
  const id = req.get('x-user-id');
  const u = id ? rules.kullanici(id) : null;
  if (!u || u.gizli) throw new HttpError(401, 'Giriş yapılmamış: geçerli bir x-user-id başlığı gerekli.');
  return u;
}
const govde = (req) => (req.body && typeof req.body === 'object' ? req.body : {});

async function oneriAl(metin, oncekiFiltre) {
  const tables = rules.masalariHesapla();
  try {
    return await ai.recommendTables({ metin, oncekiFiltre, tables, now: now() });
  } catch (e) {
    console.error('recommendTables hatası:', e);
    const filtre = validate(oncekiFiltre);
    return { filtre, query: toQuery(filtre), ...rankTables({ tables, filtre, now: now() }), neden: '' };
  }
}

// --- API ---
app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date(now()).toISOString() });
});

app.get('/api/users', (req, res) => {
  res.json(db.users.filter((u) => !u.gizli).map(rules.userDTO));
});

app.get('/api/me', (req, res) => {
  const u = kimlik(req);
  res.json({ ...rules.userDTO(u), simdi: new Date(now()).toISOString() });
});

app.get('/api/tables', (req, res) => {
  const tables = rules.masalariHesapla();
  const t = now();
  const temel = { tables, doluluk: rules.doluluk(tables), simdi: new Date(t).toISOString() };
  if (!sorguVarMi(req.query)) {
    return res.json({ ...temel, filtre: { ...BOS_FILTRE }, query: '', oneriler: [], gevsetildi: [] });
  }
  const filtre = { ...parseQuery(req.query), kat: null }; // A Blok tek salon: kat filtresi yok sayılır
  const { oneriler, gevsetildi } = rankTables({ tables, filtre, now: t });
  res.json({ ...temel, filtre, query: toQuery(filtre), oneriler, gevsetildi });
});

app.post('/api/reservations', (req, res) => {
  const u = kimlik(req);
  const s = rules.rezervasyonYap(u, govde(req));
  res.status(201).json(rules.sessionDTO(s));
});

app.delete('/api/reservations/:id', (req, res) => {
  const u = kimlik(req);
  rules.rezervasyonIptal(u, req.params.id);
  res.json({ ok: true });
});

function oneriEkle(cevap) {
  if (cevap.islem === 'giris' && cevap.session.durum === 'iceride' && !cevap.session.tableId) {
    cevap.oneriler = rankTables({ tables: rules.masalariHesapla(), filtre: BOS_FILTRE, now: now() }).oneriler;
  }
  return cevap;
}

app.post('/api/scan/door', (req, res) => {
  const u = kimlik(req);
  const { islem, session } = rules.kapiOkut(u);
  res.json(oneriEkle({ islem, session: rules.sessionDTO(session) }));
});

app.post('/api/scan/entrance', (req, res) => {
  const u = kimlik(req);
  const { islem, session } = rules.kapiOkut(u);
  const { oneriler } = oneriEkle({ islem, session: rules.sessionDTO(session) });
  res.json(oneriler ? { session: rules.sessionDTO(session), oneriler } : { session: rules.sessionDTO(session) });
});

app.post('/api/scan/table', (req, res) => {
  const u = kimlik(req);
  res.json(rules.sessionDTO(rules.masaOkut(u, govde(req).tableId)));
});

app.post('/api/scan/exit', (req, res) => {
  const u = kimlik(req);
  res.json(rules.sessionDTO(rules.cikisOkut(u, govde(req).tur)));
});

app.post('/api/scan/return', (req, res) => {
  const u = kimlik(req);
  res.json(rules.sessionDTO(rules.donus(u, govde(req).tableId)));
});

app.post('/api/session/extend', (req, res) => {
  const u = kimlik(req);
  const s = rules.uzat(u, govde(req).tur);
  res.json({ session: rules.sessionDTO(s), user: rules.userDTO(u) });
});

app.post('/api/session/still-here', (req, res) => {
  const u = kimlik(req);
  res.json(rules.sessionDTO(rules.halaBurada(u)));
});

app.post('/api/complaints', async (req, res) => {
  const u = kimlik(req);
  const { tableId, metin } = govde(req);
  let { kategori } = govde(req);
  const metinVar = typeof metin === 'string' && metin.trim();
  if (!kategori && metinVar) kategori = 'diger'; // eski istemci uyumu
  rules.sikayetOnKontrol(u, tableId, kategori);
  let analiz = null;
  if (metinVar) {
    try { analiz = await ai.analyzeComplaint(metin); } catch (e) { console.error('analyzeComplaint hatası:', e); }
  }
  if (!analiz || typeof analiz !== 'object') analiz = rules.varsayilanAnaliz(kategori, metinVar ? metin : null);
  rules.tick(); // AI beklerken durum değişmiş olabilir: yeniden doğrula
  const hedef = rules.sikayetOnKontrol(u, tableId, kategori);
  const grup = rules.sikayetKaydet(u, hedef, kategori, analiz);
  res.json({ ok: true, analiz, grup: { toplamAgirlik: grup.toplamAgirlik, sayi: grup.sayi } });
});

app.get('/api/staff/complaints', (req, res) => {
  res.json(rules.sikayetGruplari());
});

app.post('/api/staff/complaints/:id/resolve', (req, res) => {
  rules.sikayetKarar(req.params.id, govde(req).karar);
  res.json({ ok: true });
});

app.get('/api/admin/location', (req, res) => {
  res.json({ mod: rules.konumModu() });
});

app.post('/api/admin/location', (req, res) => {
  res.json({ mod: rules.konumAyarla(govde(req).mod) });
});

app.post('/api/ai/recommend', async (req, res) => {
  kimlik(req);
  const { metin = '', oncekiFiltre = null, kisiSayisi } = govde(req);
  if (typeof metin !== 'string') throw new HttpError(400, 'metin bir yazı olmalı.');
  if (oncekiFiltre !== null && typeof oncekiFiltre !== 'object') throw new HttpError(400, 'oncekiFiltre bir nesne olmalı.');
  const onceki = { ...(oncekiFiltre || {}) };
  // Geriye uyum: eski istemciler kisiSayisi gönderir
  if (kisiSayisi !== undefined && onceki.kisi == null) {
    const k = Number(kisiSayisi);
    if (!Number.isInteger(k) || k < 1 || k > rules.GRUP_MAKS) throw new HttpError(400, `kisiSayisi 1–${rules.GRUP_MAKS} arası bir tamsayı olmalı.`);
    onceki.kisi = k;
  }
  onceki.kat = null; // A Blok tek salon
  let sonuc = await oneriAl(metin, onceki);
  const filtre = { ...validate(sonuc.filtre), kat: null };
  if (validate(sonuc.filtre).kat !== null) {
    // LLM "2. kat" gibi bir kat seçtiyse: tek salon olduğu için kat'sız yeniden sırala, kat'lı nedeni gösterme
    sonuc = { ...sonuc, ...rankTables({ tables: rules.masalariHesapla(), filtre, now: now() }), neden: '' };
  }
  res.json({
    filtre,
    query: toQuery(filtre),
    oneriler: Array.isArray(sonuc.oneriler) ? sonuc.oneriler : [],
    neden: typeof sonuc.neden === 'string' ? sonuc.neden : '',
    gevsetildi: Array.isArray(sonuc.gevsetildi) ? sonuc.gevsetildi : [],
  });
});

app.get('/api/notifications', (req, res) => {
  let liste;
  if (req.query.rol === 'gorevli') {
    liste = db.notifications.filter((n) => n.rol === 'gorevli');
  } else {
    const u = kimlik(req);
    liste = db.notifications.filter((n) => n.rol === 'ogrenci' && n.userId === u.id);
  }
  const sirali = [...liste].sort((a, b) => b.zaman - a.zaman || Number(b.id.slice(1)) - Number(a.id.slice(1)));
  res.json(sirali.map(rules.notificationDTO));
});

app.post('/api/staff/notifications/:id/resolve', (req, res) => {
  rules.gorevliCoz(req.params.id, govde(req).aksiyon);
  res.json({ ok: true });
});

app.get('/api/stats', (req, res) => {
  res.json(rules.istatistik());
});

app.post('/api/admin/time-skip', (req, res) => {
  const dakika = Number(govde(req).dakika);
  if (!Number.isFinite(dakika) || dakika <= 0 || dakika > 24 * 60) {
    throw new HttpError(400, 'dakika 0\'dan büyük ve en fazla 1440 olan bir sayı olmalı.');
  }
  skip(dakika);
  rules.tick();
  res.json({ simdi: new Date(now()).toISOString() });
});

app.post('/api/admin/reset', (req, res) => {
  resetClock();
  resetData();
  res.json({ ok: true });
});

// Bilinmeyen API yolu
app.use('/api', (req, res) => {
  res.status(404).json({ error: { message: 'Endpoint bulunamadı' } });
});

// Hata yakalayıcı: her hata aynı JSON formatında döner
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { message: 'Geçersiz JSON gövdesi.' } });
  }
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: { message: status >= 500 ? 'Sunucu hatası' : err.message } });
});

// --- Frontend (statik dosyalar) ---
// Filtre şeması tek kaynak: backend/filters.js tarayıcıya /filters.js olarak sunulur.
app.get('/filters.js', (req, res) => {
  res.type('application/javascript').sendFile(path.join(__dirname, 'filters.js'));
});
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// Kural motoru ayrıca 5 sn'de bir çalışır.
setInterval(() => {
  try { rules.tick(); } catch (e) { console.error('tick hatası:', e); }
}, 5000);

app.listen(PORT, () => {
  console.log(`Sunucu çalışıyor: http://localhost:${PORT}`);
});
