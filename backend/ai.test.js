// node --test backend/ai.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendTables, analyzeComplaint } from './ai.js';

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

function sekilKontrol(r, n = 1) {
  assert.ok(r && typeof r === 'object');
  assert.deepEqual(Object.keys(r.filtre).sort(), ['camKenari', 'gunes', 'kat', 'priz', 'sessiz']);
  assert.ok(Array.isArray(r.oneriler));
  assert.ok(r.oneriler.length <= 3);
  for (const o of r.oneriler) {
    assert.equal(o.tableIds.length, n);
    assert.ok(Number.isInteger(o.puan) && o.puan >= 0 && o.puan <= 100, `puan ${o.puan}`);
    assert.equal(typeof o.neden, 'string');
    assert.ok(o.neden.length > 0 && o.neden.length <= 140, `neden uzunluğu ${o.neden.length}`);
  }
}

function analizKontrol(a) {
  assert.ok(['ses', 'telefon', 'hareket', 'diger'].includes(a.kategori));
  assert.ok([1, 2, 3].includes(a.ciddiyet));
  assert.equal(typeof a.ozet, 'string');
  assert.ok(a.ozet.length > 0 && a.ozet.length <= 100);
}

// ---------------------------------------------------------------------------
// Yedek mod (anahtar yok)
// ---------------------------------------------------------------------------
test('yedek: "sabah, güneş almayan, prizli" → filtre ve öneriler', async () => {
  anahtarsiz();
  const tables = masalar();
  const r = await recommendTables({ metin: 'Sabah, GÜNEŞ almayan, prizli', kisiSayisi: 1, tables, now: SAAT_14 });
  sekilKontrol(r);
  assert.equal(r.filtre.priz, true);
  assert.equal(r.filtre.gunes, 'istemiyor');
  assert.equal(r.filtre.camKenari, null);
  assert.equal(r.filtre.kat, null);
  assert.equal(r.oneriler.length, 3);
  const byId = new Map(tables.map((t) => [t.id, t]));
  for (const o of r.oneriler) {
    const t = byId.get(o.tableIds[0]);
    assert.equal(t.priz, true, `${t.id} prizli olmalı`);
    assert.equal(gunesli(t, 9), false, `${t.id} sabah güneş almamalı`);
    assert.equal(o.puan, 100);
  }
  assert.match(r.oneriler[0].neden, /sabah/);
});

test('yedek: anahtar kelimeler (Türkçe karakter toleranslı)', async () => {
  anahtarsiz();
  const tables = masalar();
  const f = async (metin) => (await recommendTables({ metin, kisiSayisi: 1, tables, now: SAAT_14 })).filtre;
  assert.deepEqual(await f('cam kenarı, sessiz, üst kat'), { priz: null, camKenari: true, sessiz: true, gunes: null, kat: 2 });
  assert.deepEqual(await f('PENCERE kenarı güneşli birinci kat şarj'), { priz: true, camKenari: true, sessiz: null, gunes: 'istiyor', kat: 1 });
  assert.equal((await f('priz gerekmez, sakin olsun')).priz, null);
  assert.equal((await f('priz gerekmez, sakin olsun')).sessiz, true);
  assert.equal((await f('gölge bir yer, 2. kat')).gunes, 'istemiyor');
  assert.equal((await f('gölge bir yer, 2. kat')).kat, 2);
  assert.equal(await f('cam kenarından uzak bir yer').then((x) => x.camKenari), false);
  assert.equal(await f('pencereden uzak olsun').then((x) => x.camKenari), false);
  assert.deepEqual(await f(''), { priz: null, camKenari: null, sessiz: null, gunes: null, kat: null });
});

test('yedek: boş metin → tüm filtre null, yine öneri döner', async () => {
  anahtarsiz();
  const r = await recommendTables({ metin: '', kisiSayisi: 1, tables: masalar(), now: SAAT_14 });
  sekilKontrol(r);
  assert.equal(r.oneriler.length, 3);
});

test('yedek: grup (kisiSayisi 3) → 3 masa, aynı kat, örtüşmeyen, boş', async () => {
  anahtarsiz();
  const tables = masalar();
  tables.find((t) => t.id === 'A-1').durum = 'dolu';
  const byId = new Map(tables.map((t) => [t.id, t]));
  const r = await recommendTables({ metin: 'sessiz, prizli', kisiSayisi: 3, tables, now: SAAT_14 });
  sekilKontrol(r, 3);
  assert.ok(r.oneriler.length >= 1);
  const gorulen = new Set();
  for (const o of r.oneriler) {
    const katlar = new Set(o.tableIds.map((id) => byId.get(id).kat));
    assert.equal(katlar.size, 1, 'aynı kat');
    for (const id of o.tableIds) {
      assert.equal(byId.get(id).durum, 'bos');
      assert.ok(!gorulen.has(id), 'öneriler örtüşmemeli');
      gorulen.add(id);
    }
  }
});

test('yedek: grup 4 ve 2 kişi', async () => {
  anahtarsiz();
  for (const n of [2, 4]) {
    const r = await recommendTables({ metin: 'cam kenarı', kisiSayisi: n, tables: masalar(), now: SAAT_14 });
    sekilKontrol(r, n);
    assert.equal(r.oneriler.length, 3);
  }
});

test('yedek: dolu masalar asla önerilmez', async () => {
  anahtarsiz();
  const tables = masalar();
  // en iyi adayları (prizli + güneşsiz) doldur
  for (const t of tables) if (t.priz && !gunesli(t, 9)) t.durum = t.kat === 1 ? 'dolu' : 'rezerve';
  const bosIds = new Set(tables.filter((t) => t.durum === 'bos').map((t) => t.id));
  const r = await recommendTables({ metin: 'sabah, güneş almayan, prizli', kisiSayisi: 1, tables, now: SAAT_14 });
  sekilKontrol(r);
  assert.equal(r.oneriler.length, 3, 'eşleşen yoksa yine en iyileri döner');
  for (const o of r.oneriler) assert.ok(bosIds.has(o.tableIds[0]));
  const r2 = await recommendTables({ metin: '', kisiSayisi: 2, tables, now: SAAT_14 });
  for (const o of r2.oneriler) for (const id of o.tableIds) assert.ok(bosIds.has(id));
});

test('yedek: boş masa < N → oneriler: []', async () => {
  anahtarsiz();
  const tables = masalar().map((t) => ({ ...t, durum: 'dolu' }));
  tables[0].durum = 'bos';
  tables[1].durum = 'bos';
  tables[20].durum = 'bos'; // farklı katta: aynı katta 3 boş yok
  const r = await recommendTables({ metin: 'prizli', kisiSayisi: 3, tables, now: SAAT_14 });
  sekilKontrol(r, 3);
  assert.deepEqual(r.oneriler, []);
  const r0 = await recommendTables({ metin: 'prizli', kisiSayisi: 1, tables: [], now: SAAT_14 });
  assert.deepEqual(r0.oneriler, []);
});

test('yedek: güneş now saatinden hesaplanır (zaman ifadesi yoksa)', async () => {
  anahtarsiz();
  const tables = masalar().filter((t) => t.camKenari && (t.cephe === 'dogu' || t.cephe === 'bati'));
  const sabah = await recommendTables({ metin: 'güneşli', kisiSayisi: 1, tables, now: SAAT_9 });
  for (const o of sabah.oneriler) assert.match(o.tableIds[0], /^[AB]-(5|6|7|8)$/); // doğu
  const ogleden = await recommendTables({ metin: 'güneşli', kisiSayisi: 1, tables, now: SAAT_14 });
  for (const o of ogleden.oneriler) assert.match(o.tableIds[0], /^[AB]-(1|2|3|4)$/); // batı
});

test('yedek: geçersiz girdilerde throw yok', async () => {
  anahtarsiz();
  sekilKontrol(await recommendTables({}));
  sekilKontrol(await recommendTables(null));
  sekilKontrol(await recommendTables());
  sekilKontrol(await recommendTables({ metin: null, kisiSayisi: 'abc', tables: null, now: 'x' }));
  const r = await recommendTables({ metin: 42, kisiSayisi: 9, tables: masalar(), now: SAAT_14 });
  sekilKontrol(r, 4);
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
    const r = await recommendTables({ metin: 'sabah, güneş almayan, prizli', kisiSayisi: 2, tables: masalar(), now: SAAT_14 });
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
    const r = await recommendTables({ metin: 'prizli', kisiSayisi: 1, tables: masalar(), now: SAAT_14 });
    sekilKontrol(r);
    assert.equal(r.filtre.priz, true);
    assert.equal(cagri, 1);
  } finally { anahtarsiz(); }
});

test('hata: bozuk JSON / boş aday → yedek', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'bu json değil' }] } }] }), { status: 200 });
  process.env.GEMINI_API_KEY = 'gecersiz';
  try {
    const r = await recommendTables({ metin: 'sessiz', kisiSayisi: 1, tables: masalar(), now: SAAT_14 });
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
    const r = await recommendTables({ metin: 'prizli', kisiSayisi: 1, tables: masalar(), now: SAAT_14 });
    const sure = Date.now() - t0;
    sekilKontrol(r);
    assert.equal(r.filtre.priz, true);
    assert.ok(sure >= 4500 && sure < 8000, `süre ${sure} ms (ikinci çağrı denenmemeli)`);
  } finally { anahtarsiz(); }
});

test('doğrulama: LLM geçersiz filtre değerleri ve uydurma masa kodu', async () => {
  const istekler = [];
  globalThis.fetch = async (url, opts) => {
    istekler.push({ url: String(url), opts });
    const body = JSON.parse(opts.body);
    const sys = body.systemInstruction.parts[0].text;
    const cevap = sys.includes('nedenler')
      ? { nedenler: ['Z-99 numaralı masa harika', 'Prizli ve sakin bir köşe.', 123] }
      : { priz: 'evet', camKenari: true, sessiz: null, gunes: 'belki', kat: 3, fazla: 1 };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(cevap) }] } }] }), { status: 200 });
  };
  process.env.GEMINI_API_KEY = 'test-anahtar';
  try {
    const r = await recommendTables({ metin: 'cam kenarı', kisiSayisi: 1, tables: masalar(), now: SAAT_14 });
    sekilKontrol(r);
    assert.deepEqual(r.filtre, { priz: null, camKenari: true, sessiz: null, gunes: null, kat: null });
    assert.equal(istekler.length, 2);
    assert.ok(!istekler[0].url.includes('test-anahtar'), 'anahtar URL\'de olmamalı');
    assert.equal(istekler[0].opts.headers['x-goog-api-key'], 'test-anahtar');
    assert.ok(!r.oneriler[0].neden.includes('Z-99'), 'uydurma masa kodu reddedilmeli');
    assert.equal(r.oneriler[1].neden, 'Prizli ve sakin bir köşe.');
    assert.ok(r.oneriler[2].neden.length > 0);

    globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"kategori":"kavga","ciddiyet":5,"ozet":"x"}' }] } }] }), { status: 200 });
    const a = await analyzeComplaint('yan masada iki kişi sürekli yüksek sesle konuşuyor');
    assert.equal(a.kategori, 'ses');
    assert.equal(a.ciddiyet, 3);
  } finally { anahtarsiz(); }
});

// ---------------------------------------------------------------------------
// Canlı mod (gerçek anahtar varsa)
// ---------------------------------------------------------------------------
test('canlı: Gemini ile öneri ve şikâyet analizi', { skip: !CANLI_ANAHTAR && 'GEMINI_API_KEY yok' }, async () => {
  globalThis.fetch = gercekFetch;
  process.env.GEMINI_API_KEY = CANLI_ANAHTAR;
  try {
    const t0 = Date.now();
    const r = await recommendTables({ metin: 'sabah gelicem, güneş almayan prizli bir yer lazım', kisiSayisi: 1, tables: masalar(), now: SAAT_14 });
    console.log('canlı öneri', Date.now() - t0, 'ms', JSON.stringify(r));
    sekilKontrol(r);
    assert.equal(r.filtre.priz, true);
    assert.equal(r.filtre.gunes, 'istemiyor');
    const g = await recommendTables({ metin: 'üç arkadaşız, sessiz bir yer', kisiSayisi: 3, tables: masalar(), now: SAAT_14 });
    console.log('canlı grup', JSON.stringify(g));
    sekilKontrol(g, 3);
    const a = await analyzeComplaint('yan masada iki kişi sürekli yüksek sesle konuşuyor');
    console.log('canlı şikâyet', JSON.stringify(a));
    analizKontrol(a);
    assert.equal(a.kategori, 'ses');
  } finally { anahtarsiz(); }
});
