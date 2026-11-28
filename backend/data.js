// Örnek veri + bellek içi durum (A Blok, 40 masa). Sunucu yeniden başlarsa / reset olursa buraya döner.
// Tüm seed zamanları başlangıçtaki now()'a göre görelidir.
import { now } from './clock.js';

const DK = 60_000;
const SAAT = 60 * DK;

// 8 sütun × 5 satır. id = A-(r*8+c+1); x = 8+c*12; y = 10+r*19
function masalariUret() {
  const tables = [];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 8; c++) {
      let pencereYonu = null;
      if (c === 0) pencereYonu = 'bati';
      else if (c === 7) pencereYonu = 'dogu';
      else if (r === 0) pencereYonu = 'kuzey';
      const camKenari = pencereYonu !== null;
      tables.push({
        id: `A-${r * 8 + c + 1}`,
        kat: 1,
        x: 8 + c * 12,
        y: 10 + r * 19,
        priz: c % 2 === 0 || (camKenari && (r + c) % 2 === 0),
        camKenari,
        pencereYonu,
        bolge: r <= 1 && c <= 3 ? 'sessiz' : 'normal',
        cephe: pencereYonu || 'ic',
        sessizBolge: r <= 1 && c <= 3,
      });
    }
  }
  return tables;
}

const KULLANICILAR = [
  { id: 'u1', ad: 'Ahmet Kaan T.', guvenSkoru: 100 },
  { id: 'u2', ad: 'Mehmet Kaya', guvenSkoru: 100 },
  { id: 'u3', ad: 'Zeynep Demir', guvenSkoru: 100 },
  { id: 'u4', ad: 'Can Öztürk', guvenSkoru: 65 },
  { id: 'u5', ad: 'Burak Arslan', guvenSkoru: 82 },
  { id: 'u6', ad: 'Elif Şahin', guvenSkoru: 45 },
  { id: 'u7', ad: 'Selin Aydın', guvenSkoru: 100 },
  { id: 'u8', ad: 'Misafir Jüri', guvenSkoru: 100 },
];

// Gizli arka plan kullanıcıları: /api/users'ta dönmez, giriş yapılamaz.
const GIZLI = [
  'Deniz Koç', 'Ece Polat', 'Mert Yücel', 'Ozan Kılıç', 'Derya Aksoy', 'Kaan Erdem', 'Melis Tunç',
  'Emre Bulut', 'İrem Ateş', 'Onur Çelik', 'Gizem Kara', 'Barış Uslu', 'Sude Er', 'Tolga Şen',
];

export const db = {
  tables: [],
  users: [],
  sessions: [],
  notifications: [],
  sikayetGruplari: [],
  konumMod: 'salonda',
  stats: { kurtarilanMasaSaat: 0, yananRezervasyon: 0, otomatikBosaltma: 0 },
  sayac: { s: 0, n: 0, g: 0 },
};

export function yeniId(tur) {
  db.sayac[tur] += 1;
  return `${tur}${db.sayac[tur]}`;
}

export function bildirimEkle({ userId = null, rol, tur, mesaj, tableId = null, sessionId = null, groupId = null, zaman }) {
  const n = {
    id: yeniId('n'),
    userId,
    rol: rol || (userId ? 'ogrenci' : 'gorevli'),
    tur,
    mesaj,
    zaman: zaman ?? now(),
    okundu: false,
    tableId,
    cozuldu: false,
    sessionId, // iç alanlar (API'de dönmez)
    groupId,
  };
  db.notifications.push(n);
  return n;
}

export function yeniOturum(alanlar) {
  const s = {
    id: yeniId('s'),
    userId: null,
    tableId: null,
    durum: 'rezerve',
    tur: 'anlik', // anlik | onceden | rezervasyonsuz
    rezervasyonZamani: null,
    baslangic: null,
    sureSaat: 2,
    kapiZamani: null,
    sonGecerlilik: null,
    molaTuru: null,
    molaBitis: null,
    oturumBitis: null,
    grupMasalari: [],
    halaBuradaSoruldu: null,
    uzatildi: false,
    yemekMolasiKullanildi: false,
    sonrakiIhtiyacMolasi: null,
    // --- iç alanlar (API'de dönmez) ---
    oturmaBaslangic: null,
    hatirlatma: false,
    molaUzatildi: false,
    sorunVar: false,
    bitisZamani: null,
    ...alanlar,
  };
  db.sessions.push(s);
  return s;
}

function oturan(userId, tableId, t, oncekiDk = 30, sureSaat = 3) {
  const bas = t - oncekiDk * DK;
  return yeniOturum({
    userId, tableId, durum: 'oturuyor', tur: 'anlik', sureSaat,
    rezervasyonZamani: bas - 5 * DK, baslangic: bas - 5 * DK, kapiZamani: bas - 3 * DK,
    oturmaBaslangic: bas, oturumBitis: bas - 5 * DK + sureSaat * SAAT,
  });
}

function molada(userId, tableId, t, { tur, molaBitisDk, oturumOnceDk = 90 }) {
  const bas = t - oturumOnceDk * DK;
  return yeniOturum({
    userId, tableId, durum: 'molada', tur: 'anlik', sureSaat: 3,
    rezervasyonZamani: bas - 5 * DK, baslangic: bas - 5 * DK, kapiZamani: bas - 3 * DK,
    oturmaBaslangic: bas, oturumBitis: bas - 5 * DK + 3 * SAAT,
    molaTuru: tur, molaBitis: t + molaBitisDk * DK,
    yemekMolasiKullanildi: tur === 'yemek',
    sonrakiIhtiyacMolasi: tur === 'ihtiyac' ? t + molaBitisDk * DK - 15 * DK + 60 * DK : null,
  });
}

export function resetData() {
  const t = now();
  db.tables = masalariUret();
  const gecmis = {
    u4: [{ zaman: t - 26 * SAAT, degisim: -10, sebep: 'Doğrulanmış şikâyet', skor: 75 }, { zaman: t - 50 * SAAT, degisim: -5, sebep: 'Mola aşımı', skor: 65 }, { zaman: t - 30 * SAAT, degisim: -10, sebep: 'Doğrulanmış şikâyet', skor: 65 }],
    u5: [{ zaman: t - 20 * SAAT, degisim: 2, sebep: 'Sorunsuz oturum', skor: 82 }],
    u6: [{ zaman: t - 24 * SAAT, degisim: -5, sebep: 'Rezervasyona gelmedi', skor: 45 }, { zaman: t - 48 * SAAT, degisim: -10, sebep: 'Doğrulanmış şikâyet', skor: 50 }],
  };
  gecmis.u4 = [{ zaman: t - 26 * SAAT, degisim: -5, sebep: 'Mola aşımı', skor: 65 }, { zaman: t - 50 * SAAT, degisim: -10, sebep: 'Doğrulanmış şikâyet', skor: 70 }];
  db.users = [
    ...KULLANICILAR.map((u) => ({ ...u, cezaBitis: null, gizli: false, puanGecmisi: gecmis[u.id] || [], oncedenGunu: null })),
    ...GIZLI.map((ad, i) => ({ id: `x${i + 1}`, ad, guvenSkoru: 90, cezaBitis: null, gizli: true, puanGecmisi: [], oncedenGunu: null })),
  ];
  db.sessions = [];
  db.notifications = [];
  db.sikayetGruplari = [];
  db.konumMod = 'salonda';
  db.stats = { kurtarilanMasaSaat: 0, yananRezervasyon: 0, otomatikBosaltma: 0 };
  db.sayac = { s: 0, n: 0, g: 0 };

  // --- Şikâyet demosu: hedef u5 (A-18); şikâyetçi adayları u2 (A-19), u3 (A-26), u7 (A-27) — hepsi 100 puan. 4. kişi: u1 / u8 ---
  oturan('u5', 'A-18', t, 40);
  oturan('u2', 'A-19', t, 35);
  oturan('u3', 'A-26', t, 30);
  oturan('u7', 'A-27', t, 25);
  oturan('u4', 'A-20', t, 50);
  molada('u6', 'A-12', t, { tur: 'yemek', molaBitisDk: 40 });

  // --- Gizli arka plan (≈%47 dolu) ---
  [['x1', 'A-3', 60], ['x2', 'A-6', 45], ['x3', 'A-9', 20], ['x4', 'A-14', 75], ['x5', 'A-22', 15],
    ['x6', 'A-30', 55], ['x7', 'A-33', 35], ['x8', 'A-37', 25], ['x9', 'A-39', 65]].forEach(([u, m, dk]) => oturan(u, m, t, dk));
  molada('x10', 'A-24', t, { tur: 'yemek', molaBitisDk: 25 });
  molada('x11', 'A-35', t, { tur: 'ihtiyac', molaBitisDk: 8 });
  yeniOturum({ userId: 'x12', tableId: 'A-29', durum: 'rezerve', tur: 'anlik', sureSaat: 2, rezervasyonZamani: t - 5 * DK, baslangic: t - 5 * DK, sonGecerlilik: t + 15 * DK, oturumBitis: t - 5 * DK + 2 * SAAT });
  yeniOturum({ userId: 'x13', tableId: 'A-16', durum: 'rezerve', tur: 'onceden', sureSaat: 2, rezervasyonZamani: t - 60 * DK, baslangic: t + 30 * DK, sonGecerlilik: t + 50 * DK, oturumBitis: t + 30 * DK + 2 * SAAT });
}

resetData();
