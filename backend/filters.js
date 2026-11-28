// YerVar — masa filtresi şeması. TEK KAYNAK: backend (server.js, ranking.js, ai.js) ve frontend
// (server.js bu dosyayı /filters.js olarak statik sunar; app.js `import ... from './filters.js'`) aynı dosyayı kullanır.
// Saf ESM, Node'a özgü bağımlılık YOK (tarayıcıda da çalışmalı).
//
// Filtre: { priz, camKenari, sessiz, gunesAlmayan: boolean|null; kisi: 1–4; kat: 1|2|null; sure: dakika|null }
//   null = fark etmez. priz/camKenari/sessiz/gunesAlmayan = TERCİH (puanlanır, gerekirse gevşetilir).
//   kisi, kat = ZORUNLU (eler). sure = bilgi amaçlı (kaç dakika çalışacak; eleme/puan yapmaz).

export const TERCIHLER = ['priz', 'camKenari', 'sessiz', 'gunesAlmayan'];
/** Sonuç yoksa tercihlerin bırakılma sırası */
export const GEVSETME_SIRASI = ['camKenari', 'gunesAlmayan', 'sessiz', 'priz'];
export const ALANLAR = [...TERCIHLER, 'kisi', 'kat', 'sure'];

export const SURE_MIN = 15;
export const SURE_MAX = 480;

export const BOS_FILTRE = Object.freeze({
  priz: null, camKenari: null, sessiz: null, gunesAlmayan: null, kisi: 1, kat: null, sure: null,
});

function boolYap(v) {
  if (v === true || v === false) return v;
  if (v === 1 || v === '1' || v === 'true' || v === 'evet') return true;
  if (v === 0 || v === '0' || v === 'false' || v === 'hayir') return false;
  return null;
}
function tamsayi(v) {
  if (typeof v === 'boolean' || v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

/**
 * Beyaz liste doğrulama: şemada olmayan alanları atar, tipleri düzeltir, aralıkları kırpar.
 * Her zaman tam bir filtre döner (eksik alan = varsayılan). Asla throw etmez.
 */
export function validate(girdi) {
  const f = { ...BOS_FILTRE };
  if (!girdi || typeof girdi !== 'object') return f;
  for (const k of TERCIHLER) f[k] = boolYap(girdi[k]);
  const kisi = tamsayi(girdi.kisi);
  f.kisi = kisi === null ? 1 : Math.min(4, Math.max(1, kisi));
  const kat = tamsayi(girdi.kat);
  f.kat = kat === 1 || kat === 2 ? kat : null;
  const sure = tamsayi(girdi.sure);
  f.sure = sure === null || sure <= 0 ? null : Math.min(SURE_MAX, Math.max(SURE_MIN, sure));
  return f;
}

/**
 * Query string → filtre. `query`: "priz=1&kisi=2", "?priz=1", URLSearchParams veya düz nesne (Express req.query).
 */
export function parseQuery(query) {
  let p;
  if (query instanceof URLSearchParams) p = query;
  else if (typeof query === 'string') p = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
  else if (query && typeof query === 'object') {
    p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) p.set(k, Array.isArray(v) ? v[0] : v);
  } else p = new URLSearchParams();
  const ham = {};
  for (const k of ALANLAR) if (p.has(k)) ham[k] = p.get(k);
  return validate(ham);
}

/** Filtre → kanonik query string ("priz=1&sessiz=1&kisi=2"); null alanlar ve kisi=1 yazılmaz. Başında "?" yok. */
export function toQuery(filtre) {
  const f = validate(filtre);
  const p = new URLSearchParams();
  for (const k of TERCIHLER) if (f[k] !== null) p.set(k, f[k] ? '1' : '0');
  if (f.kisi > 1) p.set('kisi', String(f.kisi));
  if (f.kat !== null) p.set('kat', String(f.kat));
  if (f.sure !== null) p.set('sure', String(f.sure));
  return p.toString();
}

/** Sorguda en az bir şema alanı var mı? (GET /api/tables sıralama yapsın mı) */
export function sorguVarMi(query) {
  const p = typeof query === 'string' ? new URLSearchParams(query.replace(/^\?/, ''))
    : query instanceof URLSearchParams ? query : new URLSearchParams(Object.entries(query || {}).map(([k, v]) => [k, String(v)]));
  return ALANLAR.some((k) => p.has(k));
}

/** Filtre boş mu (hiç tercih/zorunlu yok)? */
export function bosMu(filtre) {
  return toQuery(filtre) === '';
}

const TERCIH_AD = {
  priz: ['🔌 Prizli', '🔌 Prizsiz'],
  camKenari: ['🪟 Cam kenarı', '🪟 Cam kenarı olmasın'],
  sessiz: ['🤫 Sessiz', '🤫 Sessiz bölge olmasın'],
  gunesAlmayan: ['🌥️ Güneş almayan', '☀️ Güneş alan'],
};
/** Tercih alanının kısa Türkçe adı (eslesen/eslesmeyen/gevsetildi listelerini okunur yapmak için) */
export const tercihAdi = (alan, deger = true) => (TERCIH_AD[alan] ? TERCIH_AD[alan][deger === false ? 1 : 0] : alan);

/**
 * Aktif filtrenin kaldırılabilir etiketleri: [{ alan, metin }]  (ör. { alan:'priz', metin:'🔌 Prizli' })
 * Frontend her etiketi "metin ✕" olarak gösterir; ✕ → filtreyi o alan varsayılana dönmüş hâliyle yeniden uygular.
 */
export function etiketler(filtre) {
  const f = validate(filtre);
  const e = [];
  for (const k of TERCIHLER) if (f[k] !== null) e.push({ alan: k, metin: tercihAdi(k, f[k]) });
  if (f.kisi > 1) e.push({ alan: 'kisi', metin: `👥 ${f.kisi} kişi` });
  if (f.kat !== null) e.push({ alan: 'kat', metin: `🏢 ${f.kat}. kat` });
  if (f.sure !== null) e.push({ alan: 'sure', metin: `⏱️ ${f.sure >= 60 && f.sure % 60 === 0 ? f.sure / 60 + ' saat' : f.sure + ' dk'}` });
  return e;
}

/** Bir alanı varsayılana döndür (etiket ✕) */
export function alanKaldir(filtre, alan) {
  const f = validate(filtre);
  if (alan in BOS_FILTRE) f[alan] = BOS_FILTRE[alan];
  return f;
}
