// YerVar — kat planı (kroki) çizimi. Öğrenci (index.html) ve görevli (staff.html) sayfası paylaşır.
// İki mod:
//   mod: 'ogrenci' → 3 durum: Boş (yeşil) · Dolu (gri; rezerve/dolu/molada/şüpheli hepsi) · Senin masan / seçimin (mavi)
//   mod: 'gorevli' → gorunum 'yervar': Boş · Rezerve · Dolu · Molada · Şüpheli (eşya var, kişi yok)
//                    gorunum 'klasik': Boş · Dolu görünüyor (sistemsiz kütüphane böyle görür)
// AI önerisi her iki modda ayrıca parlama efektiyle (sınıf: oneri) gösterilir.
import { depo, h } from './api.js';

const GORUNUM = 'yervar.gorunum';
export const gorunumAl = () => (depo.al(GORUNUM) === 'klasik' ? 'klasik' : 'yervar');
export const gorunumYaz = (g) => depo.yaz(GORUNUM, g);

const CEPHE_AD = { dogu: 'Doğu', bati: 'Batı', kuzey: 'Kuzey', guney: 'Güney' };
const yon = (t) => t.pencereYonu || (CEPHE_AD[t.cephe] ? t.cephe : null);
const sessizMi = (t) => t.bolge === 'sessiz' || (t.bolge === undefined && !!t.sessizBolge);

/** Masanın renk sınıfı: bos | rezerve | dolu | molada (her iki modda aynı). `benim` ayrıca ek sınıf olur. */
export function masaSinifi(t, { gorunum = 'yervar' } = {}) {
  if (gorunum === 'klasik') return t.durum === 'bos' ? 'bos' : 'dolu';
  return ['bos', 'rezerve', 'dolu', 'molada'].includes(t.durum) ? t.durum : 'dolu';
}

/** Masanın durumunun yazılı adı */
export function masaEtiketi(t, { gorunum = 'yervar' } = {}) {
  if (gorunum === 'klasik') return t.durum === 'bos' ? 'Boş' : 'Dolu görünüyor';
  return { bos: 'Boş', rezerve: 'Rezerve', dolu: 'Dolu', molada: 'Molada' }[t.durum] || 'Dolu';
}

/** Masa özellikleri, yazıyla: ["Sessiz bölge", "Prizli", "Cam kenarı (Doğu)", "Şu an güneş almıyor"] */
export function ozellikListesi(t) {
  const o = [];
  if (sessizMi(t)) o.push('Sessiz bölge');
  if (t.priz) o.push('Prizli');
  if (t.camKenari) o.push(CEPHE_AD[yon(t)] ? `Cam kenarı (${CEPHE_AD[yon(t)]})` : 'Cam kenarı');
  if (typeof t.gunesli === 'boolean') o.push(t.gunesli ? 'Şu an güneş alıyor' : 'Şu an güneş almıyor');
  return o;
}
export const ozellikMetni = (t) => ozellikListesi(t).join(' · ');

/**
 * Tek salonun krokisini `el` içine çizer (kat parametresi yok sayılır).
 * @param {{tables: object[], mod?: 'ogrenci'|'gorevli', gorunum?: 'yervar'|'klasik',
 *          seciliIds?: string[], oneriIds?: string[], benimIds?: string[],
 *          tiklanabilir?: (t)=>boolean, onMasa?: (t)=>void}} o
 */
export function krokiCiz(el, o) {
  const { mod = 'gorevli', gorunum = 'yervar' } = o;
  const masalar = o.tables;
  const secili = new Set(o.seciliIds || []);
  const oneri = new Set(o.oneriIds || []);
  const benim = new Set(o.benimIds || []);
  const tiklanabilir = o.tiklanabilir || (() => true);

  const camlar = [...new Set(masalar.filter((t) => t.camKenari && CEPHE_AD[yon(t)]).map(yon))];

  // Sessiz bölge: her sessiz masanın arkasına yumuşak bir hücre (birleşince bölge görünür)
  const masaliDuzen = masalar.some((t) => t.masaNo != null);
  const sessizHtml = masaliDuzen ? '' : masalar.filter(sessizMi).map((t) =>
    `<i class="sessiz-hucre" style="left:${t.x}%;top:${t.y}%"></i>`).join('');
  const sessizEtiket = !masaliDuzen && masalar.some(sessizMi) ? '<span class="sessiz-etiket" aria-hidden="true">🤫 Sessiz bölge: Masa 1–2</span>' : '';

  // Masa gövdeleri: aynı masaNo'lu koltukların ortasında büyük yuvarlak köşeli dikdörtgen
  const gruplar = new Map();
  for (const t of masalar) {
    if (t.masaNo == null) continue;
    if (!gruplar.has(t.masaNo)) gruplar.set(t.masaNo, []);
    gruplar.get(t.masaNo).push(t);
  }
  const govdeHtml = [...gruplar.entries()].map(([no, k]) => {
    const cx = k.reduce((s, t) => s + t.x, 0) / k.length;
    const cy = k.reduce((s, t) => s + t.y, 0) / k.length;
    const bos = k.filter((t) => t.durum === 'bos').length;
    return `<div class="masa-govde${k.some(sessizMi) ? ' sessiz-masa' : ''}" style="left:${cx}%;top:${cy}%" aria-hidden="true"><b>${k.some(sessizMi) ? '🤫 ' : ''}Masa ${no}</b><small>${bos}/${k.length} boş</small></div>`;
  }).join('');
  const koridorHtml = masaliDuzen ? '<span class="koridor-etiket" aria-hidden="true">orta koridor</span>' : '';

  const masaHtml = masalar.map((t) => {
    const sinif = ['masa', masaSinifi(t, { gorunum })];
    if (benim.has(t.id)) sinif.push('benim');
    if (t.ileriRezerve && t.durum === 'bos') sinif.push('ileri');
    if (!tiklanabilir(t)) sinif.push('kapali');
    if (secili.has(t.id)) sinif.push('secili');
    if (oneri.has(t.id)) sinif.push('oneri');
    const durum = masaEtiketi(t, { gorunum }).toLocaleLowerCase('tr');
    const ozellik = ozellikListesi(t).map((s) => s.toLocaleLowerCase('tr')).join(', ');
    const etiket = `${t.masaNo != null ? `Masa ${t.masaNo}, koltuk ${t.id}` : t.id}, ${durum}${t.ileriRezerve && t.durum === 'bos' ? ', ileri saatte rezerve' : ''}${benim.has(t.id) ? ', senin masan' : ''}${oneri.has(t.id) ? ', yapay zekâ önerisi' : ''}, ${ozellik}`;
    return `<button type="button" class="${sinif.join(' ')}" style="left:${t.x}%;top:${t.y}%" data-id="${h(t.id)}" aria-label="${h(etiket)}"${
      secili.has(t.id) ? ' aria-pressed="true"' : ''}>${h(t.id)}</button>`;
  }).join('');

  el.innerHTML = `<div class="kroki ${mod}${masaliDuzen ? ' masali' : ''}" role="group" aria-label="A Blok salon planı: ${gruplar.size || ''} masa, ${masalar.length} koltuk">
    ${camlar.map((c) => `<div class="cam ${c}" aria-hidden="true"></div><span class="kenar-etiket ${c}">🪟 ${CEPHE_AD[c]} pencere</span>`).join('')}
    <div class="kapi" aria-hidden="true"></div><span class="kenar-etiket giris">🚪 Giriş</span>
    <div class="kroki-ic">${sessizHtml}${govdeHtml}${koridorHtml}${masaHtml}</div>
    ${sessizEtiket}
  </div>`;

  el.onclick = (e) => {
    const b = e.target.closest('.masa');
    if (!b || !o.onMasa) return;
    const t = masalar.find((m) => m.id === b.dataset.id);
    if (t) o.onMasa(t);
  };
}

/** Lejantı çizer (haritanın hemen ÜSTÜNDE, her zaman 4 renk). */
export function lejantCiz(ul, { mod = 'gorevli', gorunum = 'yervar', oneriVar = false } = {}) {
  const ogeler = gorunum === 'klasik'
    ? [['bos', 'Boş'], ['dolu', 'Dolu görünüyor']]
    : [['bos', 'Boş'], ['rezerve', 'Rezerve'], ['dolu', 'Dolu'], ['molada', 'Molada']];
  if (mod === 'ogrenci') ogeler.push(['benim', 'Senin koltuğun (çerçeveli)']);
  if (oneriVar) ogeler.push(['oneri-ornek', 'Yapay zekâ önerisi']);
  ogeler.push(['ileri-ornek', '🕒 İleri saatte rezerve']);
  ogeler.push(['sessiz-ornek', '🤫 Sessiz bölge (Masa 1–2)']);
  ul.innerHTML = ogeler.map(([s, ad]) => `<li><i class="lejant-renk ${s}" aria-hidden="true"></i>${ad}</li>`).join('');
}

// "Klasikte X masa dolu görünüyor, aslında Y tanesi eşyalı boş." (sadece görevli paneli)
export function klasikSatiri(tables) {
  const dolu = tables.filter((t) => t.durum !== 'bos').length;
  const esyali = tables.filter((t) => t.esyaliBos || t.durum === 'supheli').length;
  return `Klasikte <b>${dolu}</b> masa dolu görünüyor, aslında <b>${esyali}</b> tanesinde eşya var ama kimse yok.`;
}

// Kat sekmesi / görünüm anahtarı (segment butonlar)
export function segmentBagla(kap, deger, onDegis) {
  const guncelle = (v) => {
    for (const b of kap.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.deger === String(v)));
  };
  guncelle(deger);
  kap.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-deger]');
    if (!b) return;
    guncelle(b.dataset.deger);
    onDegis(b.dataset.deger);
  });
  return guncelle;
}
