// A Blok: tüm iş kuralı sabitleri (tek yer) + kural motoru + iş akışları.
import { now } from './clock.js';
import { db, yeniOturum, bildirimEkle, yeniId } from './data.js';

// ---------------------------------------------------------------- Sabitler
export const DK = 60_000;
export const SAAT = 60 * DK;

export const PUAN = { gelmeme: -5, molaAsimi: -5, molaUzatma: -1, sikayetDogrulandi: -10, sorunsuzOturum: 2 };
export const SKOR_MAX = 100;
export const SKOR_MIN = 0;
export const KADEMELER = [
  { ad: 'Güvenilir', min: 80, max: 100, yasakDk: 30 },
  { ad: 'İyi', min: 60, max: 79, yasakDk: 50 },
  { ad: 'Orta', min: 40, max: 59, yasakDk: 90 },
  { ad: 'Düşük', min: 20, max: 39, yasakDk: 240 },
  { ad: 'Kritik', min: 0, max: 19, yasakDk: 720 },
];

export const KONUM_YARICAP_M = 75;
export const MASA_QR_SURE_DK = 10;
export const YANMA_DK = 20;
export const YEMEK_MOLA_DK = 60;
export const IHTIYAC_MOLA_DK = 15;
export const IHTIYAC_ARALIK_DK = 60;
export const MOLA_UZATMA_DK = 15;
export const MOLA_HATIRLATMA_ONCE_DK = 5;
export const MOLA_TOLERANS_DK = 5;
export const SIKAYET_PENCERE_DK = 15;
export const SIKAYET_UYARI_ESIK = 2;
export const SIKAYET_KONTROL_ESIK = 4;
export const ONCEDEN_MIN_SKOR = 80;
export const VARSAYILAN_SURE_SAAT = 2;
export const GRUP_MAKS = 4;
export const KATEGORILER = { gurultu: 'Gürültü', telefon: 'Telefon', yemek: 'Yemek', masa_isgali: 'Masa işgali', diger: 'Diğer' };
const ANALIZ_KATEGORI = { gurultu: 'ses', telefon: 'telefon', yemek: 'diger', masa_isgali: 'hareket', diger: 'diger' };

// ---------------------------------------------------------------- Yardımcılar
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const hata = (status, message) => new HttpError(status, message);

const iso = (t) => (t == null ? null : new Date(t).toISOString());
export function saat(t) {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function kademe(skor) {
  return KADEMELER.find((k) => skor >= k.min && skor <= k.max) || KADEMELER[KADEMELER.length - 1];
}
export function sonrakiKademeIcin(skor) {
  const i = KADEMELER.indexOf(kademe(skor));
  return i <= 0 ? null : KADEMELER[i - 1].min - skor;
}

const AKTIF_DURUMLAR = new Set(['rezerve', 'iceride', 'oturuyor', 'molada']);
const aktifMi = (s) => AKTIF_DURUMLAR.has(s.durum);
const masalari = (s) => [s.tableId, ...s.grupMasalari].filter(Boolean);

export const kullanici = (id) => db.users.find((u) => u.id === id);
export const masa = (id) => db.tables.find((t) => t.id === id);
export function aktifOturum(userId) {
  for (let i = db.sessions.length - 1; i >= 0; i--) {
    const s = db.sessions[i];
    if (s.userId === userId && aktifMi(s)) return s;
  }
  return null;
}
function masadakiOturum(tableId) {
  return db.sessions.find((s) => aktifMi(s) && masalari(s).includes(tableId)) || null;
}

// CONTRACT.md güneş kuralı
export function gunesli(table, t = now()) {
  if (table.camKenari !== true) return false;
  const h = new Date(t).getHours();
  if (table.cephe === 'dogu') return h >= 7 && h < 12;
  if (table.cephe === 'bati') return h >= 13 && h < 19;
  if (table.cephe === 'guney') return h >= 10 && h < 16;
  return false;
}

// ---------------------------------------------------------------- Puan / bildirim / boşaltma
export function puanDegistir(user, degisim, sebep, { t = now(), session = null, yasak = true } = {}) {
  if (!user || !degisim) return;
  const eski = user.guvenSkoru;
  user.guvenSkoru = Math.max(SKOR_MIN, Math.min(SKOR_MAX, eski + degisim));
  if (user.guvenSkoru !== eski) {
    user.puanGecmisi.unshift({ zaman: t, degisim: user.guvenSkoru - eski, sebep, skor: user.guvenSkoru });
  }
  if (degisim < 0) {
    if (session) session.sorunVar = true;
    if (yasak) user.cezaBitis = Math.max(user.cezaBitis || 0, t + kademe(user.guvenSkoru).yasakDk * DK);
  }
}

function kurtar(s, t) {
  const kalan = s.oturumBitis != null ? Math.max(0, s.oturumBitis - t) : 2 * SAAT;
  db.stats.kurtarilanMasaSaat += (kalan / SAAT) * Math.max(1, masalari(s).length);
}

function bitir(s, t, { sorunsuzPuan = false } = {}) {
  s.durum = 'bitti';
  s.bitisZamani = t;
  if (sorunsuzPuan && s.oturmaBaslangic != null && !s.sorunVar) {
    puanDegistir(kullanici(s.userId), PUAN.sorunsuzOturum, 'Sorunsuz oturum', { t });
  }
}

// ---------------------------------------------------------------- Kural motoru
function siradakiOlay(s) {
  const olaylar = [];
  const ekle = (t, oncelik, run) => olaylar.push({ t, oncelik, run });
  const user = kullanici(s.userId);

  switch (s.durum) {
    case 'rezerve':
      ekle(s.baslangic + YANMA_DK * DK, 0, (t) => {
        s.durum = 'yandi';
        s.bitisZamani = t;
        db.stats.yananRezervasyon += 1;
        puanDegistir(user, PUAN.gelmeme, 'Rezervasyona gelmedi', { t });
        const m = masalari(s).join(', ');
        bildirimEkle({ userId: s.userId, tur: 'rezervasyon_yandi', tableId: s.tableId, zaman: t,
          mesaj: `${m} rezervasyonun yandı: ${YANMA_DK} dk içinde kapı QR'ı okutulmadı (${PUAN.gelmeme} puan). ${saat(user.cezaBitis)}'e kadar yeni rezervasyon yapamazsın.` });
        bildirimEkle({ rol: 'gorevli', tur: 'yanma_bilgi', tableId: s.tableId, zaman: t,
          mesaj: `${m} rezervasyonu yandı (${user.ad.split(' ')[0]}), masa boşaltıldı.` });
      });
      break;
    case 'iceride':
      ekle(s.sonGecerlilik, 0, (t) => {
        bitir(s, t);
        bildirimEkle({ userId: s.userId, tur: 'masa_qr_suresi', tableId: s.tableId, zaman: t,
          mesaj: `Kapıdan girdikten sonra ${MASA_QR_SURE_DK} dk içinde masa QR'ı okutulmadı; ${s.tableId ? `${s.tableId} masası boşaltıldı` : 'giriş kaydın kapandı'}.` });
      });
      break;
    case 'oturuyor':
      ekle(s.oturumBitis, 0, (t) => {
        bitir(s, t, { sorunsuzPuan: true });
        bildirimEkle({ userId: s.userId, tur: 'oturum_bitti', tableId: s.tableId, zaman: t, mesaj: `Oturum süren doldu, ${s.tableId} masası boşaltıldı.` });
      });
      break;
    case 'molada':
      if (!s.hatirlatma) {
        ekle(s.molaBitis - MOLA_HATIRLATMA_ONCE_DK * DK, 0, (t) => {
          s.hatirlatma = true;
          bildirimEkle({ userId: s.userId, tur: 'mola_hatirlatma', tableId: s.tableId, zaman: t, mesaj: `Molanın bitmesine ${MOLA_HATIRLATMA_ONCE_DK} dk kaldı. ${s.tableId} masana dönmeyi unutma.` });
        });
      }
      ekle(s.molaBitis + MOLA_TOLERANS_DK * DK, 1, (t) => {
        kurtar(s, t);
        db.stats.otomatikBosaltma += 1;
        bitir(s, t);
        puanDegistir(user, PUAN.molaAsimi, 'Mola aşımı', { t, session: s });
        bildirimEkle({ userId: s.userId, tur: 'mola_asim', tableId: s.tableId, zaman: t,
          mesaj: `Mola süren aşıldı: ${s.tableId} masan boşaltıldı (${PUAN.molaAsimi} puan). ${saat(user.cezaBitis)}'e kadar yeni rezervasyon yapamazsın.` });
        bildirimEkle({ rol: 'gorevli', tur: 'esya_olabilir', tableId: s.tableId, sessionId: s.id, zaman: t,
          mesaj: `${s.tableId}: mola aşıldı, masa boşaltıldı — masada eşya olabilir.` });
      });
      ekle(s.oturumBitis, 2, (t) => {
        bitir(s, t, { sorunsuzPuan: true });
        bildirimEkle({ userId: s.userId, tur: 'oturum_bitti', tableId: s.tableId, zaman: t, mesaj: `Oturum süren doldu, ${s.tableId} masası boşaltıldı.` });
      });
      break;
    default:
      return null;
  }
  olaylar.sort((a, b) => a.t - b.t || a.oncelik - b.oncelik);
  return olaylar[0];
}

export function tick() {
  const simdi = now();
  for (const s of db.sessions) {
    let koruma = 0;
    while (aktifMi(s) && koruma++ < 50) {
      const olay = siradakiOlay(s);
      if (!olay || olay.t > simdi) break;
      olay.run(olay.t);
    }
  }
}

// ---------------------------------------------------------------- DTO'lar
export function sessionDTO(s) {
  if (!s) return null;
  let sonGecerlilik = s.sonGecerlilik;
  if (s.durum === 'oturuyor') sonGecerlilik = s.oturumBitis;
  else if (s.durum === 'molada') sonGecerlilik = s.molaBitis + MOLA_TOLERANS_DK * DK;
  else if (s.durum === 'rezerve') sonGecerlilik = s.baslangic + YANMA_DK * DK;
  return {
    id: s.id,
    userId: s.userId,
    tableId: s.tableId,
    durum: s.durum,
    tur: s.tur,
    rezervasyonZamani: iso(s.rezervasyonZamani),
    baslangic: iso(s.baslangic),
    sureSaat: s.sureSaat,
    kapiZamani: iso(s.kapiZamani),
    sonGecerlilik: iso(sonGecerlilik),
    molaTuru: s.molaTuru,
    molaBitis: iso(s.molaBitis),
    oturumBitis: iso(s.oturumBitis),
    grupMasalari: [...s.grupMasalari],
    halaBuradaSoruldu: null,
    uzatildi: s.uzatildi,
    molaUzatildi: s.molaUzatildi,
    yemekMolasiKullanildi: s.yemekMolasiKullanildi,
    sonrakiIhtiyacMolasi: iso(s.sonrakiIhtiyacMolasi),
  };
}

export function userDTO(u) {
  const t = now();
  const k = kademe(u.guvenSkoru);
  return {
    id: u.id,
    ad: u.ad,
    guvenSkoru: u.guvenSkoru,
    seviye: k.ad,
    kademe: { ...k },
    sonrakiKademeIcin: sonrakiKademeIcin(u.guvenSkoru),
    cezaBitis: u.cezaBitis && u.cezaBitis > t ? iso(u.cezaBitis) : null,
    puanGecmisi: u.puanGecmisi.map((p) => ({ ...p, zaman: iso(p.zaman) })),
    aktifOturum: sessionDTO(aktifOturum(u.id)),
  };
}

export function notificationDTO(n) {
  const { sessionId, groupId, ...dis } = n;
  return { ...dis, zaman: iso(n.zaman) };
}

// İleri saatli rezervasyon: başlangıcına REZERVE_ESIK_DK'dan fazla varsa koltuk haritada BOŞ görünür (ileriRezerve: true)
export const REZERVE_ESIK_DK = 20;
const ileriMi = (s, t) => s.durum === 'rezerve' && s.baslangic != null && s.baslangic - t > REZERVE_ESIK_DK * DK;

/** Koltuğun aktif rezervasyon/oturum aralıkları (kişi bilgisi yok): [{ bas, bit }] başlangıca göre sıralı */
export function koltukAraliklari(id) {
  return db.sessions
    .filter((s) => aktifMi(s) && masalari(s).includes(id))
    .map((s) => ({ bas: s.baslangic ?? s.rezervasyonZamani ?? now(), bit: s.oturumBitis ?? (s.baslangic ?? now()) + VARSAYILAN_SURE_SAAT * SAAT }))
    .sort((a, b) => a.bas - b.bas);
}

/** [bas, bit) aralığı koltuğun mevcut bir rezervasyonuyla (aradaki 20 dk dahil) çakışıyorsa 409 */
export function cakismaKontrol(id, bas, bit) {
  for (const r of koltukAraliklari(id)) {
    if (bas < r.bit && bit > r.bas - REZERVE_ESIK_DK * DK) {
      const enGec = r.bas - REZERVE_ESIK_DK * DK;
      throw hata(409, enGec > bas
        ? `Bu saat dolu, en geç ${saat(enGec)}'a kadar ayırabilirsin.`
        : `${id} bu saatte dolu (${saat(r.bas)}–${saat(r.bit)} rezerve).`);
    }
  }
}

export function masalariHesapla(t = now()) {
  const harita = new Map();
  const ileri = new Set();
  for (const s of db.sessions) {
    if (!aktifMi(s)) continue;
    for (const id of masalari(s)) {
      if (ileriMi(s, t)) ileri.add(id);
      else harita.set(id, s);
    }
  }
  return db.tables.map((tb) => {
    const s = harita.get(tb.id);
    let durum = 'bos';
    let esyaliBos = false;
    let kullaniciAd = null;
    const rezervasyonlar = koltukAraliklari(tb.id).map((r) => ({ baslangic: new Date(r.bas).toISOString(), bitis: new Date(r.bit).toISOString() }));
    const ekler = { ileriRezerve: !s && ileri.has(tb.id), rezervasyonlar };
    if (!s) return { ...tb, durum, gunesli: gunesli(tb, t), kullaniciAd, esyaliBos, ...ekler };
    if (s) {
      kullaniciAd = kullanici(s.userId)?.ad ?? null;
      if (s.durum === 'rezerve' || s.durum === 'iceride') durum = 'rezerve';
      else if (s.durum === 'oturuyor') durum = 'dolu';
      else { durum = 'molada'; esyaliBos = t > s.molaBitis; }
    }
    return { ...tb, durum, gunesli: gunesli(tb, t), kullaniciAd, esyaliBos, ...ekler };
  });
}

export function doluluk(tables) {
  const toplam = tables.length;
  const bos = tables.filter((t) => t.durum === 'bos').length;
  return { toplam, bos, oran: toplam ? Math.round(((toplam - bos) / toplam) * 100) / 100 : 0 };
}

export function istatistik() {
  return {
    kurtarilanMasaSaat: Math.round(db.stats.kurtarilanMasaSaat * 10) / 10,
    yananRezervasyon: db.stats.yananRezervasyon,
    otomatikBosaltma: db.stats.otomatikBosaltma,
    aktifUyari: db.notifications.filter((n) => n.rol === 'gorevli' && !n.cozuldu && n.tur !== 'yanma_bilgi').length,
  };
}

// ---------------------------------------------------------------- Konum
export const KONUM_MODLARI = ['salonda', 'evde', 'kapali'];
export function konumModu() { return db.konumMod; }
export function konumAyarla(mod) {
  if (!KONUM_MODLARI.includes(mod)) throw hata(400, 'mod "salonda", "evde" veya "kapali" olmalı.');
  db.konumMod = mod;
  return db.konumMod;
}
function konumKontrol() {
  if (db.konumMod === 'evde') throw hata(403, 'Kütüphanede değilsin: konumun salondan uzak (≤ 75 m olmalı).');
}

// ---------------------------------------------------------------- Rezervasyon
const gunAnahtari = (t) => new Date(t).toDateString();

export function rezervasyonYap(user, { tableIds, tur = 'anlik', baslangic, sureSaat } = {}) {
  const t = now();
  if (!Array.isArray(tableIds) || tableIds.length < 1 || tableIds.length > GRUP_MAKS
    || !tableIds.every((id) => typeof id === 'string' && id)) {
    throw hata(400, `tableIds 1–${GRUP_MAKS} masa kodundan oluşan bir liste olmalı.`);
  }
  if (new Set(tableIds).size !== tableIds.length) throw hata(400, 'Aynı masa birden fazla kez seçilemez.');
  if (tur !== 'anlik' && tur !== 'onceden') throw hata(400, 'tur "anlik" veya "onceden" olmalı.');
  const sure = sureSaat == null ? VARSAYILAN_SURE_SAAT : Number(sureSaat);
  if (!Number.isInteger(sure) || sure < 1 || sure > 4) throw hata(400, 'sureSaat 1–4 arası bir tamsayı olmalı.');
  for (const id of tableIds) if (!masa(id)) throw hata(404, `${id} adlı masa bulunamadı.`);
  if (user.cezaBitis && user.cezaBitis > t) throw hata(403, `Rezervasyon yasağın var: ${saat(user.cezaBitis)}'e kadar.`);

  let bas = t;
  if (tur === 'onceden') {
    if (user.guvenSkoru < ONCEDEN_MIN_SKOR) throw hata(403, 'Önceden rezervasyon sadece 80–100 puan için.');
    if (user.oncedenGunu === gunAnahtari(t)) throw hata(409, 'Önceden rezervasyon günde 1 kez yapılabilir.');
    bas = baslangic ? new Date(baslangic).getTime() : NaN;
    if (!Number.isFinite(bas)) throw hata(400, 'baslangic geçerli bir tarih-saat olmalı.');
    if (bas <= t) throw hata(400, 'Önceden rezervasyonun başlangıcı ileri bir saat olmalı.');
    if (gunAnahtari(bas) !== gunAnahtari(t)) throw hata(400, 'Önceden rezervasyon aynı gün içinde olmalı.');
  }

  const mevcut = aktifOturum(user.id);
  const masasizGiris = mevcut && mevcut.durum === 'iceride' && !mevcut.tableId;
  if (mevcut && !masasizGiris) throw hata(409, 'Zaten aktif bir rezervasyonun ya da oturumun var.');
  const tables = masalariHesapla(t);
  for (const id of tableIds) {
    if (tur === 'anlik' && tables.find((x) => x.id === id).durum !== 'bos') throw hata(409, `${id} masası boş değil.`);
    cakismaKontrol(id, bas, bas + sure * SAAT);
  }
  if (tur === 'onceden') user.oncedenGunu = gunAnahtari(t);

  // Kapıdan girmiş (masasız) kullanıcı anlık rezervasyon yaparsa aynı oturum sürer: masa QR'ı yeter.
  if (masasizGiris && tur === 'anlik') {
    Object.assign(mevcut, {
      tableId: tableIds[0], grupMasalari: tableIds.slice(1), tur, rezervasyonZamani: t, baslangic: bas,
      sureSaat: sure, oturumBitis: bas + sure * SAAT, sonGecerlilik: t + MASA_QR_SURE_DK * DK,
    });
    return mevcut;
  }
  if (masasizGiris) { mevcut.durum = 'bitti'; mevcut.bitisZamani = t; }
  return yeniOturum({
    userId: user.id, tableId: tableIds[0], grupMasalari: tableIds.slice(1), durum: 'rezerve', tur,
    rezervasyonZamani: t, baslangic: bas, sureSaat: sure, oturumBitis: bas + sure * SAAT,
    sonGecerlilik: bas + YANMA_DK * DK,
  });
}

export function rezervasyonIptal(user, id) {
  const s = db.sessions.find((x) => x.id === id);
  if (!s) throw hata(404, 'Rezervasyon bulunamadı.');
  if (s.userId !== user.id) throw hata(403, 'Bu rezervasyon sana ait değil.');
  if (s.durum !== 'rezerve' && s.durum !== 'iceride') throw hata(409, 'Sadece henüz oturulmamış rezervasyon iptal edilebilir.');
  s.durum = 'bitti';
  s.bitisZamani = now();
}

// ---------------------------------------------------------------- Kapı / masa / çıkış
// → { islem, session }
export function kapiOkut(user) {
  const t = now();
  const s = aktifOturum(user.id);
  if (!s) {
    konumKontrol();
    const yeni = yeniOturum({
      userId: user.id, tableId: null, durum: 'iceride', tur: 'rezervasyonsuz', sureSaat: VARSAYILAN_SURE_SAAT,
      rezervasyonZamani: t, baslangic: t, kapiZamani: t, sonGecerlilik: t + MASA_QR_SURE_DK * DK,
    });
    return { islem: 'giris', session: yeni };
  }
  if (s.durum === 'rezerve') {
    konumKontrol();
    s.durum = 'iceride';
    s.kapiZamani = t;
    s.sonGecerlilik = t + MASA_QR_SURE_DK * DK;
    return { islem: 'giris', session: s };
  }
  if (s.durum === 'molada') return { islem: 'donus', session: s };
  if (s.durum === 'oturuyor') return { islem: 'cikis_menu', session: s };
  return { islem: 'giris', session: s }; // iceride
}

export function masaOkut(user, tableId) {
  const t = now();
  if (!tableId || typeof tableId !== 'string') throw hata(400, 'tableId gerekli.');
  if (!masa(tableId)) throw hata(404, `${tableId} adlı masa bulunamadı.`);
  const s = aktifOturum(user.id);
  if (!s || s.durum === 'rezerve') throw hata(409, "Önce kapı QR'ını okut.");
  if (s.durum === 'molada') {
    if (!masalari(s).includes(tableId)) throw hata(409, `Bu senin masan değil; masan ${s.tableId}.`);
    s.durum = 'oturuyor';
    s.molaTuru = null;
    s.molaBitis = null;
    s.hatirlatma = false;
    return s;
  }
  if (s.durum === 'oturuyor') {
    if (masalari(s).includes(tableId)) return s;
    throw hata(409, `Zaten ${s.tableId} masasında oturuyorsun.`);
  }
  // iceride
  if (s.tableId) {
    if (!masalari(s).includes(tableId)) throw hata(409, `Senin rezervasyonun ${s.tableId} masasında; ${tableId} değil.`);
    if (tableId !== s.tableId) {
      s.grupMasalari = [s.tableId, ...s.grupMasalari.filter((x) => x !== tableId)];
      s.tableId = tableId;
    }
  } else {
    const tb = masalariHesapla(t).find((x) => x.id === tableId);
    if (tb.durum !== 'bos') throw hata(409, `${tableId} masası boş değil.`);
    cakismaKontrol(tableId, t, t + VARSAYILAN_SURE_SAAT * SAAT);
    s.tableId = tableId;
    s.sureSaat = VARSAYILAN_SURE_SAAT;
    s.oturumBitis = t + VARSAYILAN_SURE_SAAT * SAAT;
  }
  s.durum = 'oturuyor';
  s.oturmaBaslangic = t;
  s.sonGecerlilik = null;
  return s;
}

export function cikisOkut(user, tur) {
  const t = now();
  if (!['yemek', 'ihtiyac', 'cikis'].includes(tur)) throw hata(400, 'tur "yemek", "ihtiyac" veya "cikis" olmalı.');
  const s = aktifOturum(user.id);
  if (!s || s.durum !== 'oturuyor') throw hata(409, 'Çıkış için önce masanda oturuyor olmalısın.');
  if (tur === 'cikis') {
    bitir(s, t, { sorunsuzPuan: true });
    bildirimEkle({ userId: s.userId, tur: 'oturum_bitti', tableId: s.tableId, zaman: t, mesaj: `Oturumun tamamlandı, ${s.tableId} masası boşaltıldı.` });
    return s;
  }
  if (tur === 'yemek') {
    if (s.yemekMolasiKullanildi) throw hata(409, 'Yemek molası oturumda 1 kez alınabilir.');
    s.yemekMolasiKullanildi = true;
    s.molaBitis = t + YEMEK_MOLA_DK * DK;
  } else {
    if (s.sonrakiIhtiyacMolasi != null && t < s.sonrakiIhtiyacMolasi) {
      throw hata(409, `Sonraki ihtiyaç molası hakkı: ${saat(s.sonrakiIhtiyacMolasi)}`);
    }
    s.sonrakiIhtiyacMolasi = t + IHTIYAC_ARALIK_DK * DK;
    s.molaBitis = t + IHTIYAC_MOLA_DK * DK;
  }
  s.durum = 'molada';
  s.molaTuru = tur;
  s.hatirlatma = false;
  s.molaUzatildi = false;
  return s;
}

export function donus(user, tableId) {
  const s = aktifOturum(user.id);
  if (!s || s.durum !== 'molada') throw hata(409, 'Dönüş için molada olmalısın.');
  return masaOkut(user, tableId);
}

export function uzat(user, tur) {
  const t = now();
  if (tur !== 'mola') throw hata(400, 'tur "mola" olmalı.');
  const s = aktifOturum(user.id);
  if (!s || s.durum !== 'molada') throw hata(409, 'Uzatılacak bir molan yok.');
  if (s.molaUzatildi) throw hata(409, 'Her molada yalnızca 1 kez uzatabilirsin.');
  s.molaBitis += MOLA_UZATMA_DK * DK;
  s.molaUzatildi = true;
  s.uzatildi = true;
  s.hatirlatma = false;
  puanDegistir(user, PUAN.molaUzatma, 'Mola uzatma', { t, session: s, yasak: false });
  return s;
}

export function halaBurada(user) {
  const s = aktifOturum(user.id);
  if (!s || s.durum !== 'oturuyor') throw hata(409, 'Masada oturan aktif bir oturumun yok.');
  return s;
}

// ---------------------------------------------------------------- Şikâyet
export function sikayetOnKontrol(user, tableId, kategori) {
  if (!tableId || typeof tableId !== 'string') throw hata(400, 'tableId gerekli.');
  if (!Object.hasOwn(KATEGORILER, kategori)) throw hata(400, 'kategori "gurultu", "telefon", "yemek", "masa_isgali" veya "diger" olmalı.');
  const hedefMasa = masa(tableId);
  if (!hedefMasa) throw hata(404, `${tableId} adlı masa bulunamadı.`);
  const benim = aktifOturum(user.id);
  if (!benim || benim.durum !== 'oturuyor') throw hata(409, 'Şikâyet için masanda oturuyor olmalısın.');
  if (masalari(benim).includes(tableId)) throw hata(400, 'Kendi masanı şikâyet edemezsin.');
  const hedefOturum = masadakiOturum(tableId);
  if (!hedefOturum || (hedefOturum.durum !== 'oturuyor' && hedefOturum.durum !== 'molada')) {
    throw hata(409, `${tableId} masasında şu an oturan kimse yok.`);
  }
  return { hedefOturum, hedefMasa };
}

function grupDTO(g) {
  return {
    id: g.id,
    tableId: g.tableId,
    kategoriler: [...new Set(g.kayitlar.map((k) => KATEGORILER[k.kategori]))],
    toplamAgirlik: Math.round(g.toplamAgirlik * 100) / 100,
    sayi: g.kayitlar.length,
    ozet: g.ozet,
    zaman: iso(g.zaman),
    durum: g.durum,
    kullaniciAd: kullanici(g.hedefUserId)?.ad ?? null,
  };
}
export const sikayetGruplari = () => [...db.sikayetGruplari].reverse().map(grupDTO);

export function varsayilanAnaliz(kategori, metin) {
  return {
    kategori: ANALIZ_KATEGORI[kategori] || 'diger',
    ciddiyet: 1,
    ozet: metin ? String(metin).trim().slice(0, 80) : KATEGORILER[kategori],
  };
}

export function sikayetKaydet(user, { hedefOturum, hedefMasa }, kategori, analiz) {
  const t = now();
  let g = db.sikayetGruplari.find((x) => x.tableId === hedefMasa.id && x.durum === 'bekliyor' && x.zaman >= t - SIKAYET_PENCERE_DK * DK);
  if (g && g.kayitlar.some((k) => k.userId === user.id)) throw hata(409, 'Bu masayı zaten şikâyet ettin.');
  if (!g) {
    g = { id: yeniId('g'), tableId: hedefMasa.id, hedefUserId: hedefOturum.userId, kayitlar: [], toplamAgirlik: 0, ozet: '', zaman: t, durum: 'bekliyor', uyari: false, kontrol: false };
    db.sikayetGruplari.push(g);
  }
  g.kayitlar.push({ userId: user.id, kategori, agirlik: user.guvenSkoru / 100 });
  g.toplamAgirlik += user.guvenSkoru / 100;
  g.ozet = analiz.ozet || g.ozet;
  const adlar = [...new Set(g.kayitlar.map((k) => KATEGORILER[k.kategori]))].join(', ');
  if (g.toplamAgirlik >= SIKAYET_UYARI_ESIK && !g.uyari) {
    g.uyari = true;
    bildirimEkle({ userId: g.hedefUserId, tur: 'sikayet_uyari', tableId: g.tableId, zaman: t,
      mesaj: `Masandan ${adlar} şikâyeti geldi. Lütfen çevreni rahatsız etme.` });
  }
  if (g.toplamAgirlik >= SIKAYET_KONTROL_ESIK && !g.kontrol) {
    g.kontrol = true;
    bildirimEkle({ rol: 'gorevli', tur: 'kontrole_git', tableId: g.tableId, groupId: g.id, zaman: t,
      mesaj: `${g.tableId} kontrole git: ${adlar} (${g.kayitlar.length} kişi) — ${g.ozet}` });
  }
  return grupDTO(g);
}

export function sikayetKarar(id, karar) {
  const t = now();
  if (karar !== 'dogrula' && karar !== 'sorun_yok') throw hata(400, 'karar "dogrula" veya "sorun_yok" olmalı.');
  const g = db.sikayetGruplari.find((x) => x.id === id);
  if (!g) throw hata(404, 'Şikâyet bulunamadı.');
  if (g.durum !== 'bekliyor') throw hata(409, 'Bu şikâyet zaten karara bağlandı.');
  const hedef = kullanici(g.hedefUserId);
  if (karar === 'dogrula') {
    g.durum = 'dogrulandi';
    puanDegistir(hedef, PUAN.sikayetDogrulandi, 'Doğrulanmış şikâyet', { t, session: aktifOturum(hedef.id) });
    bildirimEkle({ userId: hedef.id, tur: 'sikayet_dogrulandi', tableId: g.tableId, zaman: t,
      mesaj: `${g.tableId} masan hakkındaki şikâyet görevli tarafından doğrulandı (${PUAN.sikayetDogrulandi} puan).` });
  } else {
    g.durum = 'sorun_yok';
    bildirimEkle({ userId: hedef.id, tur: 'sikayet_kapandi', tableId: g.tableId, zaman: t, mesaj: 'Hakkındaki şikâyet incelendi, sorun bulunmadı.' });
  }
  for (const n of db.notifications) if (n.groupId === g.id) { n.cozuldu = true; n.okundu = true; }
}

export function gorevliCoz(id, aksiyon) {
  const t = now();
  if (!['kontrol_edildi', 'masa_bosalt', 'asilsiz'].includes(aksiyon)) {
    throw hata(400, 'aksiyon "kontrol_edildi", "masa_bosalt" veya "asilsiz" olmalı.');
  }
  const n = db.notifications.find((x) => x.id === id && x.rol === 'gorevli');
  if (!n) throw hata(404, 'Görevli bildirimi bulunamadı.');
  if (n.cozuldu) throw hata(409, 'Bu bildirim zaten çözüldü.');
  if (aksiyon === 'masa_bosalt' && n.tableId) {
    const s = masadakiOturum(n.tableId);
    if (s && (!n.sessionId || n.sessionId === s.id)) {
      kurtar(s, t);
      db.stats.otomatikBosaltma += 1;
      bitir(s, t);
    }
  }
  n.cozuldu = true;
  n.okundu = true;
}
