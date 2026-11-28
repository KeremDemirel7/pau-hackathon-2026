// YerVar — kat planı (kroki) çizimi. Öğrenci (index.html) ve görevli (staff.html) sayfası paylaşır.
import { depo, h, MASA_DURUM } from './api.js';

const GORUNUM = 'yervar.gorunum';
export const gorunumAl = () => (depo.al(GORUNUM) === 'klasik' ? 'klasik' : 'yervar');
export const gorunumYaz = (g) => depo.yaz(GORUNUM, g);

// Masanın görünüme göre renk sınıfı
export function masaSinifi(t, gorunum) {
  if (gorunum === 'klasik') return t.durum === 'bos' ? 'bos' : 'dolu';
  if (t.durum === 'supheli') return 'supheli';
  if (t.esyaliBos) return 'esyali';
  return t.durum;
}

export function masaEtiketi(t, gorunum = 'yervar') {
  if (gorunum === 'klasik') return t.durum === 'bos' ? 'Boş' : 'Dolu';
  if (t.durum === 'supheli') return 'Şüpheli (eşyalı boş)';
  if (t.esyaliBos) return 'Eşyalı boş';
  return MASA_DURUM[t.durum] || t.durum;
}

export function ozellikListesi(t) {
  const o = [];
  if (t.priz) o.push('⚡ Priz');
  if (t.camKenari) o.push('🪟 Cam kenarı');
  if (t.gunesli) o.push('☀ Şu an güneşli');
  if (t.sessizBolge) o.push('🤫 Sessiz bölge');
  return o;
}

const CEPHE_KISA = { kuzey: 'k', guney: 'g', dogu: 'd', bati: 'b' };

/**
 * Bir katın krokisini `el` içine çizer.
 * @param {HTMLElement} el
 * @param {{tables: object[], kat: number, gorunum: string, seciliIds?: string[], oneriIds?: string[],
 *          benimIds?: string[], tiklanabilir?: (t)=>boolean, onMasa?: (t)=>void}} o
 */
export function krokiCiz(el, o) {
  const { kat, gorunum } = o;
  const masalar = o.tables.filter((t) => t.kat === kat);
  const secili = new Set(o.seciliIds || []);
  const oneri = new Set(o.oneriIds || []);
  const benim = new Set(o.benimIds || []);
  const tiklanabilir = o.tiklanabilir || (() => true);

  // Cam kenarı duvarlar: o katta camKenari masası olan cepheler
  const camlar = new Set(masalar.filter((t) => t.camKenari && CEPHE_KISA[t.cephe]).map((t) => t.cephe));

  // Sessiz bölge: sessizBolge masalarının sınır kutusu (+ pay)
  let sessizHtml = '';
  const sessiz = masalar.filter((t) => t.sessizBolge);
  if (sessiz.length) {
    const pay = 7;
    const x1 = Math.max(-4, Math.min(...sessiz.map((t) => t.x)) - pay);
    const x2 = Math.min(104, Math.max(...sessiz.map((t) => t.x)) + pay);
    const y1 = Math.max(-4, Math.min(...sessiz.map((t) => t.y)) - pay - 3);
    const y2 = Math.min(104, Math.max(...sessiz.map((t) => t.y)) + pay);
    sessizHtml = `<div class="sessiz" style="left:${x1}%;top:${y1}%;width:${x2 - x1}%;height:${y2 - y1}%"><span>Sessiz Bölge</span></div>`;
  }

  const masaHtml = masalar.map((t) => {
    const sinif = ['masa', masaSinifi(t, gorunum)];
    if (!tiklanabilir(t)) sinif.push('kapali');
    if (secili.has(t.id)) sinif.push('secili');
    else if (oneri.has(t.id)) sinif.push('oneri');
    else if (benim.has(t.id)) sinif.push('benim');
    const ozellik = ozellikListesi(t).map((s) => s.slice(2).trim()).join(', ');
    const etiket = `${t.id}, ${masaEtiketi(t, gorunum)}${ozellik ? ', ' + ozellik : ''}`;
    const esyali = gorunum === 'yervar' && (t.esyaliBos || t.durum === 'supheli');
    return `<button type="button" class="${sinif.join(' ')}" style="left:${t.x}%;top:${t.y}%" data-id="${h(t.id)}" aria-label="${h(etiket)}">${h(t.id)}${
      t.gunesli ? '<i class="gunes-i" aria-hidden="true">☀</i>' : ''}${
      t.priz ? '<i class="priz-i" aria-hidden="true">⚡</i>' : ''}${
      esyali ? '<i class="canta-i" aria-hidden="true">🎒</i>' : ''}</button>`;
  }).join('');

  el.innerHTML = `<div class="kroki" role="group" aria-label="${kat}. kat planı">
    ${[...camlar].map((c) => `<div class="cam ${c}" aria-hidden="true"></div>`).join('')}
    <span class="cephe k" aria-hidden="true">K</span><span class="cephe g" aria-hidden="true">G</span>
    <span class="cephe d" aria-hidden="true">D</span><span class="cephe b" aria-hidden="true">B</span>
    ${kat === 1 ? '<div class="kapi"><span>🚪 Kapı</span></div>' : ''}
    <div class="kroki-ic">${sessizHtml}${masaHtml}</div>
  </div>`;

  el.onclick = (e) => {
    const b = e.target.closest('.masa');
    if (!b || !o.onMasa) return;
    const t = masalar.find((m) => m.id === b.dataset.id);
    if (t) o.onMasa(t);
  };
}

export function lejantCiz(ul, gorunum) {
  const ogeler = gorunum === 'klasik'
    ? [['var(--bos)', 'Boş'], ['var(--dolu)', 'Dolu görünüyor']]
    : [['var(--bos)', 'Boş'], ['var(--rezerve)', 'Rezerve'], ['var(--dolu)', 'Dolu'], ['var(--molada)', 'Molada'],
       ['var(--supheli)', 'Şüpheli'], ['var(--esyali)', '🎒 Eşyalı boş']];
  ul.innerHTML = ogeler.map(([renk, ad]) => `<li><i style="background:${renk}"></i>${ad}</li>`).join('')
    + '<li>☀ Güneşli</li><li>⚡ Priz</li>';
}

// "Klasikte X masa dolu görünüyor, aslında Y tanesi eşyalı boş."
export function klasikSatiri(tables) {
  const dolu = tables.filter((t) => t.durum !== 'bos').length;
  const esyali = tables.filter((t) => t.esyaliBos).length;
  return `Klasikte <b>${dolu}</b> masa dolu görünüyor, aslında <b>${esyali}</b> tanesi eşyalı boş.`;
}

// Kat seçici + Klasik/YerVar anahtarı (segment butonlar)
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
