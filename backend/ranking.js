// ranking.js — masa eleme + puanlama + gruplama + gevşetme. Saf ve deterministik (LLM yok).
// GET /api/tables?<query>, POST /api/ai/recommend ve POST /api/scan/entrance aynı fonksiyonu kullanır
// (aynı filtre → birebir aynı öneriler). Bkz. CONTRACT.md "Öneri hattı".

import { TERCIHLER, GEVSETME_SIRASI, validate } from './filters.js';

const MAX_ONERI = 3;
const YAN_YANA_MAKS = 35; // kümedeki en uzak iki masa arası en fazla bu kadar birim
const GRUP_MESAFE_TOLERANS = 15; // komşu masalar ~12–15 birim; üstü cezalandırılır
const GRUP_MESAFE_CEZA = 0.7; // birim başına puan

/** CONTRACT.md güneş kuralı (rules.js ile aynı; ortak import yok). */
export function gunesliMi(table, saat) {
  if (!table || table.camKenari !== true) return false;
  switch (table.cephe) {
    case 'dogu': return saat >= 7 && saat < 12;
    case 'bati': return saat >= 13 && saat < 19;
    case 'guney': return saat >= 10 && saat < 16;
    default: return false;
  }
}

function mesafe(a, b) {
  if (Number(a.kat) !== Number(b.kat)) return Infinity;
  return Math.hypot((Number(a.x) || 0) - (Number(b.x) || 0), (Number(a.y) || 0) - (Number(b.y) || 0));
}

const idSirala = (a, b) => String(a).localeCompare(String(b), 'tr', { numeric: true });

function konfor(t) {
  return (t.priz === true ? 1 : 0) + (t.sessizBolge === true ? 1 : 0) + (t.camKenari === true ? 1 : 0);
}

/** Tek masa, tek tercih: masa istenen değeri sağlıyor mu? */
function eslesir(t, alan, deger, saat) {
  switch (alan) {
    case 'priz': return (t.priz === true) === deger;
    case 'camKenari': return (t.camKenari === true) === deger;
    case 'sessiz': return (t.sessizBolge === true) === deger;
    case 'gunesAlmayan': return !gunesliMi(t, saat) === deger;
    default: return true;
  }
}

/** Havuzdan aday kümeleri üretir: kisi=1 → her masa; kisi>1 → aynı katta yan yana N masa (açgözlü, her masa tohum). */
function adaylar(havuz, n) {
  if (n === 1) return havuz.map((t) => [t]);
  const katlar = new Map();
  for (const t of havuz) {
    const k = String(t.kat);
    if (!katlar.has(k)) katlar.set(k, []);
    katlar.get(k).push(t);
  }
  const sonuc = new Map();
  for (const masalar of katlar.values()) {
    if (masalar.length < n) continue;
    for (const tohum of masalar) {
      const kume = [tohum];
      while (kume.length < n) {
        let enIyi = null;
        let enIyiEk = Infinity;
        for (const m of masalar) {
          if (kume.includes(m)) continue;
          const ek = kume.reduce((s, u) => s + mesafe(u, m), 0);
          if (ek < enIyiEk || (ek === enIyiEk && enIyi && idSirala(m.id, enIyi.id) < 0)) { enIyi = m; enIyiEk = ek; }
        }
        if (!enIyi) break;
        kume.push(enIyi);
      }
      if (kume.length !== n) continue;
      let enUzak = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) enUzak = Math.max(enUzak, mesafe(kume[i], kume[j]));
      if (enUzak > YAN_YANA_MAKS) continue;
      kume.sort((a, b) => idSirala(a.id, b.id));
      const anahtar = kume.map((m) => m.id).join('|');
      if (!sonuc.has(anahtar)) sonuc.set(anahtar, kume);
    }
  }
  return [...sonuc.values()];
}

function degerlendir(kume, f, aktif, saat) {
  const n = kume.length;
  const eslesen = [];
  const eslesmeyen = [];
  for (const alan of aktif) {
    (kume.every((t) => eslesir(t, alan, f[alan], saat)) ? eslesen : eslesmeyen).push(alan);
  }
  const uyePuan = (t) => (aktif.length === 0 ? 100 : (100 * aktif.filter((a) => eslesir(t, a, f[a], saat)).length) / aktif.length);
  const ortPuan = kume.reduce((s, t) => s + uyePuan(t), 0) / n;
  let toplamMesafe = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) toplamMesafe += mesafe(kume[i], kume[j]);
  // Aynı masa önceliği: koltuklar farklı masalara dağılıyorsa her ek masa için ceza (masaNo yoksa etkisiz)
  const masaSayisi = new Set(kume.map((t) => t.masaNo)).size;
  const ceza = (n > 1 ? Math.max(0, toplamMesafe / ((n * (n - 1)) / 2) - GRUP_MESAFE_TOLERANS) * GRUP_MESAFE_CEZA : 0)
    + (masaSayisi - 1) * 15;
  return {
    masalar: kume,
    puan: Math.max(0, Math.min(100, Math.round(ortPuan - ceza))),
    eslesen,
    eslesmeyen,
    konfor: kume.reduce((s, t) => s + konfor(t), 0),
    toplamMesafe,
  };
}

/**
 * @returns {{ oneriler: { tableIds: string[], puan: number, eslesen: string[], eslesmeyen: string[] }[], gevsetildi: string[] }}
 */
export function rankTables({ tables, filtre, now } = {}) {
  const f = validate(filtre);
  const nowMs = Number.isFinite(Number(now)) && now !== null ? Number(now) : Date.now();
  const saat = new Date(nowMs).getHours();
  const n = f.kisi;

  // Zorunlular: boş + kat
  const bos = (Array.isArray(tables) ? tables : [])
    .filter((t) => t && t.id != null && t.durum === 'bos' && (f.kat === null || Number(t.kat) === f.kat));

  const aktif = TERCIHLER.filter((k) => f[k] !== null);
  const gevsetildi = [];
  const siki = new Set(aktif);
  const siradaki = GEVSETME_SIRASI.filter((k) => siki.has(k));

  let kumeler = [];
  for (;;) {
    const havuz = bos.filter((t) => [...siki].every((a) => eslesir(t, a, f[a], saat)));
    kumeler = adaylar(havuz, n);
    if (kumeler.length > 0 || siradaki.length === 0) break;
    const birak = siradaki.shift();
    siki.delete(birak);
    gevsetildi.push(birak);
  }

  const sirali = kumeler
    .map((k) => degerlendir(k, f, aktif, saat))
    .sort((a, b) => b.puan - a.puan || b.konfor - a.konfor || a.toplamMesafe - b.toplamMesafe
      || idSirala(a.masalar[0].id, b.masalar[0].id));

  const oneriler = [];
  const kullanilan = new Set();
  for (const k of sirali) {
    if (k.masalar.some((m) => kullanilan.has(m.id))) continue;
    k.masalar.forEach((m) => kullanilan.add(m.id));
    oneriler.push({ tableIds: k.masalar.map((m) => m.id), puan: k.puan, eslesen: k.eslesen, eslesmeyen: k.eslesmeyen });
    if (oneriler.length === MAX_ONERI) break;
  }
  return { oneriler, gevsetildi: oneriler.length ? gevsetildi : [] };
}
