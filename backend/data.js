// Örnek veri + bellek içi durum (A Blok: 6 masa × 4 koltuk = 24 koltuk). Sunucu yeniden başlarsa / reset olursa buraya döner.
// Tüm seed zamanları başlangıçtaki now()'a göre görelidir.
import { now } from './clock.js';

const DK = 60_000;
const SAAT = 60 * DK;

// A Blok salon düzeni (14:05): eski 8×5 ızgaradan 3. ve 6. sütun ile 3. satır koridor oldu.
// Kalan 6 adet 2×2 blok = 6 masa × 4 koltuk = 24 koltuk. Rezervasyon KOLTUK bazında; koltuk id'si "1-A" … "6-D".
//        Kuzey pencere
//   [Masa 1]  koridor  [Masa 2]  koridor  [Masa 3]
//   ────────────── orta koridor ──────────────
//   [Masa 4]  koridor  [Masa 5]  koridor  [Masa 6]
//                    Giriş
// Batı pencere solda (Masa 1, 4), Doğu pencere sağda (Masa 3, 6). Sessiz bölge: Masa 1 ve 2.
// Koltuk harfleri: A sol üst, B sağ üst, C sol alt, D sağ alt. Özellikler eski ızgaradaki konumdan devralınır.
const MASA_MERKEZ_X = [17, 50, 83];
const MASA_MERKEZ_Y = [26, 74];
const KOLTUK_DX = 6; // masa merkezinden yatay
const KOLTUK_DY = 12; // masa merkezinden dikey (koltuklar masanın üstünde/altında)
function masalariUret() {
  const tables = [];
  for (let mr = 0; mr < 2; mr++) {
    for (let mc = 0; mc < 3; mc++) {
      const masaNo = mr * 3 + mc + 1;
      'ABCD'.split('').forEach((harf, i) => {
        const ic = i % 2; // 0 sol, 1 sağ
        const ir = i < 2 ? 0 : 1; // 0 üst, 1 alt
        const c = mc * 3 + ic; // eski ızgara sütunu (0,1 | 3,4 | 6,7)
        const r = mr * 3 + ir; // eski ızgara satırı (0,1 | 3,4)
        let pencereYonu = null;
        if (c === 0) pencereYonu = 'bati';
        else if (c === 7) pencereYonu = 'dogu';
        else if (r === 0) pencereYonu = 'kuzey';
        const sessiz = masaNo === 1 || masaNo === 2;
        tables.push({
          id: `${masaNo}-${harf}`,
          masaNo,
          koltuk: harf,
          kat: 1,
          x: MASA_MERKEZ_X[mc] + (ic ? KOLTUK_DX : -KOLTUK_DX),
          y: MASA_MERKEZ_Y[mr] + (ir ? KOLTUK_DY : -KOLTUK_DY),
          priz: harf === 'A' || harf === 'D', // her masada 2 prizli koltuk
          camKenari: pencereYonu !== null,
          pencereYonu,
          bolge: sessiz ? 'sessiz' : 'normal',
          cephe: pencereYonu || 'ic',
          sessizBolge: sessiz,
        });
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

  // --- Şikâyet demosu: hedef u5 (5-A); şikâyetçi adayları u2 (5-B), u3 (5-C), u7 (4-B) — hepsi 100 puan. 4. kişi: u1 / u8 ---
  oturan('u5', '5-A', t, 40);
  oturan('u2', '5-B', t, 35);
  oturan('u3', '5-C', t, 30);
  oturan('u7', '4-B', t, 25);
  oturan('u4', '6-A', t, 50);
  molada('u6', '2-C', t, { tur: 'yemek', molaBitisDk: 40 });

  // --- Gizli arka plan (14/24 dolu ≈ %58). Masa 3 tamamen boş: grup (2–4 kişi) demosu için. ---
  [['x1', '1-A', 60], ['x2', '2-A', 45], ['x3', '4-A', 20], ['x4', '6-B', 75], ['x5', '6-D', 15]]
    .forEach(([u, m, dk]) => oturan(u, m, t, dk));
  molada('x10', '5-D', t, { tur: 'yemek', molaBitisDk: 25 });
  yeniOturum({ userId: 'x12', tableId: '4-C', durum: 'rezerve', tur: 'anlik', sureSaat: 2, rezervasyonZamani: t - 5 * DK, baslangic: t - 5 * DK, sonGecerlilik: t + 15 * DK, oturumBitis: t - 5 * DK + 2 * SAAT });
  yeniOturum({ userId: 'x13', tableId: '1-D', durum: 'rezerve', tur: 'onceden', sureSaat: 2, rezervasyonZamani: t - 60 * DK, baslangic: t + 30 * DK, sonGecerlilik: t + 50 * DK, oturumBitis: t + 30 * DK + 2 * SAAT });
}

resetData();
