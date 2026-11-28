// Tüm iş kuralı sabitleri (tek yer) + kural motoru + iş akışları.
import { now } from './clock.js';
import { db, yeniOturum, bildirimEkle } from './data.js';

// ---------------------------------------------------------------- Sabitler
export const DK = 60_000;
export const SAAT = 60 * DK;

// Güven skoru bantları
export const SEVIYELER = {
  normal: { min: 80, onceden: 20, maksOturumSaat: 3, cezaDk: 30, rezervasyon: true },
  kisitli: { min: 50, onceden: 10, maksOturumSaat: 2, cezaDk: 60, rezervasyon: true },
  rezervasyonsuz: { min: 20, onceden: 0, maksOturumSaat: 2, cezaDk: 60, rezervasyon: false },
  yasakli: { min: 0, onceden: 0, maksOturumSaat: 0, cezaDk: 0, rezervasyon: false },
};
export const SKOR_MAX = 100;
export const SKOR_MIN = 0;
export const YASAK_SAAT = 24;

export const PUAN = {
  YANMA: -15,
  MOLA_ASIM: -5,
  UZATMA_ASIM_SONRASI: -3,
  GURULTU_UYARI: -10,
  GOREVLI_MUDAHALE: -20,
  ASILSIZ_SIKAYET: -5,
  SORUNSUZ_OTURUM: 2,
};

export const MASA_QR_SURE_DK = 10; // kapıdan sonra masa QR'ı
export const YEMEK_MOLA_DK = 60;
export const YEMEK_MOLA_ARALIK_DK = 240; // 4 saatte 1
export const IHTIYAC_MOLA_DK = 15;
export const IHTIYAC_MOLA_ARALIK_DK = 60; // saatte 1
export const MOLA_HATIRLATMA_ONCE_DK = 5;
export const MOLA_ASIM_CEZA_ARALIK_DK = 10;
export const MOLA_ASIM_TOLERANS_DK = 10; // molaBitis + 10 dk → masa boşalır
export const MOLA_UZATMA_DK = 10;
export const CIKIS_DONUS_DK = 20; // molasız çıkış
export const OTURUM_UZATMA_DK = 60;
export const OTURUM_BITIS_TOLERANS_DK = 10;
export const HALA_BURADA_ARALIK = 90; // dk
export const HALA_BURADA_CEVAP_DK = 15;
export const SIKAYET_MESAFE = 30;
export const SIKAYET_PENCERE_DK = 15;
export const SIKAYET_UYARI_ESIK = 2;
export const SIKAYET_KONTROL_ESIK = 3;
export const KONUM_YARICAP_M = 100;
export const KUTUPHANE_KONUM = { lat: 37.7425, lng: 29.095 };
export const GRUP_MAKS = 4;

const MOLA = {
  yemek: { sure: YEMEK_MOLA_DK, aralik: YEMEK_MOLA_ARALIK_DK, ad: 'Yemek', aralikAd: '4 saatte' },
  ihtiyac: { sure: IHTIYAC_MOLA_DK, aralik: IHTIYAC_MOLA_ARALIK_DK, ad: 'İhtiyaç', aralikAd: 'saatte' },
};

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

export function seviye(skor) {
  if (skor >= SEVIYELER.normal.min) return 'normal';
  if (skor >= SEVIYELER.kisitli.min) return 'kisitli';
  if (skor >= SEVIYELER.rezervasyonsuz.min) return 'rezervasyonsuz';
  return 'yasakli';
}
const seviyeBilgi = (user) => SEVIYELER[seviye(user.guvenSkoru)];

const AKTIF_DURUMLAR = new Set(['rezerve', 'iceride', 'oturuyor', 'molada', 'cikti']);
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

export function mesafe(a, b) {
  if (!a || !b || a.kat !== b.kat) return Infinity;
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function haversineM(a, b) {
  const R = 6_371_000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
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
function puanDegistir(user, delta, t, session = null) {
  if (!user || !delta) return;
  const eski = user.guvenSkoru;
  user.guvenSkoru = Math.max(SKOR_MIN, Math.min(SKOR_MAX, eski + delta));
  if (delta < 0 && session) session.cezaAldi = true;
  if (eski >= SEVIYELER.rezervasyonsuz.min && user.guvenSkoru < SEVIYELER.rezervasyonsuz.min) {
    user.cezaBitis = Math.max(user.cezaBitis || 0, t + YASAK_SAAT * SAAT);
    bildirimEkle({ userId: user.id, tur: 'bilgi', mesaj: `Güven skorun ${user.guvenSkoru}'e düştü: 24 saat kütüphane sistemi kullanımın yasaklandı.`, zaman: t });
  }
}

function kurtar(s, t) {
  const user = kullanici(s.userId);
  for (const _ of masalari(s)) {
    const ms = s.oturumBitis != null
      ? Math.max(0, s.oturumBitis - t)
      : (user ? seviyeBilgi(user).maksOturumSaat || SEVIYELER.kisitli.maksOturumSaat : 3) * SAAT;
    db.stats.kurtarilanMasaSaat += ms / SAAT;
  }
}

// Oturumu bitirir. otomatik: sistem/görevli boşalttı → istatistik.
function bitir(s, t, { otomatik = false } = {}) {
  if (otomatik) {
    kurtar(s, t);
    db.stats.otomatikBosaltma += masalari(s).length;
  }
  s.durum = 'bitti';
  s.bitisZamani = t;
  if (s.oturmaBaslangic != null && !s.cezaAldi) {
    const user = kullanici(s.userId);
    puanDegistir(user, PUAN.SORUNSUZ_OTURUM, t);
    bildirimEkle({ userId: s.userId, tur: 'bilgi', mesaj: `Oturumun sorunsuz tamamlandı: +${PUAN.SORUNSUZ_OTURUM} güven puanı.`, tableId: s.tableId, zaman: t });
  }
}

// ---------------------------------------------------------------- Kural motoru
// Her oturum için sıradaki zamanlı olay. Büyük zaman atlamalarında olaylar sırayla, birer kez işlenir.
function siradakiOlay(s) {
  const olaylar = [];
  const ekle = (t, oncelik, run) => olaylar.push({ t, oncelik, run });

  switch (s.durum) {
    case 'rezerve':
      ekle(s.sonGecerlilik, 0, (t) => {
        const user = kullanici(s.userId);
        s.durum = 'yandi';
        s.bitisZamani = t;
        db.stats.yananRezervasyon += 1;
        kurtar(s, t);
        puanDegistir(user, PUAN.YANMA, t, s);
        const cezaDk = Math.max(seviyeBilgi(user).cezaDk, SEVIYELER.normal.cezaDk);
        user.cezaBitis = Math.max(user.cezaBitis || 0, t + cezaDk * DK);
        bildirimEkle({
          userId: s.userId, tur: 'yandi', tableId: s.tableId, zaman: t,
          mesaj: `${masalari(s).join(', ')} rezervasyonun yandı: kapı QR'ı zamanında okutulmadı (${PUAN.YANMA} puan). ${saat(user.cezaBitis)}'e kadar yeni rezervasyon yapamazsın.`,
        });
      });
      break;
    case 'iceride':
      ekle(s.sonGecerlilik, 0, (t) => {
        const masaVardi = masalari(s).length > 0;
        bitir(s, t, { otomatik: masaVardi });
        bildirimEkle({
          userId: s.userId, tur: masaVardi ? 'otomatik_cikis' : 'bilgi', tableId: s.tableId, zaman: t,
          mesaj: masaVardi
            ? `${s.tableId} masasının QR'ı ${MASA_QR_SURE_DK} dk içinde okutulmadı; masa boşaltıldı.`
            : `Kapıdan girdikten sonra ${MASA_QR_SURE_DK} dk içinde masaya oturulmadı; giriş kaydın kapandı.`,
        });
      });
      break;
    case 'oturuyor':
      if (s.halaBuradaSoruldu == null) {
        ekle(s.halaRef + HALA_BURADA_ARALIK * DK, 1, (t) => {
          s.halaBuradaSoruldu = t;
          bildirimEkle({ userId: s.userId, tur: 'hala_burada', tableId: s.tableId, zaman: t, mesaj: `Hâlâ burada mısın? ${HALA_BURADA_CEVAP_DK} dk içinde "Hâlâ buradayım" demezsen masan şüpheli işaretlenir.` });
        });
      } else if (!s.supheli) {
        ekle(s.halaBuradaSoruldu + HALA_BURADA_CEVAP_DK * DK, 1, (t) => {
          s.supheli = true;
          bildirimEkle({ rol: 'gorevli', tur: 'supheli', tableId: s.tableId, sessionId: s.id, zaman: t, mesaj: `${s.tableId} masası şüpheli: "Hâlâ burada mısın?" sorusu ${HALA_BURADA_CEVAP_DK} dk'dır cevapsız. Masada eşya var, kimse yok olabilir.` });
        });
      }
      if (!s.oturumBitisBildirildi) {
        ekle(s.oturumBitis, 2, (t) => {
          s.oturumBitisBildirildi = true;
          bildirimEkle({ userId: s.userId, tur: 'bilgi', tableId: s.tableId, zaman: t, mesaj: `Oturum süren doldu. ${OTURUM_BITIS_TOLERANS_DK} dk içinde süreyi uzatmazsan masan boşaltılır.` });
        });
      }
      ekle(s.oturumBitis + OTURUM_BITIS_TOLERANS_DK * DK, 3, (t) => {
        bitir(s, t);
        bildirimEkle({ userId: s.userId, tur: 'bilgi', tableId: s.tableId, zaman: t, mesaj: `Oturumun sona erdi, ${s.tableId} masası boşaltıldı.` });
      });
      break;
    case 'molada': {
      if (!s.hatirlatma) {
        ekle(s.molaBitis - MOLA_HATIRLATMA_ONCE_DK * DK, 0, (t) => {
          s.hatirlatma = true;
          bildirimEkle({ userId: s.userId, tur: 'mola_hatirlatma', tableId: s.tableId, zaman: t, mesaj: `Molanın bitmesine ${MOLA_HATIRLATMA_ONCE_DK} dk kaldı. ${s.tableId} masana dönmeyi unutma.` });
        });
      }
      const bosaltma = s.molaBitis + (s.molaTolerans ?? MOLA_ASIM_TOLERANS_DK) * DK;
      const cezaZamani = s.molaBitis + s.asimCezaSayisi * MOLA_ASIM_CEZA_ARALIK_DK * DK;
      if (cezaZamani <= bosaltma) {
        ekle(cezaZamani, 1, (t) => {
          s.asimCezaSayisi += 1;
          puanDegistir(kullanici(s.userId), PUAN.MOLA_ASIM, t, s);
          bildirimEkle({
            userId: s.userId, tur: 'mola_asim', tableId: s.tableId, zaman: t,
            mesaj: s.asimCezaSayisi === 1
              ? `Mola süren aşıldı (${PUAN.MOLA_ASIM} puan). Molanı uzatabilir ya da masana dönebilirsin; ${MOLA_ASIM_TOLERANS_DK} dk içinde dönmezsen masan boşaltılır.`
              : `Mola aşımı sürüyor (${PUAN.MOLA_ASIM} puan).`,
          });
        });
      }
      ekle(bosaltma, 2, (t) => {
        bitir(s, t, { otomatik: true });
        bildirimEkle({ userId: s.userId, tur: 'otomatik_cikis', tableId: s.tableId, zaman: t, mesaj: `Moladan dönmediğin için ${s.tableId} masan boşaltıldı.` });
        bildirimEkle({ rol: 'gorevli', tur: 'masa_bosaldi', tableId: s.tableId, sessionId: s.id, zaman: t, mesaj: `${s.tableId} masası mola aşımı nedeniyle boşaltıldı. Masada kalan eşyaları emanete alın.` });
      });
      break;
    }
    case 'cikti':
      ekle(s.sonGecerlilik, 0, (t) => {
        bitir(s, t, { otomatik: true });
        bildirimEkle({ userId: s.userId, tur: 'otomatik_cikis', tableId: s.tableId, zaman: t, mesaj: `${CIKIS_DONUS_DK} dk içinde dönmediğin için otomatik çıkış yapıldı; ${s.tableId} masası boşaltıldı.` });
      });
      break;
    default:
      return null;
  }
  if (!olaylar.length) return null;
  olaylar.sort((a, b) => a.t - b.t || a.oncelik - b.oncelik);
  return olaylar[0];
}

export function tick() {
  const simdi = now();
  for (const s of db.sessions) {
    let koruma = 0;
    while (aktifMi(s) && koruma++ < 500) {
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
  else if (s.durum === 'molada') sonGecerlilik = s.molaBitis + (s.molaTolerans ?? MOLA_ASIM_TOLERANS_DK) * DK;
  return {
    id: s.id,
    userId: s.userId,
    tableId: s.tableId,
    durum: s.durum,
    rezervasyonZamani: iso(s.rezervasyonZamani),
    sonGecerlilik: iso(sonGecerlilik),
    molaTuru: s.molaTuru,
    molaBitis: iso(s.molaBitis),
    oturumBitis: iso(s.oturumBitis),
    grupMasalari: [...s.grupMasalari],
    halaBuradaSoruldu: iso(s.halaBuradaSoruldu),
    uzatildi: s.uzatildi,
  };
}

export function userDTO(u) {
  const t = now();
  return {
    id: u.id,
    ad: u.ad,
    guvenSkoru: u.guvenSkoru,
    seviye: seviye(u.guvenSkoru),
    cezaBitis: u.cezaBitis && u.cezaBitis > t ? iso(u.cezaBitis) : null,
    aktifOturum: sessionDTO(aktifOturum(u.id)),
  };
}

export function notificationDTO(n) {
  const { sessionId, ...dis } = n; // sessionId iç alan
  return { ...dis, zaman: iso(n.zaman) };
}

export function masalariHesapla(t = now()) {
  const harita = new Map();
  for (const s of db.sessions) if (aktifMi(s)) for (const id of masalari(s)) harita.set(id, s);
  return db.tables.map((tb) => {
    const s = harita.get(tb.id);
    let durum = 'bos';
    let esyaliBos = false;
    let kullaniciAd = null;
    if (s) {
      kullaniciAd = kullanici(s.userId)?.ad ?? null;
      if (s.durum === 'rezerve' || s.durum === 'iceride') durum = 'rezerve';
      else if (s.durum === 'oturuyor') {
        const cevapsiz = s.halaBuradaSoruldu != null && t > s.halaBuradaSoruldu + HALA_BURADA_CEVAP_DK * DK;
        durum = s.supheli || cevapsiz ? 'supheli' : 'dolu';
      } else durum = 'molada'; // molada / cikti
      esyaliBos = durum === 'supheli' || (s.durum === 'molada' && t > s.molaBitis) || s.durum === 'cikti';
    }
    return { ...tb, durum, gunesli: gunesli(tb, t), kullaniciAd, esyaliBos };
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
    aktifUyari: db.notifications.filter((n) => n.rol === 'gorevli' && !n.cozuldu).length,
  };
}

// ---------------------------------------------------------------- İş akışları
function yasakKontrol(user) {
  if (seviye(user.guvenSkoru) === 'yasakli' && user.cezaBitis && user.cezaBitis <= now()) {
    // 24 saatlik yasak bitti: skoru rezervasyonsuz bandın alt sınırına çek
    user.guvenSkoru = SEVIYELER.rezervasyonsuz.min;
    user.cezaBitis = null;
  }
  if (seviye(user.guvenSkoru) === 'yasakli') {
    const bitis = user.cezaBitis ? ` (bitiş: ${saat(user.cezaBitis)})` : '';
    throw hata(403, `Güven skorun 20'nin altında: 24 saat yasaklısın${bitis}.`);
  }
}

export function rezervasyonYap(user, tableIds) {
  const t = now();
  if (!Array.isArray(tableIds) || tableIds.length < 1 || tableIds.length > GRUP_MAKS
    || !tableIds.every((id) => typeof id === 'string' && id)) {
    throw hata(400, `tableIds 1–${GRUP_MAKS} masa kodundan oluşan bir liste olmalı.`);
  }
  if (new Set(tableIds).size !== tableIds.length) throw hata(400, 'Aynı masa birden fazla kez seçilemez.');
  for (const id of tableIds) if (!masa(id)) throw hata(404, `${id} adlı masa bulunamadı.`);
  yasakKontrol(user);
  const sv = seviyeBilgi(user);
  if (!sv.rezervasyon) {
    throw hata(403, 'Güven skorun 50\'nin altında olduğu için rezervasyon yapamazsın; kapı QR\'ını okutup boş bir masaya doğrudan oturabilirsin.');
  }
  if (user.cezaBitis && user.cezaBitis > t) {
    throw hata(403, `Yanan rezervasyon cezan var: ${saat(user.cezaBitis)}'e kadar yeni rezervasyon yapamazsın.`);
  }
  const mevcut = aktifOturum(user.id);
  // Rezervasyonsuz kapı girişiyle açılmış (masasız) 'iceride' kaydı engel değildir: sessizce kapatılır.
  const masasizGiris = mevcut && mevcut.durum === 'iceride' && !mevcut.tableId;
  if (mevcut && !masasizGiris) throw hata(409, 'Zaten aktif bir rezervasyonun ya da oturumun var.');
  const tables = masalariHesapla(t);
  for (const id of tableIds) {
    const tb = tables.find((x) => x.id === id);
    if (tb.durum !== 'bos') throw hata(409, `${id} masası boş değil.`);
  }
  if (masasizGiris) {
    mevcut.durum = 'bitti'; // puan/istatistik etkisi yok
    mevcut.bitisZamani = t;
  }
  const s = yeniOturum({
    userId: user.id,
    tableId: tableIds[0],
    grupMasalari: tableIds.slice(1),
    durum: 'rezerve',
    rezervasyonZamani: t,
    sonGecerlilik: t + sv.onceden * DK,
  });
  return s;
}

export function rezervasyonIptal(user, id) {
  const s = db.sessions.find((x) => x.id === id);
  if (!s) throw hata(404, 'Rezervasyon bulunamadı.');
  if (s.userId !== user.id) throw hata(403, 'Bu rezervasyon sana ait değil.');
  if (s.durum !== 'rezerve' && s.durum !== 'iceride') throw hata(409, 'Sadece henüz oturulmamış rezervasyon iptal edilebilir.');
  s.durum = 'bitti';
  s.bitisZamani = now();
}

export function konumDogrula(lat, lng) {
  if (process.env.SIMULATE_LOCATION === '1') return true;
  const la = Number(lat);
  const ln = Number(lng);
  if (lat == null || lng == null || !Number.isFinite(la) || !Number.isFinite(ln)) return false;
  return haversineM({ lat: la, lng: ln }, KUTUPHANE_KONUM) <= KONUM_YARICAP_M;
}

// → { session, yeni: boolean } ; öneriler server.js'te eklenir
export function kapiGiris(user, { lat, lng } = {}) {
  const t = now();
  if (!konumDogrula(lat, lng)) throw hata(403, 'Konum doğrulanamadı: kapı QR\'ını kütüphanenin içinden okutmalısın.');
  yasakKontrol(user);
  const s = aktifOturum(user.id);
  if (s) {
    if (s.durum === 'rezerve') {
      s.durum = 'iceride';
      s.sonGecerlilik = t + MASA_QR_SURE_DK * DK;
    }
    return s; // iceride/oturuyor/molada/cikti: değişiklik yok
  }
  return yeniOturum({ userId: user.id, tableId: null, durum: 'iceride', sonGecerlilik: t + MASA_QR_SURE_DK * DK });
}

function dondur(s, t) {
  s.durum = 'oturuyor';
  s.molaTuru = null;
  s.molaBitis = null;
  s.sonGecerlilik = null;
  s.halaRef = t;
  s.halaBuradaSoruldu = null;
  s.supheli = false;
  s.hatirlatma = false;
  s.asimCezaSayisi = 0;
  s.molaTolerans = null;
}

export function masaOkut(user, tableId) {
  const t = now();
  if (!tableId || typeof tableId !== 'string') throw hata(400, 'tableId gerekli.');
  if (!masa(tableId)) throw hata(404, `${tableId} adlı masa bulunamadı.`);
  const s = aktifOturum(user.id);
  // Moladan / çıkıştan dönüş de masa QR'ıdır: aynı akışa yönlendir.
  if (s && (s.durum === 'molada' || s.durum === 'cikti')) return donus(user, tableId);
  if (!s || s.durum === 'rezerve') throw hata(409, 'Önce kapı QR\'ını okut.');
  if (s.durum === 'oturuyor') {
    if (masalari(s).includes(tableId)) return s;
    throw hata(409, `Zaten ${s.tableId} masasında oturuyorsun.`);
  }
  // iceride
  yasakKontrol(user);
  if (s.tableId) {
    if (!masalari(s).includes(tableId)) throw hata(409, `Senin rezervasyonun ${s.tableId} masasında; ${tableId} değil.`);
    if (tableId !== s.tableId && s.grupMasalari.includes(tableId)) {
      // grup sahibi grubun başka masasına oturabilir: ana masa olarak takas et
      s.grupMasalari = [s.tableId, ...s.grupMasalari.filter((x) => x !== tableId)];
      s.tableId = tableId;
    }
  } else {
    const tb = masalariHesapla(t).find((x) => x.id === tableId);
    if (tb.durum !== 'bos') throw hata(409, `${tableId} masası boş değil.`);
    s.tableId = tableId;
  }
  s.durum = 'oturuyor';
  s.oturmaBaslangic = t;
  s.oturumBitis = t + seviyeBilgi(user).maksOturumSaat * SAAT;
  s.sonGecerlilik = null;
  s.halaRef = t;
  s.halaBuradaSoruldu = null;
  return s;
}

export function cikisOkut(user, tur) {
  const t = now();
  if (!['yemek', 'ihtiyac', 'cikis'].includes(tur)) throw hata(400, 'tur "yemek", "ihtiyac" veya "cikis" olmalı.');
  const s = aktifOturum(user.id);
  if (!s || s.durum !== 'oturuyor') throw hata(409, 'Çıkış için önce masanda oturuyor olmalısın.');
  if (tur === 'cikis') {
    s.durum = 'cikti';
    s.sonGecerlilik = t + CIKIS_DONUS_DK * DK;
    return s;
  }
  const m = MOLA[tur];
  const son = user.molaGecmisi.filter((x) => x.tur === tur && x.zaman > t - m.aralik * DK).sort((a, b) => b.zaman - a.zaman)[0];
  if (son) {
    throw hata(409, `${m.ad} molası ${m.aralikAd} 1 kez alınabilir. Bir sonraki ${m.ad.toLocaleLowerCase('tr')} molası en erken ${saat(son.zaman + m.aralik * DK)}.`);
  }
  user.molaGecmisi.push({ tur, zaman: t });
  s.durum = 'molada';
  s.molaTuru = tur;
  s.molaBitis = t + m.sure * DK;
  s.sonGecerlilik = null;
  s.hatirlatma = false;
  s.asimCezaSayisi = 0;
  s.molaTolerans = null;
  return s;
}

export function donus(user, tableId) {
  const t = now();
  if (!tableId || typeof tableId !== 'string') throw hata(400, 'tableId gerekli.');
  const s = aktifOturum(user.id);
  if (!s || (s.durum !== 'molada' && s.durum !== 'cikti')) throw hata(409, 'Dönüş için molada ya da çıkış yapmış olmalısın.');
  if (!masalari(s).includes(tableId)) throw hata(409, `Bu senin masan değil; masan ${s.tableId}.`);
  dondur(s, t);
  return s;
}

export function uzat(user, tur) {
  const t = now();
  const s = aktifOturum(user.id);
  if (tur === 'mola') {
    if (!s || s.durum !== 'molada') throw hata(409, 'Uzatılacak bir molan yok.');
    if (t > s.molaBitis) puanDegistir(user, PUAN.UZATMA_ASIM_SONRASI, t, s);
    s.molaBitis += MOLA_UZATMA_DK * DK;
    s.asimCezaSayisi = 0;
    s.uzatildi = true;
  } else if (tur === 'oturum') {
    if (!s || s.durum !== 'oturuyor') throw hata(409, 'Uzatılacak aktif bir oturumun yok.');
    if (t > s.oturumBitis) puanDegistir(user, PUAN.UZATMA_ASIM_SONRASI, t, s);
    s.oturumBitis += OTURUM_UZATMA_DK * DK;
    s.oturumBitisBildirildi = false;
    s.uzatildi = true;
  } else {
    throw hata(400, 'tur "mola" veya "oturum" olmalı.');
  }
  return s;
}

export function halaBurada(user) {
  const s = aktifOturum(user.id);
  if (!s || s.durum !== 'oturuyor') throw hata(409, 'Masada oturan aktif bir oturumun yok.');
  s.halaBuradaSoruldu = null;
  s.supheli = false;
  s.halaRef = now();
  return s;
}

// Doğrulama (analizden önce): → { hedefOturum, hedefMasa }
export function sikayetOnKontrol(user, tableId, metin) {
  if (!tableId || typeof tableId !== 'string') throw hata(400, 'tableId gerekli.');
  if (typeof metin !== 'string' || !metin.trim()) throw hata(400, 'Şikâyet metni boş olamaz.');
  const hedefMasa = masa(tableId);
  if (!hedefMasa) throw hata(404, `${tableId} adlı masa bulunamadı.`);
  yasakKontrol(user);
  const benim = aktifOturum(user.id);
  if (!benim || benim.durum !== 'oturuyor') throw hata(403, 'Sadece masasında oturanlar şikâyet edebilir.');
  if (masalari(benim).includes(tableId)) throw hata(400, 'Kendi masanı şikâyet edemezsin.');
  const hedefOturum = masadakiOturum(tableId);
  if (!hedefOturum || hedefOturum.durum !== 'oturuyor') throw hata(409, `${tableId} masasında şu an oturan kimse yok.`);
  const d = Math.min(...masalari(benim).map((id) => mesafe(masa(id), hedefMasa)));
  if (d > SIKAYET_MESAFE) throw hata(403, 'Sadece yakınındaki (en fazla 2 masa ötedeki) masaları şikâyet edebilirsin.');
  return { hedefOturum, hedefMasa };
}

export function sikayetKaydet(user, { hedefOturum, hedefMasa }, metin, analiz) {
  const t = now();
  db.complaints.push({
    id: `c${++db.sayac.c}`,
    sikayetciId: user.id,
    tableId: hedefMasa.id,
    hedefUserId: hedefOturum.userId,
    metin,
    analiz,
    zaman: t,
    asilsiz: false,
  });
  const pencereBas = t - SIKAYET_PENCERE_DK * DK;
  const sikayetciler = new Set(
    db.complaints
      .filter((c) => c.tableId === hedefMasa.id && c.hedefUserId === hedefOturum.userId && !c.asilsiz && c.zaman >= pencereBas)
      .map((c) => c.sikayetciId),
  );
  const p = (db.sikayetPencere[hedefMasa.id] ||= { uyari: null, kontrol: null });
  const pencereDolu = (z) => z != null && z >= pencereBas;
  if (sikayetciler.size >= SIKAYET_UYARI_ESIK && !pencereDolu(p.uyari)) {
    p.uyari = t;
    puanDegistir(kullanici(hedefOturum.userId), PUAN.GURULTU_UYARI, t, hedefOturum);
    bildirimEkle({
      userId: hedefOturum.userId, tur: 'gurultu_uyari', tableId: hedefMasa.id, zaman: t,
      mesaj: `Yakındaki masalardan ${hedefMasa.id} masan için rahatsızlık bildirimi geldi (${analiz.ozet}). Lütfen çevrendekileri rahatsız etme (${PUAN.GURULTU_UYARI} puan).`,
    });
  }
  if (sikayetciler.size >= SIKAYET_KONTROL_ESIK && !pencereDolu(p.kontrol)) {
    p.kontrol = t;
    bildirimEkle({ rol: 'gorevli', tur: 'kontrol', tableId: hedefMasa.id, sessionId: hedefOturum.id, zaman: t, mesaj: `${hedefMasa.id} masasına kontrole git: ${analiz.ozet}` });
  }
}

export function gorevliCoz(id, aksiyon) {
  const t = now();
  if (!['kontrol_edildi', 'masa_bosalt', 'asilsiz'].includes(aksiyon)) {
    throw hata(400, 'aksiyon "kontrol_edildi", "masa_bosalt" veya "asilsiz" olmalı.');
  }
  const n = db.notifications.find((x) => x.id === id && x.rol === 'gorevli');
  if (!n) throw hata(404, 'Görevli bildirimi bulunamadı.');
  if (n.cozuldu) throw hata(409, 'Bu bildirim zaten çözüldü.');
  if (aksiyon === 'masa_bosalt') {
    if (!n.tableId) throw hata(400, 'Bu bildirim bir masaya bağlı değil.');
    const s = masadakiOturum(n.tableId);
    // Sadece bildirimin ait olduğu oturum hâlâ o masadaysa boşalt (sonradan oturan masum kişiyi cezalandırma)
    if (s && (!n.sessionId || n.sessionId === s.id)) {
      puanDegistir(kullanici(s.userId), PUAN.GOREVLI_MUDAHALE, t, s);
      bitir(s, t, { otomatik: true });
      bildirimEkle({ userId: s.userId, tur: 'bilgi', tableId: n.tableId, zaman: t, mesaj: `Görevli ${n.tableId} masanı boşalttı (${PUAN.GOREVLI_MUDAHALE} puan).` });
    }
  } else if (aksiyon === 'asilsiz') {
    if (!n.tableId) throw hata(400, 'Bu bildirim bir masaya bağlı değil.');
    const bas = Math.min(n.zaman, t) - SIKAYET_PENCERE_DK * DK;
    const ilgili = db.complaints.filter((c) => c.tableId === n.tableId && !c.asilsiz && c.zaman >= bas);
    const cezali = new Set();
    for (const c of ilgili) {
      c.asilsiz = true;
      if (cezali.has(c.sikayetciId)) continue;
      cezali.add(c.sikayetciId);
      puanDegistir(kullanici(c.sikayetciId), PUAN.ASILSIZ_SIKAYET, t, aktifOturum(c.sikayetciId));
      bildirimEkle({ userId: c.sikayetciId, tur: 'bilgi', tableId: n.tableId, zaman: t, mesaj: `Görevli ${n.tableId} masası için yaptığın şikâyeti asılsız buldu (${PUAN.ASILSIZ_SIKAYET} puan).` });
    }
  }
  n.cozuldu = true;
  n.okundu = true;
}
