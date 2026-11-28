// node --test backend/ai.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendTables, analyzeComplaint } from './ai.js';
import { rankTables } from './ranking.js';
import { ALANLAR, BOS_FILTRE, toQuery, parseQuery } from './filters.js';

// Canlı mod için anahtarı yakala (varsa backend/.env), sonra yedek testleri için ortamdan sil.
try { process.loadEnvFile(new URL('./.env', import.meta.url)); } catch {}
const CANLI_ANAHTAR = process.env.GEMINI_API_KEY || null;
delete process.env.GEMINI_API_KEY;

const gercekFetch = globalThis.fetch;
function anahtarsiz() { delete process.env.GEMINI_API_KEY; globalThis.fetch = gercekFetch; }

// ---------------------------------------------------------------------------
// Örnek veri: 2 kat × 15 masa (CONTRACT.md şekli)
// ---------------------------------------------------------------------------
function masalar() {
  const yerlesim = [
    // batı duvarı (cam kenarı)
    { x: 10, y: 20, cephe: 'bati', camKenari: true },
    { x: 10, y: 35, cephe: 'bati', camKenari: true },
    { x: 10, y: 50, cephe: 'bati', camKenari: true },
    { x: 10, y: 65, cephe: 'bati', camKenari: true },
    // doğu duvarı (cam kenarı)
    { x: 90, y: 20, cephe: 'dogu', camKenari: true },
    { x: 90, y: 35, cephe: 'dogu', camKenari: true },
    { x: 90, y: 50, cephe: 'dogu', camKenari: true },
    { x: 90, y: 65, cephe: 'dogu', camKenari: true },
    // kuzey kenarı (cam kenarı, sessiz bölge)
    { x: 35, y: 8, cephe: 'kuzey', camKenari: true, sessiz: true },
    { x: 50, y: 8, cephe: 'kuzey', camKenari: true, sessiz: true },
    { x: 65, y: 8, cephe: 'kuzey', camKenari: true, sessiz: true },
    // iç masalar
    { x: 35, y: 40, cephe: 'ic', camKenari: false, sessiz: true },
    { x: 50, y: 40, cephe: 'ic', camKenari: false },
    { x: 35, y: 55, cephe: 'ic', camKenari: false },
    { x: 50, y: 55, cephe: 'ic', camKenari: false },
  ];
  const out = [];
  for (const [kat, harf] of [[1, 'A'], [2, 'B']]) {
    yerlesim.forEach((y, i) => {
      out.push({
        id: `${harf}-${i + 1}`, kat, x: y.x, y: y.y,
        priz: i % 2 === 0, camKenari: y.camKenari, cephe: y.cephe, sessizBolge: Boolean(y.sessiz),
        durum: 'bos', gunesli: false,
      });
    });
  }
  return out;
}

function gunesli(t, saat) {
  if (!t.camKenari) return false;
  if (t.cephe === 'dogu') return saat >= 7 && saat <= 11;
  if (t.cephe === 'bati') return saat >= 13 && saat <= 18;
  if (t.cephe === 'guney') return saat >= 10 && saat <= 15;
  return false;
}

const SAAT_14 = new Date(2026, 10, 28, 14, 0, 0).getTime();
const SAAT_9 = new Date(2026, 10, 28, 9, 0, 0).getTime();

function mesafe(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

function sekilKontrol(r, n = 1) {
  assert.ok(r && typeof r === 'object');
  assert.deepEqual(Object.keys(r.filtre).sort(), [...ALANLAR].sort());
  assert.equal(typeof r.query, 'string');
  assert.equal(r.query, toQuery(r.filtre));
  assert.ok(Array.isArray(r.gevsetildi));
  assert.equal(typeof r.neden, 'string');
  assert.ok(r.neden.length > 0 && r.neden.length <= 220, `neden uzunluğu ${r.neden.length}`);
  assert.ok(Array.isArray(r.oneriler));
  assert.ok(r.oneriler.length <= 3);
  for (const o of r.oneriler) {
    assert.equal(o.tableIds.length, n);
    assert.ok(Number.isInteger(o.puan) && o.puan >= 0 && o.puan <= 100, `puan ${o.puan}`);
    assert.ok(Array.isArray(o.eslesen) && Array.isArray(o.eslesmeyen));
  }
}

function analizKontrol(a) {
  assert.ok(['ses', 'telefon', 'hareket', 'diger'].includes(a.kategori));
  assert.ok([1, 2, 3].includes(a.ciddiyet));
  assert.equal(typeof a.ozet, 'string');
  assert.ok(a.ozet.length > 0 && a.ozet.length <= 100);
}

const llmCevap = (obj) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }), { status: 200 });
const F = (x) => ({ ...BOS_FILTRE, ...x });

// ---------------------------------------------------------------------------
// ranking.js
// ---------------------------------------------------------------------------
test('ranking: tercih eşleşmesi, puan, eslesen/eslesmeyen, deterministik', () => {
  const tables = masalar();
  const filtre = F({ priz: true, sessiz: true, gunesAlmayan: true });
  const r = rankTables({ tables, filtre, now: SAAT_14 });
  assert.deepEqual(r.gevsetildi, []);
  assert.ok(r.oneriler.length >= 1);
  const byId = new Map(tables.map((t) => [t.id, t]));
  for (const o of r.oneriler) {
    const t = byId.get(o.tableIds[0]);
    assert.ok(t.priz && t.sessizBolge && !gunesli(t, 14), t.id);
    assert.equal(o.puan, 100);
    assert.deepEqual(o.eslesen, ['priz', 'sessiz', 'gunesAlmayan']);
    assert.deepEqual(o.eslesmeyen, []);
  }
  assert.deepEqual(rankTables({ tables, filtre, now: SAAT_14 }), r, 'aynı girdi → aynı çıktı');
  // tercih yok → 3 öneri, puan 100
  const bos = rankTables({ tables, filtre: BOS_FILTRE, now: SAAT_14 });
  assert.equal(bos.oneriler.length, 3);
  for (const o of bos.oneriler) assert.equal(o.puan, 100);
});

test('ranking: gevşetme sırası — cam+priz+sessiz yok → camKenari bırakılır', () => {
  // Küçük tablo: hiçbir boş masa cam + priz + sessiz değil
  const tables = [
    { id: 'A-1', kat: 1, x: 10, y: 20, priz: true, camKenari: true, cephe: 'bati', sessizBolge: false, durum: 'bos' },
    { id: 'A-2', kat: 1, x: 35, y: 40, priz: true, camKenari: false, cephe: 'ic', sessizBolge: true, durum: 'bos' },
    { id: 'A-3', kat: 1, x: 50, y: 8, priz: false, camKenari: true, cephe: 'kuzey', sessizBolge: true, durum: 'bos' },
    { id: 'A-4', kat: 1, x: 65, y: 8, priz: true, camKenari: true, cephe: 'kuzey', sessizBolge: true, durum: 'dolu' },
  ];
  const r = rankTables({ tables, filtre: F({ camKenari: true, priz: true, sessiz: true }), now: SAAT_14 });
  assert.deepEqual(r.gevsetildi, ['camKenari']);
  assert.deepEqual(r.oneriler.map((o) => o.tableIds[0]), ['A-2']);
  assert.deepEqual(r.oneriler[0].eslesmeyen, ['camKenari']);
  assert.ok(r.oneriler[0].puan < 100);
  // hiçbir şey uymuyorsa sırayla devam eder
  const r2 = rankTables({ tables: tables.slice(2, 3), filtre: F({ camKenari: false, priz: true, sessiz: false }), now: SAAT_14 });
  assert.deepEqual(r2.gevsetildi, ['camKenari', 'sessiz', 'priz']);
  assert.equal(r2.oneriler.length, 1);
});

test('ranking: kisi>1 aynı kat + yan yana; gevşetme kisi/kat\'ı asla bırakmaz', () => {
  const tables = masalar();
  const byId = new Map(tables.map((t) => [t.id, t]));
  const r = rankTables({ tables, filtre: F({ kisi: 3, kat: 2, priz: true }), now: SAAT_14 });
  assert.ok(r.oneriler.length >= 1);
  const gorulen = new Set();
  for (const o of r.oneriler) {
    assert.equal(o.tableIds.length, 3);
    const m = o.tableIds.map((id) => byId.get(id));
    for (const t of m) { assert.equal(t.kat, 2); assert.ok(!gorulen.has(t.id)); gorulen.add(t.id); }
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(mesafe(m[i], m[j]) <= 35);
  }
  // 2. katta yalnızca 2 boş masa → tercihler gevşese bile öneri yok, kat değişmez
  const az = masalar().map((t) => ({ ...t, durum: t.kat === 2 && t.id !== 'B-1' && t.id !== 'B-2' ? 'dolu' : 'bos' }));
  const r2 = rankTables({ tables: az, filtre: F({ kisi: 3, kat: 2, camKenari: true }), now: SAAT_14 });
  assert.deepEqual(r2.oneriler, []);
  // imkânsız tercih ama yeterli boş masa → tercihler gevşer, kisi/kat korunur
  const r3 = rankTables({ tables, filtre: F({ kisi: 4, kat: 1, camKenari: false, priz: true, sessiz: true }), now: SAAT_14 });
  assert.ok(r3.gevsetildi.length >= 1);
  assert.ok(!r3.gevsetildi.includes('kisi') && !r3.gevsetildi.includes('kat'));
  for (const o of r3.oneriler) { assert.equal(o.tableIds.length, 4); for (const id of o.tableIds) assert.equal(byId.get(id).kat, 1); }
  assert.ok(r3.oneriler.length >= 1);
});

// ---------------------------------------------------------------------------
// Yedek mod (anahtar yok)
// ---------------------------------------------------------------------------
test('yedek: "sabah, güneş almayan, prizli" → filtre ve öneriler', async () => {
  anahtarsiz();
  const tables = masalar();
  const r = await recommendTables({ metin: 'Sabah, GÜNEŞ almayan, prizli', tables, now: SAAT_9 });
  sekilKontrol(r);
  assert.deepEqual(r.filtre, F({ priz: true, gunesAlmayan: true }));
  assert.equal(r.query, 'priz=1&gunesAlmayan=1');
  assert.equal(r.oneriler.length, 3);
  const byId = new Map(tables.map((t) => [t.id, t]));
  for (const o of r.oneriler) {
    const t = byId.get(o.tableIds[0]);
    assert.equal(t.priz, true, `${t.id} prizli olmalı`);
    assert.equal(gunesli(t, 9), false, `${t.id} güneş almamalı`);
    assert.equal(o.puan, 100);
  }
  assert.match(r.neden, new RegExp(`^${r.oneriler[0].tableIds[0]}:`));
});

test('yedek: anahtar kelimeler (Türkçe karakter toleranslı)', async () => {
  anahtarsiz();
  const tables = masalar();
  const f = async (metin, oncekiFiltre) => (await recommendTables({ metin, oncekiFiltre, tables, now: SAAT_14 })).filtre;
  assert.deepEqual(await f('cam kenarı, sessiz, üst kat'), F({ camKenari: true, sessiz: true, kat: 2 }));
  assert.deepEqual(await f('PENCERE kenarı güneşli birinci kat şarj'), F({ priz: true, camKenari: true, gunesAlmayan: false, kat: 1 }));
  assert.equal((await f('priz gerekmez, sakin olsun', { priz: true })).priz, null);
  assert.equal((await f('priz gerekmez, sakin olsun')).sessiz, true);
  assert.equal((await f('prizsiz olsun')).priz, false);
  assert.equal((await f('güneş alsın')).gunesAlmayan, false);
  assert.deepEqual(await f('gölge bir yer, 2. kat'), F({ gunesAlmayan: true, kat: 2 }));
  assert.equal((await f('cam kenarından uzak bir yer')).camKenari, false);
  assert.equal((await f('2 kişiyiz, 2 saat çalışacağız')).kisi, 2);
  assert.equal((await f('2 kişiyiz, 2 saat çalışacağız')).sure, 120);
  assert.equal((await f('arkadaşımla 90 dakika')).kisi, 2);
  assert.equal((await f('arkadaşımla 90 dakika')).sure, 90);
  assert.equal((await f('kafa dinlemek istiyorum')).sessiz, true);
  assert.deepEqual(await f('baştan başlayalım', { priz: true, kat: 2 }), F({}));
  assert.deepEqual(await f(''), F({}));
});

test('yedek: dolaylı ifadeler', async () => {
  anahtarsiz();
  const tables = masalar();
  const r = await recommendTables({ metin: 'telefonum bitiyor, gözüm de kamaşmasın', tables, now: SAAT_14 });
  sekilKontrol(r);
  assert.equal(r.filtre.priz, true);
  assert.equal(r.filtre.gunesAlmayan, true);
  const r2 = await recommendTables({ metin: 'laptopumu şarj etmem lazım', tables, now: SAAT_14 });
  assert.equal(r2.filtre.priz, true);
});

test('yedek: sohbetle daraltma — önceki filtre korunur, kat eklenir', async () => {
  anahtarsiz();
  const tables = masalar();
  const byId = new Map(tables.map((t) => [t.id, t]));
  const r = await recommendTables({ metin: '2. katta olsun', oncekiFiltre: { priz: true, sessiz: true }, tables, now: SAAT_14 });
  sekilKontrol(r);
  assert.deepEqual(r.filtre, F({ priz: true, sessiz: true, kat: 2 }));
  assert.ok(r.oneriler.length >= 1);
  for (const o of r.oneriler) for (const id of o.tableIds) assert.equal(byId.get(id).kat, 2);
});

test('yedek: gevşetme → gevsetildi + neden metni dürüst', async () => {
  anahtarsiz();
  // tüm cam+priz+sessiz masaları doldur
  const tables = masalar().map((t) => ({ ...t, durum: t.camKenari && t.priz && t.sessizBolge ? 'dolu' : 'bos' }));
  tables.find((t) => t.id === 'A-12').priz = true; // iç, sessiz, prizli → cam bırakılınca uyan tek masa
  const r = await recommendTables({ metin: 'cam kenarı, prizli, sessiz', tables, now: SAAT_14 });
  sekilKontrol(r);
  assert.deepEqual(r.gevsetildi, ['camKenari']);
  assert.ok(r.oneriler.length >= 1);
  assert.match(r.neden, /Cam kenarında boş yer kalmadı\./);
});

test('yedek: boş metin → önceki filtre, yine öneri döner', async () => {
  anahtarsiz();
  const r = await recommendTables({ metin: '', tables: masalar(), now: SAAT_14 });
  sekilKontrol(r);
  assert.deepEqual(r.filtre, F({}));
  assert.equal(r.query, '');
  assert.equal(r.oneriler.length, 3);
});

test('yedek: dolu masalar asla önerilmez; boş masa < N → oneriler [] ve neden açıklar', async () => {
  anahtarsiz();
  const tables = masalar();
  for (const t of tables) if (t.priz) t.durum = t.kat === 1 ? 'dolu' : 'rezerve';
  const bosIds = new Set(tables.filter((t) => t.durum === 'bos').map((t) => t.id));
  const r = await recommendTables({ metin: 'prizli', tables, now: SAAT_14 });
  sekilKontrol(r);
  assert.deepEqual(r.gevsetildi, ['priz']);
  for (const o of r.oneriler) assert.ok(bosIds.has(o.tableIds[0]));

  const az = masalar().map((t) => ({ ...t, durum: 'dolu' }));
  az[0].durum = 'bos'; az[1].durum = 'bos'; az[20].durum = 'bos';
  const r2 = await recommendTables({ metin: 'prizli', oncekiFiltre: { kisi: 3 }, tables: az, now: SAAT_14 });
  sekilKontrol(r2, 3);
  assert.deepEqual(r2.oneriler, []);
  assert.match(r2.neden, /yan yana 3 boş masa yok/);
  const r3 = await recommendTables({ metin: '2. kat', oncekiFiltre: { kisi: 3 }, tables: az, now: SAAT_14 });
  assert.match(r3.neden, /^2\. katta yan yana 3 boş masa yok/);
});

test('yedek: güneş now saatinden hesaplanır', async () => {
  anahtarsiz();
  const tables = masalar().filter((t) => t.camKenari && (t.cephe === 'dogu' || t.cephe === 'bati'));
  const sabah = await recommendTables({ metin: 'güneşli', tables, now: SAAT_9 });
  assert.ok(sabah.oneriler.length > 0);
  for (const o of sabah.oneriler) assert.match(o.tableIds[0], /^[AB]-(5|6|7|8)$/); // doğu
  const ogleden = await recommendTables({ metin: 'güneşli', tables, now: SAAT_14 });
  for (const o of ogleden.oneriler) assert.match(o.tableIds[0], /^[AB]-(1|2|3|4)$/); // batı
});

test('yedek: geçersiz girdilerde throw yok', async () => {
  anahtarsiz();
  sekilKontrol(await recommendTables({}));
  sekilKontrol(await recommendTables(null));
  sekilKontrol(await recommendTables());
  sekilKontrol(await recommendTables({ metin: null, oncekiFiltre: 'abc', tables: null, now: 'x' }));
  const r = await recommendTables({ metin: 42, oncekiFiltre: { kisi: 9 }, tables: masalar(), now: SAAT_14 });
  sekilKontrol(r, 4);
});

test('tutarlılık: GET /api/tables (rankTables) ile recommendTables aynı öneriler', async () => {
  anahtarsiz();
  const tables = masalar();
  for (const [metin, onceki] of [['prizli, sessiz, güneş almasın', null], ['2. kat', { kisi: 3, priz: true }], ['cam kenarı prizli sessiz', null]]) {
    const r = await recommendTables({ metin, oncekiFiltre: onceki, tables, now: SAAT_14 });
    const g = rankTables({ tables, filtre: parseQuery(r.query), now: SAAT_14 });
    assert.deepEqual(r.oneriler, g.oneriler, metin);
    assert.deepEqual(r.gevsetildi, g.gevsetildi, metin);
  }
});

test('yedek: analyzeComplaint ses/telefon/hareket/diger', async () => {
  anahtarsiz();
  const a = await analyzeComplaint('yan masada iki kişi sürekli yüksek sesle konuşuyor');
  analizKontrol(a);
  assert.equal(a.kategori, 'ses');
  assert.equal(a.ciddiyet, 3);
  const t = await analyzeComplaint('Telefonu çalıyor, titreşim de açık');
  analizKontrol(t);
  assert.equal(t.kategori, 'telefon');
  assert.equal(t.ciddiyet, 2);
  const h = await analyzeComplaint('biraz sandalyesini sallıyor, ayak sesi');
  analizKontrol(h);
  assert.equal(h.kategori, 'hareket');
  assert.equal(h.ciddiyet, 1);
  const d = await analyzeComplaint('masada yemek yiyor');
  analizKontrol(d);
  assert.equal(d.kategori, 'diger');
  analizKontrol(await analyzeComplaint(''));
  analizKontrol(await analyzeComplaint(null));
  analizKontrol(await analyzeComplaint('x'.repeat(500)));
});

// ---------------------------------------------------------------------------
// Hata modu
// ---------------------------------------------------------------------------
test('hata: sahte anahtar (gerçek ağ) → throw yok, geçerli şekil', async () => {
  globalThis.fetch = gercekFetch;
  process.env.GEMINI_API_KEY = 'gecersiz';
  try {
    const r = await recommendTables({ metin: 'güneş almayan, prizli', oncekiFiltre: { kisi: 2 }, tables: masalar(), now: SAAT_14 });
    sekilKontrol(r, 2);
    assert.equal(r.filtre.priz, true);
    analizKontrol(await analyzeComplaint('telefonla konuşuyor'));
  } finally { anahtarsiz(); }
});

test('hata: HTTP 403 → yedek, ikinci çağrı denenmez', async () => {
  let cagri = 0;
  globalThis.fetch = async () => { cagri++; return new Response('{"error":{}}', { status: 403 }); };
  process.env.GEMINI_API_KEY = 'gecersiz';
  try {
    const r = await recommendTables({ metin: 'prizli', tables: masalar(), now: SAAT_14 });
    sekilKontrol(r);
    assert.equal(r.filtre.priz, true);
    assert.equal(cagri, 1);
  } finally { anahtarsiz(); }
});

test('hata: bozuk JSON / boş aday → yedek', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'bu json değil' }] } }] }), { status: 200 });
  process.env.GEMINI_API_KEY = 'gecersiz';
  try {
    const r = await recommendTables({ metin: 'sessiz', tables: masalar(), now: SAAT_14 });
    sekilKontrol(r);
    assert.equal(r.filtre.sessiz, true);
    const a = await analyzeComplaint('sürekli bağırıyor');
    assert.equal(a.kategori, 'ses');
    globalThis.fetch = async () => new Response('{}', { status: 200 });
    analizKontrol(await analyzeComplaint('telefon çalıyor'));
    globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
    analizKontrol(await analyzeComplaint('telefon çalıyor'));
  } finally { anahtarsiz(); }
});

test('hata: 5 sn zaman aşımı → yedek', async () => {
  globalThis.fetch = (url, opts) => new Promise((_, reject) => {
    opts.signal.addEventListener('abort', () => reject(opts.signal.reason));
  });
  process.env.GEMINI_API_KEY = 'gecersiz';
  try {
    const t0 = Date.now();
    const r = await recommendTables({ metin: 'prizli', tables: masalar(), now: SAAT_14 });
    const sure = Date.now() - t0;
    sekilKontrol(r);
    assert.equal(r.filtre.priz, true);
    assert.ok(sure >= 4500 && sure < 8000, `süre ${sure} ms (ikinci çağrı denenmemeli)`);
  } finally { anahtarsiz(); }
});

test('doğrulama: geçersiz LLM çıktısı validate ile temizlenir, masa seçimi algoritmada', async () => {
  const istekler = [];
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    istekler.push({ url: String(url), opts, body });
    const sys = body.systemInstruction.parts[0].text;
    return llmCevap(sys.includes('{"neden"')
      ? { neden: 'Z-99 numaralı masa harika' }
      : { priz: 'evet', kisi: 9, kat: 7, masa: 'A-1', sure: -5, hack: true });
  };
  process.env.GEMINI_API_KEY = 'test';
  try {
    const tables = masalar();
    const r = await recommendTables({ metin: 'bir yer bul', tables, now: SAAT_14 });
    sekilKontrol(r, 4);
    assert.deepEqual(r.filtre, F({ priz: true, kisi: 4 }));
    assert.ok(!('masa' in r.filtre) && !('hack' in r.filtre));
    assert.equal(istekler.length, 2);
    assert.ok(!istekler[0].url.includes('key='), 'anahtar URL\'de olmamalı');
    assert.equal(istekler[0].opts.headers['x-goog-api-key'], 'test');
    assert.equal(istekler[0].body.generationConfig.responseMimeType, 'application/json');
    assert.equal(istekler[0].body.generationConfig.responseSchema.type, 'OBJECT');
    assert.equal(istekler[0].body.generationConfig.temperature, 0.1);
    assert.deepEqual(r.oneriler, rankTables({ tables, filtre: r.filtre, now: SAAT_14 }).oneriler);
    assert.ok(!r.neden.includes('Z-99'), 'uydurma masa kodu reddedilmeli → şablon');
    assert.match(r.neden, new RegExp(r.oneriler[0].tableIds[0]));

    // geçerli neden kabul edilir
    globalThis.fetch = async (url, opts) => {
      const sys = JSON.parse(opts.body).systemInstruction.parts[0].text;
      return llmCevap(sys.includes('{"neden"') ? { neden: 'Prizli ve sakin bir köşe.' } : { priz: true, camKenari: null, sessiz: null, gunesAlmayan: null, kisi: 1, kat: null, sure: null });
    };
    const r2 = await recommendTables({ metin: 'prizli', tables, now: SAAT_14 });
    assert.equal(r2.neden, 'Prizli ve sakin bir köşe.');

    globalThis.fetch = async () => llmCevap({ kategori: 'kavga', ciddiyet: 5, ozet: 'x' });
    const a = await analyzeComplaint('yan masada iki kişi sürekli yüksek sesle konuşuyor');
    assert.equal(a.kategori, 'ses');
    assert.equal(a.ciddiyet, 3);
  } finally { anahtarsiz(); }
});

// ---------------------------------------------------------------------------
// Canlı mod (gerçek anahtar varsa)
// ---------------------------------------------------------------------------
test('canlı: Gemini ile dolaylı ifade + sohbetle daraltma + şikâyet', { skip: !CANLI_ANAHTAR && 'GEMINI_API_KEY yok' }, async () => {
  globalThis.fetch = gercekFetch;
  process.env.GEMINI_API_KEY = CANLI_ANAHTAR;
  try {
    const tables = masalar();
    const byId = new Map(tables.map((t) => [t.id, t]));
    const t0 = Date.now();
    const r = await recommendTables({ metin: 'telefonum bitiyor, gözüm de kamaşmasın', tables, now: SAAT_14 });
    console.log('canlı dolaylı', Date.now() - t0, 'ms', JSON.stringify({ filtre: r.filtre, neden: r.neden, oneriler: r.oneriler.map((o) => o.tableIds) }));
    sekilKontrol(r);
    assert.equal(r.filtre.priz, true);
    assert.equal(r.filtre.gunesAlmayan, true);
    const d = await recommendTables({ metin: '2. katta olsun', oncekiFiltre: r.filtre, tables, now: SAAT_14 });
    console.log('canlı daraltma', JSON.stringify({ filtre: d.filtre, neden: d.neden, oneriler: d.oneriler.map((o) => o.tableIds) }));
    sekilKontrol(d);
    assert.equal(d.filtre.priz, true);
    assert.equal(d.filtre.gunesAlmayan, true);
    assert.equal(d.filtre.kat, 2);
    for (const o of d.oneriler) for (const id of o.tableIds) assert.equal(byId.get(id).kat, 2);
    const a = await analyzeComplaint('yan masada iki kişi sürekli yüksek sesle konuşuyor');
    console.log('canlı şikâyet', JSON.stringify(a));
    analizKontrol(a);
    assert.equal(a.kategori, 'ses');
  } finally { anahtarsiz(); }
});

// --- 14:05 salon düzeni: 6 masa × 4 koltuk; grup önerisi önce aynı masadan ---
test('salon: 24 koltuk / 6 masa; grup (2–4) önerisi aynı masadan koltuk verir', async () => {
  const { db } = await import('./data.js');
  const { rankTables } = await import('./ranking.js');
  const koltuklar = db.tables.map((t) => ({ ...t, durum: 'bos' }));
  assert.equal(koltuklar.length, 24);
  assert.equal(new Set(koltuklar.map((t) => t.masaNo)).size, 6);
  assert.ok(koltuklar.every((t) => /^[1-6]-[ABCD]$/.test(t.id)));
  for (let m = 1; m <= 6; m++) assert.equal(koltuklar.filter((t) => t.masaNo === m && t.priz).length, 2);
  assert.ok(koltuklar.filter((t) => t.bolge === 'sessiz').every((t) => t.masaNo <= 2));
  for (const kisi of [2, 3, 4]) {
    const { oneriler } = rankTables({ tables: koltuklar, filtre: { kisi }, now: Date.parse('2026-11-28T10:00:00') });
    assert.ok(oneriler.length > 0, `kisi=${kisi} öneri yok`);
    const masalar = new Set(oneriler[0].tableIds.map((id) => id.split('-')[0]));
    assert.equal(masalar.size, 1, `kisi=${kisi} en iyi öneri tek masada olmalı: ${oneriler[0].tableIds}`);
  }
  // Masa 3 hariç her masada 1 koltuk dolu → 4 kişilik grup yalnız Masa 3'e sığar
  const kismi = koltuklar.map((t) => ({ ...t, durum: t.masaNo !== 3 && t.koltuk === 'A' ? 'dolu' : 'bos' }));
  const r4 = rankTables({ tables: kismi, filtre: { kisi: 4 }, now: Date.parse('2026-11-28T10:00:00') });
  assert.deepEqual(r4.oneriler[0].tableIds, ['3-A', '3-B', '3-C', '3-D']);
});
