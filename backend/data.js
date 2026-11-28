// Örnek veri + bellek içi durum. Sunucu yeniden başlarsa / reset olursa buraya döner.
// Tüm seed zamanları başlangıçtaki now()'a göre görelidir.
import { now } from './clock.js';

const DK = 60_000;
const SAAT = 60 * DK;

// Masa yerleşim şablonu (her kat için aynı iskelet; x,y 0–100 yüzde).
// Kapı: 1. kat alt kenar ortası (50,100).
const SABLON = [
  { n: 1, x: 28, y: 12, cephe: 'kuzey', camKenari: true },
  { n: 2, x: 50, y: 12, cephe: 'kuzey', camKenari: true },
  { n: 3, x: 72, y: 12, cephe: 'kuzey', camKenari: true },
  { n: 4, x: 90, y: 30, cephe: 'dogu', camKenari: true },
  { n: 5, x: 90, y: 50, cephe: 'dogu', camKenari: true },
  { n: 6, x: 90, y: 70, cephe: 'dogu', camKenari: true },
  { n: 7, x: 55, y: 38, cephe: 'ic', camKenari: false },
  { n: 8, x: 68, y: 40, cephe: 'ic', camKenari: false },
  { n: 9, x: 68, y: 58, cephe: 'ic', camKenari: false },
  { n: 10, x: 10, y: 30, cephe: 'bati', camKenari: true },
  { n: 11, x: 10, y: 50, cephe: 'bati', camKenari: true },
  { n: 12, x: 10, y: 70, cephe: 'bati', camKenari: true },
  { n: 13, x: 30, y: 38, cephe: 'ic', camKenari: false },
  { n: 14, x: 30, y: 56, cephe: 'ic', camKenari: false },
  { n: 15, x: 75, y: 86, cephe: 'guney', camKenari: true },
];

const KAT = {
  1: { harf: 'A', priz: [1, 2, 3, 5, 7, 9, 13, 14], sessiz: [10, 11, 12, 13, 14] },
  2: { harf: 'B', priz: [2, 4, 5, 6, 8, 10, 12, 14], sessiz: [4, 5, 6, 8, 9] },
};

function masalariUret() {
  const tables = [];
  for (const kat of [1, 2]) {
    const k = KAT[kat];
    for (const m of SABLON) {
      tables.push({
        id: `${k.harf}-${m.n}`,
        kat,
        x: m.x,
        y: m.y,
        priz: k.priz.includes(m.n),
        camKenari: m.camKenari,
        cephe: m.cephe,
        sessizBolge: k.sessiz.includes(m.n),
      });
    }
  }
  return tables;
}

// Görünen örnek kullanıcılar (demo senaryosu bu isimlere göre yazılıyor).
const KULLANICILAR = [
  { id: 'u1', ad: 'Ayşe Yılmaz', guvenSkoru: 100 },
  { id: 'u2', ad: 'Mehmet Kaya', guvenSkoru: 92 },
  { id: 'u3', ad: 'Zeynep Demir', guvenSkoru: 88 },
  { id: 'u4', ad: 'Can Öztürk', guvenSkoru: 95 },
  { id: 'u5', ad: 'Burak Arslan', guvenSkoru: 82 },
  { id: 'u6', ad: 'Elif Şahin', guvenSkoru: 95 },
  { id: 'u7', ad: 'Selin Aydın', guvenSkoru: 85 },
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
  complaints: [],
  // tableId -> { uyari: ms|null, kontrol: ms|null } (şikâyet penceresi başına bir kez)
  sikayetPencere: {},
  stats: { kurtarilanMasaSaat: 0, yananRezervasyon: 0, otomatikBosaltma: 0 },
  sayac: { s: 0, n: 0, c: 0 },
};

export function yeniId(tur) {
  db.sayac[tur] += 1;
  return `${tur}${db.sayac[tur]}`;
}

export function bildirimEkle({ userId = null, rol = 'ogrenci', tur, mesaj, tableId = null, sessionId = null, zaman }) {
  const n = {
    id: yeniId('n'),
    userId,
    rol,
    tur,
    mesaj,
    zaman: zaman ?? now(),
    okundu: false,
    tableId,
    cozuldu: false,
    sessionId, // iç alan (API'de dönmez): görevli "masa_bosalt" doğru oturumu hedeflesin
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
    rezervasyonZamani: null,
    sonGecerlilik: null,
    molaTuru: null,
    molaBitis: null,
    oturumBitis: null,
    grupMasalari: [],
    halaBuradaSoruldu: null,
    uzatildi: false,
    // --- iç alanlar (API'de dönmez) ---
    oturmaBaslangic: null, // masaya oturduğu an (sorunsuz +2 için)
    halaRef: null, // son "hâlâ burada" referansı (oturma / cevap / dönüş)
    supheli: false,
    hatirlatma: false, // mola hatırlatması gönderildi mi
    asimCezaSayisi: 0, // mevcut molaBitis'ten beri uygulanan aşım cezası sayısı
    molaTolerans: null, // dk; null → rules.MOLA_ASIM_TOLERANS_DK (seed'de demo için uzatılabilir)
    oturumBitisBildirildi: false,
    cezaAldi: false,
    bitisZamani: null,
    ...alanlar,
  };
  db.sessions.push(s);
  return s;
}

function oturan(userId, tableId, t, baslangicOnce = 0) {
  const bas = t - baslangicOnce * DK;
  return yeniOturum({
    userId,
    tableId,
    durum: 'oturuyor',
    oturmaBaslangic: bas,
    oturumBitis: bas + 3 * SAAT,
    halaRef: t,
  });
}

export function resetData() {
  const t = now();
  db.tables = masalariUret();
  db.users = [
    ...KULLANICILAR.map((u) => ({ ...u, cezaBitis: null, gizli: false, molaGecmisi: [] })),
    ...GIZLI.map((ad, i) => ({
      id: `x${i + 1}`,
      ad,
      guvenSkoru: 90,
      cezaBitis: null,
      gizli: true,
      molaGecmisi: [],
    })),
  ];
  db.sessions = [];
  db.notifications = [];
  db.complaints = [];
  db.sikayetPencere = {};
  db.stats = { kurtarilanMasaSaat: 0, yananRezervasyon: 0, otomatikBosaltma: 0 };
  db.sayac = { s: 0, n: 0, c: 0 };

  // --- Görünen cast ---
  oturan('u2', 'A-7', t);
  oturan('u3', 'A-9', t);
  oturan('u4', 'A-3', t);
  oturan('u5', 'A-8', t); // gürültücü

  // u6 Elif: A-12'de yemek molasında, mola 5 dk önce aşılmış (−5 zaten uygulandı)
  const u6 = db.users.find((u) => u.id === 'u6');
  u6.molaGecmisi.push({ tur: 'yemek', zaman: t - 65 * DK });
  yeniOturum({
    userId: 'u6',
    tableId: 'A-12',
    durum: 'molada',
    oturmaBaslangic: t - 120 * DK,
    oturumBitis: t + 60 * DK,
    halaRef: t - 65 * DK,
    molaTuru: 'yemek',
    molaBitis: t - 5 * DK,
    hatirlatma: true,
    asimCezaSayisi: 1,
    molaTolerans: 40, // demo: başlangıçta eşyalı boş, ~+35 dk'da boşalır
    cezaAldi: true,
  });
  bildirimEkle({ userId: 'u6', tur: 'mola_hatirlatma', mesaj: 'Molanın bitmesine 5 dk kaldı. A-12 masana dönmeyi unutma.', tableId: 'A-12', zaman: t - 10 * DK });
  bildirimEkle({ userId: 'u6', tur: 'mola_asim', mesaj: 'Mola süren aşıldı (−5 puan). Molanı uzatabilir ya da masana dönebilirsin; dönmezsen masan boşaltılır.', tableId: 'A-12', zaman: t - 5 * DK });

  // u7 Selin: B-4'te şüpheli (hâlâ burada sorusu 20 dk önce soruldu, cevap yok)
  const u7s = yeniOturum({
    userId: 'u7',
    tableId: 'B-4',
    durum: 'oturuyor',
    oturmaBaslangic: t - 110 * DK,
    oturumBitis: t + 70 * DK,
    halaRef: t - 110 * DK,
    halaBuradaSoruldu: t - 20 * DK,
    supheli: true,
  });
  bildirimEkle({ userId: 'u7', tur: 'hala_burada', mesaj: 'Hâlâ burada mısın? 15 dk içinde "Hâlâ buradayım" demezsen masan şüpheli işaretlenir.', tableId: 'B-4', zaman: t - 20 * DK });
  bildirimEkle({ rol: 'gorevli', tur: 'supheli', mesaj: 'B-4 masası şüpheli: "Hâlâ burada mısın?" sorusu 15 dk\'dır cevapsız. Masada eşya var, kimse yok olabilir.', tableId: 'B-4', sessionId: u7s.id, zaman: t - 5 * DK });

  // --- Gizli arka plan oturumları (x1…x14) ---
  oturan('x1', 'A-4', t, 25);
  oturan('x2', 'A-6', t, 40);
  oturan('x3', 'A-10', t, 15);
  // x4: A-11'de yemek molasında (henüz aşmadı)
  db.users.find((u) => u.id === 'x4').molaGecmisi.push({ tur: 'yemek', zaman: t - 35 * DK });
  yeniOturum({
    userId: 'x4', tableId: 'A-11', durum: 'molada', oturmaBaslangic: t - 90 * DK, oturumBitis: t + 90 * DK,
    halaRef: t - 35 * DK, molaTuru: 'yemek', molaBitis: t + 25 * DK,
  });
  // x5: A-15'ten molasız çıktı (eşyalı boş), dönmezse ~+45 dk'da otomatik çıkış
  yeniOturum({
    userId: 'x5', tableId: 'A-15', durum: 'cikti', oturmaBaslangic: t - 70 * DK, oturumBitis: t + 110 * DK,
    halaRef: t - 70 * DK, sonGecerlilik: t + 45 * DK, // demo: ~+45 dk'da otomatik çıkış
  });
  oturan('x6', 'B-1', t, 50);
  oturan('x7', 'B-2', t, 30);
  oturan('x8', 'B-3', t, 10);
  oturan('x9', 'B-6', t, 20);
  // x10: B-7'de ihtiyaç molası 2 dk önce aşılmış (eşyalı boş)
  db.users.find((u) => u.id === 'x10').molaGecmisi.push({ tur: 'ihtiyac', zaman: t - 17 * DK });
  yeniOturum({
    userId: 'x10', tableId: 'B-7', durum: 'molada', oturmaBaslangic: t - 60 * DK, oturumBitis: t + 120 * DK,
    halaRef: t - 17 * DK, molaTuru: 'ihtiyac', molaBitis: t - 2 * DK, hatirlatma: true, asimCezaSayisi: 1, cezaAldi: true,
    molaTolerans: 54, // demo: ~+52 dk'da boşalır
  });
  oturan('x11', 'B-9', t, 45);
  // x12: B-10 rezerve, kapı QR son anı now+25 dk (zaman hızlandırılınca yanar)
  yeniOturum({
    userId: 'x12', tableId: 'B-10', durum: 'rezerve', rezervasyonZamani: t - 5 * DK, sonGecerlilik: t + 25 * DK,
  });
  // x13: B-12 şüpheli (eşyalı boş)
  const x13s = yeniOturum({
    userId: 'x13', tableId: 'B-12', durum: 'oturuyor', oturmaBaslangic: t - 120 * DK, oturumBitis: t + 60 * DK,
    halaRef: t - 113 * DK, halaBuradaSoruldu: t - 23 * DK, supheli: true,
  });
  bildirimEkle({ rol: 'gorevli', tur: 'supheli', mesaj: 'B-12 masası şüpheli: "Hâlâ burada mısın?" sorusu 15 dk\'dır cevapsız. Masada eşya var, kimse yok olabilir.', tableId: 'B-12', sessionId: x13s.id, zaman: t - 8 * DK });
  oturan('x14', 'B-13', t, 35);
}

resetData();
