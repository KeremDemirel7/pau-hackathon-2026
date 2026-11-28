// YerVar — öğrenci uygulaması (index.html). DESIGN.md "13:05 SADELEŞTİRME" bölümüne göre.
import {
  api, toast, hataGoster, h, saatYaz, simdi, skorBandi, skorRozeti, SEVIYE, sayacBaslat, yoklama,
  kullaniciId, goreliZaman, depo, sureYaz,
} from './api.js';
import { krokiCiz, lejantCiz, segmentBagla, ozellikMetni } from './kroki.js';
import { parseQuery, toQuery, validate, etiketler, alanKaldir, tercihAdi, BOS_FILTRE, bosMu } from './filters.js';

const $ = (s) => document.querySelector(s);

const D = {
  user: null,
  tables: [],
  doluluk: null,
  bildirimler: [],
  rez: { tur: 'anlik', sureSaat: 2, baslangic: '' }, // rezervasyon formu
  sikKat: '',            // şikâyet kategorisi
  gorulenBildirim: null, // toast için görülmüş bildirim id'leri
  filtre: validate(BOS_FILTRE), // TEK DURUM: her zaman validate()'ten geçmiş tam filtre (URL ile aynı)
  sonKisi: 2,            // Grup etiketi açılınca kullanılacak kişi sayısı
  oneriler: null,        // null = sorulmadı, [] = sonuç yok
  gevsetildi: [],        // vazgeçilen tercihler
  neden: '',             // sohbet cevabının açıklaması (hızlı etiket yolunda boş)
  sonIstek: '',          // son sohbet metni
  oneriOdak: 0,          // büyük kartta gösterilen öneri
  aiYukleniyor: false,
  aiNo: 0,               // eski cevapları yok saymak için istek sayacı
  panel: null,           // { mod: 'secim', tableIds } | { mod: 'ilerleme' }
  panelImza: '',
  oneriImza: '',
  oturumImza: '',
  rezsizOneri: null,     // { sessionId, oneriler }
  sonGorulen: 0,
  acilistaGorulen: 0,
  sekme: 'harita',
  sonHata: '',
};

const AKTIF_DURUMLAR = ['rezerve', 'iceride', 'oturuyor', 'molada', 'cikti'];
const aktifOturum = () => {
  const s = D.user?.aktifOturum;
  return s && AKTIF_DURUMLAR.includes(s.durum) ? s : null;
};
const benimMasalarim = () => {
  const s = aktifOturum();
  return s?.tableId ? [s.tableId, ...(s.grupMasalari || [])] : [];
};
const masaBul = (id) => D.tables.find((t) => t.id === id);
const qrLink = (tur, id, metin) =>
  `<a class="qr-link" href="scan.html?type=${tur}${id ? `&id=${encodeURIComponent(id)}` : ''}">${metin}</a>`;

// ================= Başlatma =================
function girisHatasi() {
  $('#uygulama').hidden = true;
  $('#sekmeler').hidden = true;
  $('#giris').hidden = false;
}

let yoklayici;
function uygulamaBaslat() {
  $('#uygulama').hidden = false;
  $('#sekmeler').hidden = false;
  D.sonGorulen = Number(depo.al(`yervar.sonGorulen.${kullaniciId()}`, '0')) || 0;
  sekmeGec(location.hash.slice(1) || 'harita', false);
  // Paylaşılabilir link: /?priz=1&sessiz=1#harita → aynı öneri
  const urlFiltre = parseQuery(location.search);
  if (!bosMu(urlFiltre)) filtreUygula(urlFiltre);
  sayacBaslat();
  yoklayici = yoklama(yenile, 3000);
}

// ================= Yoklama =================
async function yenile() {
  const [me, tablolar, bildirim] = await Promise.allSettled([
    api('GET', '/api/me'),
    api('GET', '/api/tables'),
    api('GET', '/api/notifications'),
  ]);
  if (me.status === 'rejected' && (me.reason?.durum === 401 || me.reason?.durum === 404)) {
    yoklayici?.durdur();
    girisHatasi();
    return;
  }
  const hata = [me, tablolar, bildirim].find((r) => r.status === 'rejected');
  if (hata && hata.reason?.message !== D.sonHata) hataGoster(hata.reason);
  D.sonHata = hata ? hata.reason?.message : '';

  if (me.status === 'fulfilled') D.user = me.value;
  if (tablolar.status === 'fulfilled') {
    D.tables = tablolar.value.tables || [];
    D.doluluk = tablolar.value.doluluk || null;
  }
  if (bildirim.status === 'fulfilled') { D.bildirimler = bildirim.value || []; yeniBildirimToast(); }
  hepsiniCiz();
}

function hepsiniCiz() {
  ustCiz();
  oneriKartCiz();
  haritaCiz();
  panelCiz();
  oturumCiz();
  skorCiz();
  sikayetCiz();
  bildirimCiz();
}

// ================= Sekmeler =================
const SEKMELER = ['harita', 'oturum', 'sikayet', 'bildirim'];
function sekmeGec(ad, ciz = true) {
  if (!SEKMELER.includes(ad)) ad = 'harita';
  D.sekme = ad;
  for (const s of SEKMELER) $(`#sekme-${s}`).hidden = s !== ad;
  for (const b of document.querySelectorAll('.sekme-btn')) {
    if (b.dataset.sekme === ad) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  history.replaceState(null, '', `#${ad}`);
  if (ad === 'bildirim') D.acilistaGorulen = D.sonGorulen;
  if (ciz) hepsiniCiz();
  window.scrollTo({ top: 0 });
}
$('#sekmeler').addEventListener('click', (e) => {
  const b = e.target.closest('.sekme-btn');
  if (b) sekmeGec(b.dataset.sekme);
});
addEventListener('hashchange', () => sekmeGec(location.hash.slice(1)));

// ================= Üst çubuk + güven açıklaması =================
function ustCiz() {
  if (!D.user) return;
  const u = D.user;
  $('#ust-skor').innerHTML = skorRozeti(u.guvenSkoru);
  $('#ust-skor').setAttribute('aria-label', `Güven skorun ${u.guvenSkoru}. Ne anlama geldiğini gör`);
  $('#ust-ad').textContent = u.ad;
  if ($('#guven-panel').open) guvenCiz();
}

const KADEME_TABLO = [
  ['80–100', 'Güvenilir', '30 dk'],
  ['60–79', 'İyi', '50 dk'],
  ['40–59', 'Orta', '1,5 saat'],
  ['20–39', 'Düşük', '4 saat'],
  ['0–19', 'Kritik', '12 saat'],
];
const PUAN_OLAYLARI = [
  ['Rezervasyona gelmemek (yanma)', '−5', 'eksi'],
  ['Mola aşımı (tolerans sonrası boşaltma)', '−5', 'eksi'],
  ['Mola uzatma', '−1', 'eksi'],
  ['Doğrulanmış şikâyet', '−10', 'eksi'],
  ['Sorunsuz biten oturum', '+2', 'arti'],
];
const GUVEN_ACIKLAMA = 'Güven skorun 100 puandan başlar. Kurallara uydukça yüksek kalır; puan düşürücü bir olaydan sonra skoruna göre bir süre yeni rezervasyon yapamazsın.';
const dkYaz = (dk) => (dk >= 60 ? `${String(dk / 60).replace('.', ',')} saat` : `${dk} dk`);

function puanGecmisiHtml(u) {
  const g = u.puanGecmisi || [];
  if (!g.length) return '<p class="soluk kucuk">Henüz puan değişikliği yok.</p>';
  return `<ul class="puan-gecmis">${g.slice(0, 12).map((p) => {
    const d = Number(p.degisim) || 0;
    return `<li><span class="pg-saat">${h(saatYaz(p.zaman))}</span><span class="pg-sebep">${h(p.sebep)}</span><b class="${d < 0 ? 'eksi' : 'arti'}">${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}</b></li>`;
  }).join('')}</ul>`;
}
function kademeBilgiHtml(u) {
  const k = u.kademe;
  return `${k ? `<p class="skor-etiket">Kademe: <b>${h(k.ad)}</b> · Yasak: ${h(dkYaz(k.yasakDk))}</p>` : ''}
    ${u.sonrakiKademeIcin != null ? `<p class="kucuk">Sonraki kademeye <b>${h(u.sonrakiKademeIcin)}</b> puan</p>` : '<p class="kucuk">En üst kademedesin.</p>'}`;
}

function guvenCiz() {
  const u = D.user;
  if (!u) return;
  const kad = u.kademe?.ad;
  $('#guven-icerik').innerHTML = `
    <p class="sheet-ust">Güven skorun</p>
    <h2 class="sheet-baslik guven-baslik" id="guven-baslik">
      <span class="skor-sayi ${skorBandi(u.guvenSkoru)}">${h(u.guvenSkoru)}</span>${h(kad || '')}
    </h2>
    <p>${GUVEN_ACIKLAMA}</p>
    ${kademeBilgiHtml(u)}
    <h3 class="alt-baslik">Puan geçmişi</h3>
    ${puanGecmisiHtml(u)}
    <h3 class="alt-baslik">Puan nasıl değişir?</h3>
    <ul class="puan-olaylar">${PUAN_OLAYLARI.map(([ad, p, s]) => `<li><span>${ad}</span><b class="${s}">${p}</b></li>`).join('')}</ul>
    <h3 class="alt-baslik">Kademeler ve rezervasyon yasağı</h3>
    <table class="seviye-tablo">
      <caption class="gizli-etiket">Kademeler</caption>
      <thead><tr><th scope="col">Skor</th><th scope="col">Kademe</th><th scope="col">Yasak</th></tr></thead>
      <tbody>${KADEME_TABLO.map(([a, ad, y]) => `
        <tr class="${ad === kad ? 'sen' : ''}"><td class="sayi">${a}</td><td><b>${ad}</b>${ad === kad ? ' <span class="sen-rozet">Sen</span>' : ''}</td><td>${y}</td></tr>`).join('')}
      </tbody>
    </table>`;
}
function guvenAc() {
  guvenCiz();
  $('#guven-panel').showModal();
  $('#guven-panel').scrollTop = 0;
}
$('#ust-skor').addEventListener('click', guvenAc);

// ---- Alttan açılan paneller: closedby desteklemeyen tarayıcılar için arka plana dokununca kapat ----
for (const d of document.querySelectorAll('dialog.sheet')) {
  if ('closedBy' in HTMLDialogElement.prototype) continue;
  d.addEventListener('click', (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
  });
}

// ================= Öneri hattı: tek durum D.filtre, tek fonksiyon filtreUygula =================
// Hızlı etiketler LLM'e gitmez (GET /api/tables?…); sohbet POST /api/ai/recommend → query → aynı fonksiyon.
const HIZLI = ['priz', 'camKenari', 'sessiz', 'gunesAlmayan'];
const sadeMetin = (m) => String(m).replace(/^\S+\s+/, ''); // "🔌 Prizli" → "Prizli" (ekran okuyucu için)

const kisiGuncelle = segmentBagla($('#kisi-secici'), D.filtre.kisi > 1 ? D.filtre.kisi : 2, (v) => {
  D.sonKisi = Number(v);
  filtreUygula({ ...D.filtre, kisi: D.sonKisi });
});

/**
 * Tüm öneri akışı buradan geçer: validate → toQuery → adres çubuğu → (q varsa) GET /api/tables?q.
 * `oneriler` verilirse (sohbet cevabı) ekstra istek atılmaz; URL/etiket/state yine aynı yoldan güncellenir.
 */
async function filtreUygula(filtre, { neden = '', oneriler, gevsetildi } = {}) {
  const f = validate(filtre);
  const q = toQuery(f);
  D.filtre = f;
  D.neden = neden || '';
  D.oneriOdak = 0;
  history.replaceState(null, '', (q ? `?${q}` : location.pathname) + location.hash);
  const no = ++D.aiNo;
  aiDurum(false);
  etiketleriCiz();
  aktifFiltreCiz();

  if (!q) {
    D.oneriler = null;
    D.gevsetildi = [];
  } else if (Array.isArray(oneriler)) {
    D.oneriler = oneriler;
    D.gevsetildi = gevsetildi || [];
  } else {
    try {
      const c = await api('GET', `/api/tables?${q}`);
      if (no !== D.aiNo) return;
      if (Array.isArray(c.tables)) D.tables = c.tables;
      if (c.doluluk) D.doluluk = c.doluluk;
      D.oneriler = Array.isArray(c.oneriler) ? c.oneriler : [];
      D.gevsetildi = Array.isArray(c.gevsetildi) ? c.gevsetildi : [];
      if (c.filtre) { D.filtre = validate(c.filtre); etiketleriCiz(); aktifFiltreCiz(); }
      } catch (err) {
      if (no !== D.aiNo) return;
      hataGoster(err);
      D.oneriler = null;
      D.gevsetildi = [];
    }
  }
  oneriKartCiz();
  haritaCiz();
}

function etiketleriCiz() {
  for (const b of document.querySelectorAll('#etiketler .etiket')) {
    const alan = b.dataset.etiket;
    const secili = alan === 'grup' ? D.filtre.kisi > 1 : D.filtre[alan] === true;
    b.setAttribute('aria-pressed', String(secili));
    if (alan === 'grup') b.lastChild.textContent = secili ? ` ${D.filtre.kisi} kişi` : ' Grup (2–4 kişi)';
  }
  $('#grup-secim').hidden = !(D.filtre.kisi > 1);
  if (D.filtre.kisi > 1) kisiGuncelle(D.filtre.kisi);
  const son = $('#son-istek');
  son.hidden = !D.sonIstek;
  son.textContent = D.sonIstek ? `Son isteğin: “${D.sonIstek}”` : '';
}

function aktifFiltreCiz() {
  const kap = $('#aktif-filtre');
  const liste = etiketler(D.filtre);
  kap.hidden = !liste.length;
  kap.innerHTML = liste.length ? `<span class="aktif-baslik">Aranan:</span>${liste.map((e) =>
    `<button type="button" class="filtre-cip" data-kaldir="${h(e.alan)}" aria-label="${h(sadeMetin(e.metin))} filtresini kaldır">${h(e.metin)}<span class="cip-x" aria-hidden="true">✕</span></button>`).join('')}
    <button type="button" class="metin-btn" data-temizle>Tümünü temizle</button>` : '';
}

$('#etiketler').addEventListener('click', (e) => {
  const b = e.target.closest('.etiket');
  if (!b) return;
  const alan = b.dataset.etiket;
  const f = { ...D.filtre };
  if (alan === 'grup') f.kisi = f.kisi > 1 ? 1 : (D.sonKisi || 2);
  else if (HIZLI.includes(alan)) f[alan] = f[alan] === true ? null : true;
  filtreUygula(f);
});

function filtreTemizle() {
  D.sonIstek = '';
  $('#ai-metin').value = '';
  filtreUygula(BOS_FILTRE);
}

function filtreTiklama(e) {
  const k = e.target.closest('[data-kaldir]');
  if (k) { filtreUygula(alanKaldir(D.filtre, k.dataset.kaldir)); return true; }
  if (e.target.closest('[data-temizle]')) { filtreTemizle(); return true; }
  return false;
}
$('#aktif-filtre').addEventListener('click', filtreTiklama);

$('#ai-form').addEventListener('submit', (e) => {
  e.preventDefault();
  $('#ai-metin').blur();
  sohbetGonder();
});

function aiDurum(yukleniyor) {
  D.aiYukleniyor = yukleniyor;
  $('#ai-form').setAttribute('aria-busy', String(yukleniyor));
  $('#ai-btn').textContent = yukleniyor ? 'Arıyor…' : 'Öner';
}

async function sohbetGonder() {
  const metin = $('#ai-metin').value.trim();
  if (!metin) {
    if (!bosMu(D.filtre)) filtreUygula(D.filtre);
    else toast('Nasıl bir yer aradığını yaz ya da bir etikete dokun.');
    return;
  }
  const no = ++D.aiNo;
  aiDurum(true);
  oneriKartCiz();
  try {
    const c = await api('POST', '/api/ai/recommend', { metin, oncekiFiltre: D.filtre });
    if (no !== D.aiNo) return;
    D.sonIstek = metin;
    $('#ai-metin').value = '';
    const yeni = typeof c?.query === 'string' ? parseQuery(c.query) : validate(c?.filtre);
    await filtreUygula(yeni, { neden: c?.neden, oneriler: c?.oneriler, gevsetildi: c?.gevsetildi });
  } catch (err) {
    if (no !== D.aiNo) return;
    hataGoster(err);
    aiDurum(false);
    D.oneriImza = '';
    oneriKartCiz();
  }
}

// ---- Rezervasyon engeli (sunucu da kontrol eder) ----
function rezervEngel() {
  const u = D.user;
  if (!u) return 'Bilgilerin yükleniyor…';
  const s = aktifOturum();
  if (s && !(s.durum === 'iceride' && !s.tableId)) return 'Zaten aktif bir oturumun var. Ayrıntılar Oturumum sekmesinde.';
  if (u.cezaBitis && Date.parse(u.cezaBitis) > simdi()) return `Rezervasyon yasağın var: ${saatYaz(u.cezaBitis)}'e kadar.`;
  return '';
}
const ayirMetni = (n) => (n > 1 ? 'Bu masaları ayır' : 'Bu masayı ayır');
const masaAdi = (ids) => ids.join(' · ');
const tercihMetni = (alan) => tercihAdi(alan, D.filtre[alan]);

function eslesmeHtml(o) {
  const var_ = (o.eslesen || []).map((a) => `<li class="var"><span class="isaret" aria-hidden="true">✓</span>${h(tercihMetni(a))}<span class="gizli-etiket"> (uyuyor)</span></li>`);
  const yok = (o.eslesmeyen || []).map((a) => `<li class="yok"><span class="isaret" aria-hidden="true">✗</span>${h(tercihMetni(a))}<span class="gizli-etiket"> (uymuyor)</span></li>`);
  return var_.length || yok.length ? `<ul class="eslesme" aria-label="Tercihlerin">${[...var_, ...yok].join('')}</ul>` : '';
}

function oneriKartCiz() {
  const engel = rezervEngel();
  const imza = JSON.stringify([D.aiYukleniyor, D.oneriler, D.oneriOdak, D.filtre, D.neden, D.gevsetildi, engel,
    (D.oneriler || []).flatMap((o) => o.tableIds).map((id) => masaBul(id)?.durum)]);
  if (imza === D.oneriImza) return;
  D.oneriImza = imza;
  const kutu = $('#ai-sonuc');

  if (D.aiYukleniyor) {
    kutu.innerHTML = `<div class="neden-kart yukleniyor" role="status">
      <p class="ai-isaret">✨ Yapay zekâ önerisi</p>
      <p class="neden-metin">İsteğini anlıyorum, uygun masaları karşılaştırıyorum…</p>
      <div class="iskelet" aria-hidden="true"><i></i><i></i></div>
    </div>`;
    return;
  }
  if (!D.oneriler) { kutu.innerHTML = ''; return; }

  const baslik = `<p class="ai-isaret">${D.neden ? '✨ Yapay zekâ önerisi' : 'Sana en uygun masa'}</p>`;
  const nedenHtml = D.neden ? `<p class="neden-metin">${h(D.neden)}</p>` : '';
  const gevsek = (D.gevsetildi || []).map(tercihMetni);
  const gevsekHtml = gevsek.length
    ? `<p class="gevsetme-not"><b>Tüm tercihlerine uyan boş koltuk yok;</b> şunlardan vazgeçildi: ${h(gevsek.join(', '))}</p>` : '';

  if (!D.oneriler.length) {
    const zorunlu = etiketler(D.filtre).filter((e) => e.alan === 'kisi' || e.alan === 'kat');
    kutu.innerHTML = `<div class="neden-kart">
      ${D.neden ? baslik : ''}
      <h2 class="neden-masa kucuk-baslik">Bu koşullarda boş koltuk yok</h2>
      ${nedenHtml}
      <p class="neden-metin">${zorunlu.length ? 'Bu koşulu kaldırırsan boş koltuk bulunabilir:' : 'Yukarıdaki filtrelerden birini ✕ ile kaldırıp tekrar dene.'}</p>
      ${zorunlu.length ? `<div class="diger-oneriler">${zorunlu.map((e) =>
        `<button type="button" class="filtre-cip acik" data-kaldir="${h(e.alan)}" aria-label="${h(sadeMetin(e.metin))} filtresini kaldır">${h(e.metin)}<span class="cip-x" aria-hidden="true">✕</span></button>`).join('')}</div>` : ''}
    </div>`;
    return;
  }

  const o = D.oneriler[D.oneriOdak] || D.oneriler[0];
  const ilk = masaBul(o.tableIds[0]);
  const doluVar = o.tableIds.some((id) => masaBul(id) && masaBul(id).durum !== 'bos');
  const not = engel || (doluVar ? (o.tableIds.length > 1 ? 'Bu masalardan biri az önce doldu.' : 'Bu masa az önce doldu.') : '');
  const digerleri = D.oneriler.map((x, i) => [x, i]).filter(([, i]) => i !== D.oneriOdak);
  kutu.innerHTML = `<article class="neden-kart" aria-labelledby="neden-masa">
    ${baslik}
    <div class="neden-masa-satir">
      <h2 class="neden-masa" id="neden-masa">${h(masaAdi(o.tableIds))}</h2>
      <span class="neden-kat">${Number.isFinite(o.puan) ? `Uygunluk %${h(o.puan)}` : ''}</span>
    </div>
    ${eslesmeHtml(o)}
    ${nedenHtml}
    ${gevsekHtml}
    <button type="button" class="btn tam" data-ayir ${not ? 'disabled aria-describedby="neden-not"' : ''}>${ayirMetni(o.tableIds.length)}</button>
    ${not ? `<p class="engel-not" id="neden-not">${h(not)}</p>` : ''}
    ${doluVar && !engel ? '<button type="button" class="btn ikincil tam" data-yeniden>Yeniden öner</button>' : ''}
    ${digerleri.length ? `<div class="diger-oneriler"><span>Diğer seçenekler:</span>${digerleri.map(([x, i]) =>
      `<button type="button" class="oneri-cip" data-odak="${i}" aria-label="Diğer öneri ${h(masaAdi(x.tableIds))}, uygunluk yüzde ${h(x.puan)}: göster">${h(masaAdi(x.tableIds))}${Number.isFinite(x.puan) ? ` <span class="cip-puan">%${h(x.puan)} uygun</span>` : ''}</button>`).join('')}</div>` : ''}
  </article>`;
}

$('#ai-sonuc').addEventListener('click', (e) => {
  if (filtreTiklama(e)) return;
  if (e.target.closest('[data-yeniden]')) { filtreUygula(D.filtre); return; }
  const odak = e.target.closest('[data-odak]');
  if (odak) {
    D.oneriOdak = Number(odak.dataset.odak);
    oneriKartCiz();
    haritaCiz();
    return;
  }
  const ayir = e.target.closest('[data-ayir]');
  if (ayir) {
    const o = D.oneriler?.[D.oneriOdak];
    if (o) panelAc({ mod: 'secim', tableIds: o.tableIds });
  }
});

// ================= Harita =================
const odakMasalari = () => D.oneriler?.[D.oneriOdak]?.tableIds || [];

function haritaCiz() {
  const d = D.doluluk;
  if (d && d.toplam) {
    const yuzde = Math.round(((d.toplam - d.bos) / d.toplam) * 100);
    $('#doluluk-satir').innerHTML = `<b class="sayi">${d.bos} boş koltuk</b><span aria-hidden="true">·</span><span class="sayi">%${yuzde} dolu</span>
      <span class="doluluk-cubuk" aria-hidden="true"><i style="width:${yuzde}%"></i></span>`;
  }
  const oneriIds = odakMasalari();
  const benim = benimMasalarim();
  krokiCiz($('#kroki'), {
    tables: D.tables,
    mod: 'ogrenci',
    seciliIds: D.panel?.mod === 'secim' ? D.panel.tableIds : [],
    oneriIds,
    benimIds: benim,
    tiklanabilir: (t) => t.durum === 'bos' || benim.includes(t.id),
    onMasa: masaTiklandi,
  });
  lejantCiz($('#lejant'), { mod: 'ogrenci', oneriVar: oneriIds.length > 0 });
}

function masaTiklandi(t) {
  if (benimMasalarim().includes(t.id)) { panelAc({ mod: 'ilerleme' }); return; }
  if (t.durum !== 'bos') { toast(`${t.id} şu an ${t.durum === 'rezerve' ? 'rezerve' : t.durum === 'molada' ? 'molada' : 'dolu'}`); return; }
  const grup = (D.oneriler || []).find((o) => o.tableIds.length > 1 && o.tableIds.includes(t.id));
  panelAc({ mod: 'secim', tableIds: grup ? grup.tableIds : [t.id] });
}

// ================= Masa kartı (alttan açılan) =================
const masaPanel = $('#masa-panel');
function panelAc(p) {
  if (p.mod === 'secim') D.rez = { tur: 'anlik', sureSaat: D.rez.sureSaat || 2, baslangic: '' };
  D.panel = p;
  D.panelImza = '';
  panelCiz();
  if (!masaPanel.open) masaPanel.showModal();
  haritaCiz();
}
masaPanel.addEventListener('close', () => { D.panel = null; haritaCiz(); });

function panelCiz() {
  if (!D.panel) return;
  const html = D.panel.mod === 'secim' ? secimHtml(D.panel.tableIds) : ilerlemeHtml();
  const imza = html.replace(/(data-hedef="[^"]*">)[^<]*/g, '$1');
  if (imza === D.panelImza) return;
  D.panelImza = imza;
  $('#masa-icerik').innerHTML = html;
}

/** Bugün, şimdiki saatten sonra 30 dk'lık adımlar (simülasyon saatiyle). */
function saatSecenekleri() {
  const t = new Date(simdi());
  const gun = t.getDate();
  const d = new Date(t);
  d.setSeconds(0, 0);
  d.setMinutes(t.getMinutes() < 30 ? 30 : 60);
  const out = [];
  while (d.getDate() === gun && out.length < 24) { out.push(new Date(d)); d.setMinutes(d.getMinutes() + 30); }
  return out;
}
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function secimHtml(ids) {
  const masalar = ids.map(masaBul).filter(Boolean);
  if (!masalar.length) return '<p>Masa bulunamadı.</p>';
  const engel = rezervEngel();
  const oncedenOk = (D.user?.guvenSkoru ?? 0) >= 80;
  const f = D.rez;
  const slotlar = f.tur === 'onceden' ? saatSecenekleri() : [];
  if (f.tur === 'onceden' && !slotlar.some((x) => x.toISOString() === f.baslangic)) f.baslangic = slotlar[0]?.toISOString() || '';
  const dolu = f.tur === 'anlik' ? masalar.find((t) => t.durum !== 'bos') : null;
  // Seçilen saat + süre, koltuğun mevcut rezervasyonuyla (aradaki 20 dk dahil) çakışıyor mu?
  const bas = f.tur === 'onceden' ? Date.parse(f.baslangic) : simdi();
  const bit = bas + f.sureSaat * 3600000;
  let cakisma = '';
  if (Number.isFinite(bas)) {
    for (const t of masalar) {
      for (const r of t.rezervasyonlar || []) {
        const rb = Date.parse(r.baslangic); const re = Date.parse(r.bitis);
        if (bas < re && bit > rb - 20 * 60000) {
          const enGec = rb - 20 * 60000;
          cakisma = enGec > bas ? `Bu saat dolu, en geç ${hhmm(new Date(enGec))}'a kadar ayırabilirsin.` : `${t.id} bu saatte dolu (${hhmm(new Date(rb))}–${hhmm(new Date(re))} rezerve).`;
          break;
        }
      }
      if (cakisma) break;
    }
  }
  const not = engel || (dolu ? `${dolu.id} şu an dolu.` : '') || cakisma;
  // Koltuğun bugünkü takvimi: "Rezerve: 23:00–24:00" ve "Uygun: şimdi – 22:40" (kişi bilgisi yok)
  const takvimHtml = masalar.length === 1 ? (() => {
    const t0 = simdi();
    const gunSonu = new Date(t0); gunSonu.setHours(24, 0, 0, 0);
    const rez = (masalar[0].rezervasyonlar || []).map((r) => ({ b: Date.parse(r.baslangic), e: Date.parse(r.bitis) }))
      .filter((r) => r.e > t0 && r.b < gunSonu.getTime()).sort((a, b) => a.b - b.b);
    const satir = [];
    let imlec = t0;
    for (const r of rez) {
      const uygunSon = r.b - 20 * 60000;
      if (uygunSon - imlec >= 30 * 60000) satir.push(`<li class="uygun">Uygun: ${imlec === t0 ? 'şimdi' : hhmm(new Date(imlec))} – ${hhmm(new Date(uygunSon))}</li>`);
      satir.push(`<li class="dolu">Rezerve: ${hhmm(new Date(Math.max(r.b, t0)))}–${r.e >= gunSonu.getTime() ? '24:00' : hhmm(new Date(r.e))}</li>`);
      imlec = Math.max(imlec, r.e);
    }
    if (gunSonu.getTime() - imlec >= 30 * 60000) satir.push(`<li class="uygun">Uygun: ${imlec === t0 ? 'şimdi' : hhmm(new Date(imlec))} – 24:00</li>`);
    return `<div class="alan"><span>Bugün bu koltuk</span><ul class="koltuk-takvim">${satir.join('')}</ul></div>`;
  })() : '';
  return `
    <p class="sheet-ust">A Blok${ids.length > 1 ? ` · ${ids.length} kişilik grup` : ''}</p>
    <h2 class="sheet-baslik" id="masa-baslik">${h(masaAdi(ids))}</h2>
    ${masalar.length === 1
    ? `<p class="ozellik-metin">${h(ozellikMetni(masalar[0]))}</p>`
    : `<ul class="grup-liste">${masalar.map((t) => `<li><b>${h(t.id)}</b><span>${h(ozellikMetni(t))}</span></li>`).join('')}</ul>`}
    ${takvimHtml}
    <div class="alan"><span id="rez-tur-et">Rezervasyon türü</span>
      <div class="segment rez-segment" role="group" aria-labelledby="rez-tur-et">
        <button type="button" data-rez-tur="anlik" aria-pressed="${f.tur === 'anlik'}">Şimdi (anlık)</button>
        <button type="button" data-rez-tur="onceden" aria-pressed="${f.tur === 'onceden'}" ${oncedenOk ? '' : 'disabled'}>Önceden${oncedenOk ? '' : '<small>80 puan ve üstü</small>'}</button>
      </div></div>
    ${f.tur === 'onceden' ? `<label class="alan"><span>Başlangıç saati (bugün)</span>
      <select id="rez-saat">${slotlar.length ? slotlar.map((x) => `<option value="${x.toISOString()}"${x.toISOString() === f.baslangic ? ' selected' : ''}>${hhmm(x)}</option>`).join('') : '<option value="">Bugün için uygun saat kalmadı</option>'}</select></label>
      <p class="soluk kucuk">Önceden rezervasyon günde 1 kez yapılabilir.</p>` : ''}
    <div class="alan"><span id="rez-sure-et">Süre</span>
      <div class="segment rez-segment" role="group" aria-labelledby="rez-sure-et">
        ${[1, 2, 3, 4].map((n) => `<button type="button" data-rez-sure="${n}" aria-pressed="${f.sureSaat === n}">${n} saat</button>`).join('')}
      </div></div>
    <button type="button" class="btn tam buyuk-btn" data-panel="ayir" ${not || (f.tur === 'onceden' && !f.baslangic) ? 'disabled aria-describedby="panel-not"' : ''}>${ayirMetni(ids.length)}</button>
    <p class="${not ? 'engel-not' : 'soluk kucuk'}" id="panel-not">${h(not || 'Başlangıçtan sonra 20 dk içinde kapı QR\'ını okutmazsan rezervasyon yanar (−5 puan).')}</p>`;
}

function ilerlemeHtml() {
  const s = aktifOturum();
  if (!s) {
    return `<p class="sheet-ust">Rezervasyon</p><h2 class="sheet-baslik" id="masa-baslik">Aktif rezervasyon yok</h2>
      <p class="soluk">Rezervasyonun iptal edildi ya da süresi doldu. Haritadan yeni bir masa seçebilirsin.</p>`;
  }
  const ids = s.tableId ? [s.tableId, ...(s.grupMasalari || [])] : [];
  const asama = s.durum === 'rezerve' ? 2 : s.durum === 'iceride' ? 3 : 4;
  const adim = (no, baslik, aciklama, aktifIcerik = '') => {
    const durum = no < asama ? 'tamam' : no === asama ? 'aktif' : 'bekliyor';
    return `<li class="adim ${durum}"${durum === 'aktif' ? ' aria-current="step"' : ''}>
      <span class="adim-no" aria-hidden="true">${durum === 'tamam' ? '✓' : no}</span>
      <div class="adim-govde">
        <b>${baslik}</b><span class="gizli-etiket">${durum === 'tamam' ? ' (tamamlandı)' : durum === 'aktif' ? ' (şimdi)' : ' (sırada)'}</span>
        <span class="adim-aciklama">${aciklama}</span>
        ${durum === 'aktif' ? aktifIcerik : ''}
      </div>
    </li>`;
  };
  const sayac = (hedef, aciklama) => (hedef
    ? `<div class="geri-sayim" data-hedef="${h(hedef)}">${sureYaz(Date.parse(hedef) - simdi())}</div><p class="sayac-not">${aciklama}</p>` : '');

  return `
    <p class="sheet-ust">A Blok</p>
    <h2 class="sheet-baslik" id="masa-baslik">${h(ids.length ? masaAdi(ids) : 'Masa seç')}</h2>
    <ol class="adimlar">
      ${adim(1, 'Masa ayrıldı', `${h(ids.length ? masaAdi(ids) : 'Masan')} senin için ayrıldı.`)}
      ${adim(2, 'Kapıda QR okut', 'Kütüphane girişindeki QR kodunu okut.',
    sayac(s.sonGecerlilik, 'Kapı QR\'ını okutman için kalan süre. Başlangıçtan 20 dk sonra rezervasyon yanar (−5 puan).')
    + qrLink('door', null, 'Kapı QR\'ını bu cihazda aç'))}
      ${adim(3, 'Masadaki QR\'ı okut', 'Masana geç, masanın üstündeki QR kodunu okut.',
      sayac(s.sonGecerlilik, 'Masa QR\'ını okutman için kalan süre (10 dk)')
      + (s.tableId ? qrLink('table', s.tableId, 'Masa QR\'ını bu cihazda aç') : ''))}
    </ol>
    ${asama === 4 ? `<div class="iyi-calismalar"><p class="iyi-baslik">İyi çalışmalar!</p>
      <p class="soluk">${s.oturumBitis ? `Oturumun ${h(saatYaz(s.oturumBitis))}'e kadar. ` : ''}Mola ve ayrıntılar Oturumum sekmesinde.</p>
      <button type="button" class="btn tam" data-panel="oturum">Oturumuma git</button></div>` : ''}`;
}

$('#masa-icerik').addEventListener('click', (e) => {
  const tur = e.target.closest('[data-rez-tur]');
  if (tur && !tur.disabled) { D.rez.tur = tur.dataset.rezTur; D.rez.baslangic = ''; D.panelImza = ''; panelCiz(); return; }
  const sure = e.target.closest('[data-rez-sure]');
  if (sure) { D.rez.sureSaat = Number(sure.dataset.rezSure); D.panelImza = ''; panelCiz(); return; }
  const b = e.target.closest('[data-panel]');
  if (!b) return;
  if (b.dataset.panel === 'ayir' && D.panel?.mod === 'secim') rezerveEt(D.panel.tableIds, b);
  if (b.dataset.panel === 'oturum') { masaPanel.close(); sekmeGec('oturum'); }
});
$('#masa-icerik').addEventListener('change', (e) => {
  if (e.target.id === 'rez-saat') { D.rez.baslangic = e.target.value; D.panelImza = ''; panelCiz(); }
});

async function rezerveEt(tableIds, btn) {
  if (btn) btn.disabled = true;
  const f = D.rez;
  const govde = { tableIds, tur: f.tur, sureSaat: f.sureSaat };
  if (f.tur === 'onceden') govde.baslangic = f.baslangic;
  try {
    await api('POST', '/api/reservations', govde);
    toast(`${masaAdi(tableIds)} senin için ayrıldı.`, 'basari');
    filtreTemizle();
    D.oturumImza = '';
    await yenile();
    panelAc({ mod: 'ilerleme' });
  } catch (e) {
    hataGoster(e);
    if (btn) btn.disabled = false;
  }
}

// ================= Oturumum =================
const DURUM_BASLIK = {
  rezerve: 'Kapı QR\'ı bekleniyor',
  iceride: 'Masa QR\'ı bekleniyor',
  oturuyor: 'Oturuyorsun',
  molada: 'Moladasın',
  cikti: 'Dönüşün bekleniyor',
};
const TOLERANS_MS = 5 * 60000;

function oturumCiz() {
  const s = aktifOturum();
  const t = simdi();
  const molaAsildi = s?.durum === 'molada' && s.molaBitis && Date.parse(s.molaBitis) <= t;
  const ihtiyacHazir = !s?.sonrakiIhtiyacMolasi || Date.parse(s.sonrakiIhtiyacMolasi) <= t;
  const imza = JSON.stringify([s, molaAsildi, ihtiyacHazir, D.rezsizOneri]);
  if (imza === D.oturumImza) return;
  D.oturumImza = imza;
  const kap = $('#oturum-icerik');

  if (!s) {
    kap.innerHTML = `<div class="kart bos-durum">
      <p class="kart-baslik">Aktif oturumun yok</p>
      <p class="soluk">Haritadan boş bir masa seç ve ayır.</p>
      <button type="button" class="btn tam" data-git="harita">Haritaya git</button>
    </div>`;
    return;
  }

  const ust = s.tableId ? `Masa ${h(masaAdi([s.tableId, ...(s.grupMasalari || [])]))} · A Blok` : 'Kütüphanedesin';
  const sayac = (hedef, aciklama) => (hedef
    ? `<div class="geri-sayim buyuk" data-hedef="${h(hedef)}">${sureYaz(Math.max(0, Date.parse(hedef) - t))}</div><p class="sayac-not">${aciklama}</p>` : '');
  const iptal = '<button type="button" class="btn tehlike-ince tam" data-eylem="iptal">Rezervasyonu iptal et</button>';
  let baslik = DURUM_BASLIK[s.durum] || s.durum;
  let govde = '';

  switch (s.durum) {
    case 'rezerve':
      // İleri saatli rezervasyon (başlangıca > 20 dk): saat aralığını büyük göster, yanma sayacını değil
      if (s.baslangic && Date.parse(s.baslangic) - t > 20 * 60000) {
        baslik = 'Rezervasyonun hazır';
        govde = `<div class="geri-sayim buyuk">${h(saatYaz(s.baslangic))}–${h(saatYaz(s.oturumBitis))}</div>`
          + `<p class="sayac-not">Bugün · ${h(s.sureSaat || '')} saat · başlamasına <b data-hedef="${h(s.baslangic)}">${sureYaz(Date.parse(s.baslangic) - t)}</b> var</p>`
          + `<p class="kucuk">${h(saatYaz(s.baslangic))}'dan itibaren 20 dk içinde (en geç <b>${h(saatYaz(s.sonGecerlilik))}</b>) kapı QR'ını okut; okutmazsan rezervasyon yanar ve 5 güven puanı kaybedersin.</p>`
          + iptal;
        break;
      }
      govde = sayac(s.sonGecerlilik, '20 dk içinde kapı QR\'ını okut (rezervasyon başlangıcından itibaren)')
        + '<p class="kucuk">Süre dolarsa rezervasyon yanar ve 5 güven puanı kaybedersin.</p>'
        + (s.baslangic ? `<p class="kucuk">Rezervasyon başlangıcı: <b>${h(saatYaz(s.baslangic))}</b> · ${h(s.sureSaat || '')} saat</p>` : '')
        + qrLink('door', null, 'Kapı QR\'ını bu cihazda aç') + iptal;
      break;
    case 'iceride':
      if (s.tableId) {
        govde = sayac(s.sonGecerlilik, '10 dk içinde masa QR\'ını okut')
          + '<p class="kucuk">Masana geç ve masanın üstündeki QR kodunu okut; yoksa masa boşalır.</p>'
          + qrLink('table', s.tableId, 'Masa QR\'ını bu cihazda aç') + iptal;
      } else {
        baslik = 'Masanı seç';
        govde = '<p class="bilgi-kutu">Boş bir masaya otur, masanın QR\'ını okut.</p>'
          + sayac(s.sonGecerlilik, '10 dk içinde bir masanın QR\'ını okut')
          + rezsizOneriHtml();
      }
      break;
    case 'oturuyor':
      govde = (s.halaBuradaSoruldu
        ? `<p class="uyari-kutu">Hâlâ burada mısın? Aşağıdaki butona dokun.</p>
           <button type="button" class="btn tam buyuk-btn" data-eylem="hala">Hâlâ buradayım</button>` : '')
        + sayac(s.oturumBitis, 'Oturumunun bitmesine kalan süre')
        + `<ul class="hak-liste">
            <li><span>Oturum bitişi</span><b>${s.oturumBitis ? h(saatYaz(s.oturumBitis)) : '–'}</b></li>
            <li><span>Sonraki ihtiyaç molası hakkı</span><b>${ihtiyacHazir ? 'şimdi kullanılabilir' : h(saatYaz(s.sonrakiIhtiyacMolasi))}</b></li>
            <li><span>Yemek molası hakkı</span><b>${s.yemekMolasiKullanildi ? 'kullanıldı' : 'var (1 kez)'}</b></li>
          </ul>
          <p class="soluk kucuk">Molayı, kapıdaki QR'ı okutup çıkış menüsünden de başlatabilirsin.</p>`
        + qrLink('door', null, 'Kapı QR\'ını bu cihazda aç (çıkış menüsü)')
        + `<div class="mola-grup">
            <button type="button" class="btn ikincil mola-btn" data-eylem="mola-yemek" ${s.yemekMolasiKullanildi ? 'disabled' : ''}><span class="mola-ad"><span aria-hidden="true">🍽️</span> Yemek molası</span><span class="mola-alt">60 dk · oturumda 1 kez</span></button>
            <button type="button" class="btn ikincil mola-btn" data-eylem="mola-ihtiyac" ${ihtiyacHazir ? '' : 'disabled'}><span class="mola-ad"><span aria-hidden="true">🚻</span> İhtiyaç molası</span><span class="mola-alt">15 dk · saatte 1</span></button>
          </div>
          <button type="button" class="btn tehlike-ince tam" data-eylem="cikis">Tamamen çık</button>`;
      break;
    case 'molada': {
      const tur = s.molaTuru === 'yemek' ? 'Yemek molanın' : s.molaTuru === 'ihtiyac' ? 'İhtiyaç molanın' : 'Molanın';
      if (molaAsildi) {
        baslik = 'Mola süren aşıldı';
        govde = sayac(new Date(Date.parse(s.molaBitis) + TOLERANS_MS).toISOString(), 'Toleransın bitmesine kalan süre; sonra masan boşalır')
          + '<p class="uyari-kutu">5 dakikalık tolerans bitince masan boşalır ve 5 güven puanı düşer. Hemen dön.</p>';
      } else {
        govde = sayac(s.molaBitis, `${tur} bitmesine kalan süre`);
      }
      govde += '<p class="soluk kucuk">Mola bitince 5 dk toleransın var; sonra masan boşalır, −5 puan. Dönünce masadaki QR\'ı okut.</p>'
        + (s.uzatildi ? '' : '<button type="button" class="btn ikincil tam uzat-btn" data-eylem="uzat-mola">Molayı uzat (+15 dk, −1 puan)</button>')
        + qrLink('table', s.tableId, 'Masa QR\'ını bu cihazda aç');
      break;
    }
    case 'cikti':
      govde = sayac(s.sonGecerlilik, 'Masana dönmen için kalan süre')
        + qrLink('table', s.tableId, 'Masa QR\'ını bu cihazda aç');
      break;
  }

  kap.innerHTML = `<article class="durum-kart d-${h(s.durum)}${molaAsildi ? ' asim' : ''}" aria-labelledby="durum-baslik">
    <p class="durum-ust">${ust}</p>
    <h2 class="durum-baslik" id="durum-baslik">${baslik}</h2>
    <div class="durum-govde">${govde}</div>
  </article>`;

  if (s.durum === 'iceride' && !s.tableId && D.rezsizOneri?.sessionId !== s.id) rezsizOneriGetir(s.id);
}

function rezsizOneriHtml() {
  const o = D.rezsizOneri?.oneriler;
  if (!o) return '<p class="soluk kucuk">Sana uygun boş koltuklar aranıyor…</p>';
  if (!o.length) return '<p class="soluk kucuk">Şu an önerilecek boş koltuk yok, haritaya göz at.</p>';
  return `<p class="alt-baslik">Önerilen boş koltuklar</p><ul class="rezsiz-liste">${o.map((x) => `
    <li><b>${h(masaAdi(x.tableIds))}</b><span class="soluk kucuk">${Number.isFinite(x.puan) ? `Uygunluk %${h(x.puan)} · ` : ''}${h(x.tableIds.map((id) => masaBul(id)).filter(Boolean).map(ozellikMetni).join(' / '))}</span>
      ${qrLink('table', x.tableIds[0], `${h(x.tableIds[0])} masa QR'ını bu cihazda aç`)}</li>`).join('')}</ul>`;
}

async function rezsizOneriGetir(sessionId) {
  D.rezsizOneri = { sessionId, oneriler: null };
  try {
    const c = await api('GET', '/api/tables?kisi=1');
    if (Array.isArray(c.tables)) D.tables = c.tables;
    D.rezsizOneri = { sessionId, oneriler: c.oneriler || [] };
  } catch {
    D.rezsizOneri = { sessionId, oneriler: [] };
  }
  oturumCiz();
}

const EYLEMLER = {
  iptal: async (s) => { await api('DELETE', `/api/reservations/${encodeURIComponent(s.id)}`); return 'Rezervasyon iptal edildi.'; },
  'mola-yemek': async () => { await api('POST', '/api/scan/exit', { tur: 'yemek' }); return 'Yemek molası başladı. Afiyet olsun!'; },
  'mola-ihtiyac': async () => { await api('POST', '/api/scan/exit', { tur: 'ihtiyac' }); return 'İhtiyaç molası başladı.'; },
  cikis: async () => { await api('POST', '/api/scan/exit', { tur: 'cikis' }); return 'Çıkışın kaydedildi.'; },
  'uzat-mola': async () => { await api('POST', '/api/session/extend', { tur: 'mola' }); return 'Molan 15 dk uzatıldı (−1 puan).'; },
  hala: async () => { await api('POST', '/api/session/still-here'); return 'Teşekkürler, masan seninle.'; },
};

$('#oturum-icerik').addEventListener('click', async (e) => {
  const git = e.target.closest('[data-git]');
  if (git) { sekmeGec(git.dataset.git); return; }
  const b = e.target.closest('[data-eylem]');
  const s = aktifOturum();
  if (!b || !s) return;
  b.disabled = true;
  try {
    const mesaj = await EYLEMLER[b.dataset.eylem](s);
    toast(mesaj, 'basari');
    D.oturumImza = '';
    await yenile();
  } catch (err) {
    hataGoster(err);
    b.disabled = false;
  }
});

function skorCiz() {
  const u = D.user;
  if (!u) return;
  const ceza = u.cezaBitis && Date.parse(u.cezaBitis) > simdi()
    ? `<p class="uyari-kutu">Rezervasyon yasağı: ${h(saatYaz(u.cezaBitis))}'e kadar.</p>` : '';
  const html = `<section class="kart skor-ozet" aria-labelledby="skor-baslik">
    <div class="skor-satir">
      <div class="skor-buyuk ${skorBandi(u.guvenSkoru)}" aria-hidden="true">${h(u.guvenSkoru)}</div>
      <div>
        <h2 class="kart-baslik" id="skor-baslik">Güven skorun: ${h(u.guvenSkoru)}</h2>
        ${u.kademe ? `<p class="skor-etiket">Kademe: ${h(u.kademe.ad)} · Yasak: ${h(dkYaz(u.kademe.yasakDk))}</p>` : ''}
      </div>
    </div>
    ${u.sonrakiKademeIcin != null ? `<p class="kucuk">Sonraki kademeye <b>${h(u.sonrakiKademeIcin)}</b> puan</p>` : '<p class="kucuk">En üst kademedesin.</p>'}
    ${ceza}
    <h3 class="alt-baslik">Puan geçmişi</h3>
    ${puanGecmisiHtml(u)}
    <details class="puan-detay"><summary>Puan ve kademe tablosu</summary>
      <ul class="puan-olaylar">${PUAN_OLAYLARI.map(([ad, p, s]) => `<li><span>${ad}</span><b class="${s}">${p}</b></li>`).join('')}</ul>
      <table class="seviye-tablo"><thead><tr><th scope="col">Skor</th><th scope="col">Kademe</th><th scope="col">Yasak</th></tr></thead>
      <tbody>${KADEME_TABLO.map(([a, ad, y]) => `<tr class="${ad === u.kademe?.ad ? 'sen' : ''}"><td class="sayi">${a}</td><td><b>${ad}</b></td><td>${y}</td></tr>`).join('')}</tbody></table>
    </details>
  </section>`;
  const kutu = $('#skor-kart');
  if (kutu.dataset.imza !== html) {
    const acik = kutu.querySelector('details')?.open;
    kutu.dataset.imza = html;
    kutu.innerHTML = html;
    if (acik) kutu.querySelector('details').open = true;
  }
}
$('#skor-kart').addEventListener('click', (e) => { if (e.target.closest('[data-guven]')) guvenAc(); });

// ================= Şikâyet =================
const KATEGORILER = [['gurultu', '🔊 Gürültü'], ['telefon', '📱 Telefon'], ['yemek', '🍔 Yemek'], ['masa_isgali', '🎒 Masa işgali'], ['diger', '❔ Diğer']];
let sikayetMasaImza = '';
function sikayetCiz() {
  const benimIds = benimMasalarim();
  const oturuyor = aktifOturum()?.durum === 'oturuyor';
  const uygun = D.tables.filter((t) => (t.durum === 'dolu' || t.durum === 'molada') && !benimIds.includes(t.id));
  const sel = $('#sikayet-masa');
  const imza = uygun.map((t) => `${t.id}${t.durum}`).join();
  if (imza !== sikayetMasaImza) {
    sikayetMasaImza = imza;
    const secili = sel.value;
    sel.innerHTML = '<option value="">Masa seç</option>' + uygun.map((t) => `<option value="${h(t.id)}">${h(t.id)} · ${t.durum === 'molada' ? 'molada' : 'dolu'}</option>`).join('');
    sel.value = secili;
  }
  const uyari = $('#sikayet-uyari');
  uyari.hidden = oturuyor;
  uyari.textContent = oturuyor ? '' : 'Şikâyet için masanda oturuyor olmalısın.';
  const btn = $('#sikayet-btn');
  if (btn.textContent === 'Şikâyeti gönder') btn.disabled = !oturuyor;
  const kat = $('#sikayet-kategori');
  const khtml = KATEGORILER.map(([k, ad]) => `<button type="button" class="kat-btn" data-kat="${k}" aria-pressed="${D.sikKat === k}">${ad}</button>`).join('');
  if (kat.innerHTML !== khtml) kat.innerHTML = khtml;
  const benim = masaBul(aktifOturum()?.tableId);
  const yakin = benim
    ? uygun.map((t) => ({ t, m: Math.hypot(t.x - benim.x, t.y - benim.y) })).filter((x) => x.m <= 30)
      .sort((a, b) => a.m - b.m).slice(0, 6)
    : [];
  $('#yakin-alan').hidden = !yakin.length;
  const html = yakin.map(({ t }) =>
    `<button type="button" class="masa-cip" data-masa="${h(t.id)}" aria-pressed="${sel.value === t.id}">${h(t.id)}</button>`).join('');
  if ($('#yakin-masalar').innerHTML !== html) $('#yakin-masalar').innerHTML = html;
}
$('#yakin-masalar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-masa]');
  if (!b) return;
  $('#sikayet-masa').value = b.dataset.masa;
  sikayetCiz();
});
$('#sikayet-kategori').addEventListener('click', (e) => {
  const b = e.target.closest('[data-kat]');
  if (!b) return;
  D.sikKat = b.dataset.kat;
  sikayetCiz();
});
$('#sikayet-masa').addEventListener('change', sikayetCiz);

const KATEGORI = { gurultu: '🔊 Gürültü', telefon: '📱 Telefon', yemek: '🍔 Yemek', masa_isgali: '🎒 Masa işgali', diger: '❔ Diğer' };
const CIDDIYET = { 1: 'Düşük', 2: 'Orta', 3: 'Yüksek' };
$('#sikayet-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const tableId = $('#sikayet-masa').value;
  const metin = $('#sikayet-metin').value.trim();
  if (!tableId || !D.sikKat) { toast('Masa ve kategori seç.', 'hata'); return; }
  const btn = $('#sikayet-btn');
  btn.disabled = true;
  btn.textContent = 'Gönderiliyor…';
  try {
    const govde = { tableId, kategori: D.sikKat };
    if (metin) govde.metin = metin;
    const c = await api('POST', '/api/complaints', govde);
    const a = c.analiz || {};
    const cid = Number(a.ciddiyet) || 1;
    $('#sikayet-sonuc').innerHTML = `<div class="kart analiz">
      <p class="kart-baslik">Şikâyetin anonim iletildi · ${h(tableId)}</p>
      <div class="analiz-etiketler">
        <span class="analiz-hap">Konu: ${h(KATEGORI[D.sikKat] || KATEGORI.diger)}</span>
        ${a.ciddiyet ? `<span class="analiz-hap c-${cid}">Ciddiyet: ${CIDDIYET[cid] || CIDDIYET[1]}</span>` : ''}
      </div>
      ${a.ozet ? `<p><b>Yapay zekâ özeti:</b> ${h(a.ozet)}</p>` : ''}
      <p class="soluk kucuk">Aynı masa için başka şikâyetler gelirse önce masadaki kişi uyarılır, sonra görevli kontrole gelir.</p>
    </div>`;
    $('#sikayet-metin').value = '';
    D.sikKat = '';
    toast('Şikâyetin anonim iletildi.', 'basari');
  } catch (err) {
    hataGoster(err);
  } finally {
    btn.textContent = 'Şikâyeti gönder';
    sikayetCiz();
  }
});

// ================= Bildirimler =================
const TUR_AD = {
  bilgi: 'Bilgi', mola_hatirlatma: 'Mola hatırlatması', mola_asim: 'Mola aşıldı',
  rezervasyon_yandi: 'Rezervasyon yandı', masa_qr_suresi: 'Masa QR süresi doldu', sikayet_uyari: 'Şikâyet uyarısı',
  sikayet_dogrulandi: 'Şikâyet doğrulandı', sikayet_kapandi: 'Şikâyet kapandı', oturum_bitti: 'Oturum bitti',
};
const TOAST_TUR = { mola_asim: 'hata', rezervasyon_yandi: 'hata', sikayet_uyari: 'hata', sikayet_dogrulandi: 'hata', masa_qr_suresi: 'hata' };
function yeniBildirimToast() {
  const liste = D.bildirimler;
  if (!D.gorulenBildirim) { D.gorulenBildirim = new Set(liste.map((b) => b.id)); return; }
  for (const b of liste) {
    if (D.gorulenBildirim.has(b.id)) continue;
    D.gorulenBildirim.add(b.id);
    toast(b.mesaj, TOAST_TUR[b.tur] || 'bilgi');
  }
}

function bildirimCiz() {
  const liste = D.bildirimler;
  const enYeni = liste.reduce((m, b) => Math.max(m, Date.parse(b.zaman) || 0), 0);
  if (D.sekme === 'bildirim' && enYeni > D.sonGorulen) {
    D.sonGorulen = enYeni;
    depo.yaz(`yervar.sonGorulen.${kullaniciId()}`, String(enYeni));
  }
  const okunmamis = liste.filter((b) => !b.okundu && Date.parse(b.zaman) > D.sonGorulen).length;
  const rozet = $('#bildirim-rozet');
  rozet.hidden = okunmamis === 0;
  rozet.textContent = okunmamis > 9 ? '9+' : String(okunmamis);
  rozet.setAttribute('aria-label', `${okunmamis} okunmamış`);

  if (D.sekme !== 'bildirim') return;
  const esik = D.acilistaGorulen ?? 0;
  const html = liste.length
    ? liste.map((b) => `<li class="bildirim t-${h(b.tur)} ${!b.okundu && Date.parse(b.zaman) > esik ? 'okunmamis' : ''}">
        <span class="bildirim-tur">${h(TUR_AD[b.tur] || 'Bilgi')}</span>
        <span class="bildirim-mesaj">${h(b.mesaj)}</span>
        <span class="bildirim-zaman">${h(goreliZaman(b.zaman))}${b.tableId ? ` · Masa ${h(b.tableId)}` : ''}</span>
      </li>`).join('')
    : '<li class="kart bos-durum"><p class="kart-baslik">Henüz bildirimin yok</p><p class="soluk">Mola hatırlatmaları ve uyarılar burada görünür.</p></li>';
  const ul = $('#bildirim-liste');
  if (ul.dataset.imza !== html) { ul.dataset.imza = html; ul.innerHTML = html; }
}

// ================= Başlat =================
etiketleriCiz();
uygulamaBaslat();
