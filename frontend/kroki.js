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

/** Masanın renk sınıfı (mod + görünüm + kullanıcının masaları) */
export function masaSinifi(t, { mod = 'gorevli', gorunum = 'yervar', benim = false } = {}) {
  if (mod === 'ogrenci') {
    if (benim) return 'benim';
    return t.durum === 'bos' ? 'bos' : 'dolu-gri';
  }
  if (gorunum === 'klasik') return t.durum === 'bos' ? 'bos' : 'dolu';
  if (t.durum === 'supheli' || t.esyaliBos) return 'supheli';
  return t.durum; // bos | rezerve | dolu | molada
}

/** Masanın durumunun yazılı adı (mod'a göre) */
export function masaEtiketi(t, { mod = 'gorevli', gorunum = 'yervar', benim = false } = {}) {
  if (mod === 'ogrenci') {
    if (benim) return 'Senin masan';
    return t.durum === 'bos' ? 'Boş' : 'Dolu';
  }
  if (gorunum === 'klasik') return t.durum === 'bos' ? 'Boş' : 'Dolu görünüyor';
  if (t.durum === 'supheli' || t.esyaliBos) return 'Şüpheli (eşya var, kişi yok)';
  return { bos: 'Boş', rezerve: 'Rezerve', dolu: 'Dolu', molada: 'Molada' }[t.durum] || t.durum;
}

/** Masa özellikleri, yazıyla: ["Sessiz bölge", "Prizli", "Cam kenarı (Doğu)", "Şu an güneş almıyor"] */
export function ozellikListesi(t) {
  const o = [];
  if (t.sessizBolge) o.push('Sessiz bölge');
  if (t.priz) o.push('Prizli');
  if (t.camKenari) o.push(CEPHE_AD[t.cephe] ? `Cam kenarı (${CEPHE_AD[t.cephe]})` : 'Cam kenarı');
  o.push(t.gunesli ? 'Şu an güneş alıyor' : 'Şu an güneş almıyor');
  return o;
}
/** "Sessiz bölge · Prizli · Cam kenarı (Doğu) · Şu an güneş almıyor" */
export const ozellikMetni = (t) => ozellikListesi(t).join(' · ');

/**
 * Bir katın krokisini `el` içine çizer.
 * @param {HTMLElement} el
 * @param {{tables: object[], kat: number, mod?: 'ogrenci'|'gorevli', gorunum?: 'yervar'|'klasik',
 *          seciliIds?: string[], oneriIds?: string[], benimIds?: string[],
 *          tiklanabilir?: (t)=>boolean, onMasa?: (t)=>void}} o
 */
export function krokiCiz(el, o) {
  const { kat, mod = 'gorevli', gorunum = 'yervar' } = o;
  const masalar = o.tables.filter((t) => t.kat === kat);
  const secili = new Set(o.seciliIds || []);
  const oneri = new Set(o.oneriIds || []);
  const benim = new Set(o.benimIds || []);
  const tiklanabilir = o.tiklanabilir || (() => true);

  // Pencere tarafları: o katta cam kenarı masası olan cepheler
  const camlar = [...new Set(masalar.filter((t) => t.camKenari && CEPHE_AD[t.cephe]).map((t) => t.cephe))];

  // Sessiz bölge alanı: sessizBolge masalarının sınır kutusu (+ pay)
  let sessizHtml = '';
  const sessiz = masalar.filter((t) => t.sessizBolge);
  if (sessiz.length) {
    const pay = 7;
    const x1 = Math.max(-4, Math.min(...sessiz.map((t) => t.x)) - pay);
    const x2 = Math.min(104, Math.max(...sessiz.map((t) => t.x)) + pay);
    const y1 = Math.max(-4, Math.min(...sessiz.map((t) => t.y)) - pay - 4);
    const y2 = Math.min(104, Math.max(...sessiz.map((t) => t.y)) + pay);
    sessizHtml = `<div class="sessiz" style="left:${x1}%;top:${y1}%;width:${x2 - x1}%;height:${y2 - y1}%"><span>🤫 Sessiz bölge</span></div>`;
  }

  const masaHtml = masalar.map((t) => {
    const benimMi = benim.has(t.id) || (mod === 'ogrenci' && secili.has(t.id));
    const sinif = ['masa', masaSinifi(t, { mod, gorunum, benim: benimMi })];
    if (!tiklanabilir(t)) sinif.push('kapali');
    if (secili.has(t.id)) sinif.push('secili');
    if (oneri.has(t.id)) sinif.push('oneri');
    const durum = masaEtiketi(t, { mod, gorunum, benim: benimMi }).toLocaleLowerCase('tr');
    const ozellik = ozellikListesi(t).map((s) => s.toLocaleLowerCase('tr')).join(', ');
    const etiket = `${t.id}, ${durum}${oneri.has(t.id) ? ', yapay zekâ önerisi' : ''}, ${ozellik}`;
    return `<button type="button" class="${sinif.join(' ')}" style="left:${t.x}%;top:${t.y}%" data-id="${h(t.id)}" aria-label="${h(etiket)}"${
      secili.has(t.id) ? ' aria-pressed="true"' : ''}>${h(t.id)}</button>`;
  }).join('');

  el.innerHTML = `<div class="kroki ${mod}" role="group" aria-label="${kat}. kat planı">
    ${camlar.map((c) => `<div class="cam ${c}" aria-hidden="true"></div><span class="kenar-etiket ${c}">🪟 Pencere tarafı (${CEPHE_AD[c]})</span>`).join('')}
    ${kat === 1 ? '<div class="kapi" aria-hidden="true"></div><span class="kenar-etiket giris">🚪 Giriş</span>' : ''}
    <div class="kroki-ic">${sessizHtml}${masaHtml}</div>
  </div>`;

  el.onclick = (e) => {
    const b = e.target.closest('.masa');
    if (!b || !o.onMasa) return;
    const t = masalar.find((m) => m.id === b.dataset.id);
    if (t) o.onMasa(t);
  };
}

/**
 * Lejantı çizer. Haritanın hemen ÜSTÜNDE kullanılmalı.
 * @param {HTMLElement} ul
 * @param {{mod?: 'ogrenci'|'gorevli', gorunum?: 'yervar'|'klasik', oneriVar?: boolean}} o
 */
export function lejantCiz(ul, { mod = 'gorevli', gorunum = 'yervar', oneriVar = false } = {}) {
  let ogeler;
  if (mod === 'ogrenci') {
    ogeler = [['bos', 'Boş'], ['dolu-gri', 'Dolu'], ['benim', 'Senin masan / seçimin']];
  } else if (gorunum === 'klasik') {
    ogeler = [['bos', 'Boş'], ['dolu', 'Dolu görünüyor']];
  } else {
    ogeler = [['bos', 'Boş'], ['rezerve', 'Rezerve'], ['dolu', 'Dolu'], ['molada', 'Molada'],
      ['supheli', 'Şüpheli (eşya var, kişi yok)']];
  }
  if (oneriVar) ogeler.push(['oneri-ornek', 'Yapay zekâ önerisi (parlayan)']);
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
