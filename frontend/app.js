// YerVar — öğrenci uygulaması (index.html). DESIGN.md "13:05 SADELEŞTİRME" bölümüne göre.
import {
  api, toast, hataGoster, h, saatYaz, simdi, skorBandi, skorRozeti, SEVIYE, sayacBaslat, yoklama,
  kullaniciId, kullaniciCikis, kullaniciListesiCiz, goreliZaman, depo, sureYaz,
} from './api.js';
import { krokiCiz, lejantCiz, segmentBagla, ozellikMetni } from './kroki.js';
import { parseQuery, toQuery, validate, etiketler, alanKaldir, tercihAdi, BOS_FILTRE, bosMu } from './filters.js';

const $ = (s) => document.querySelector(s);

const D = {
  user: null,
  tables: [],
  doluluk: null,
  bildirimler: [],
  kat: 1,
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

// ================= Giriş / başlatma =================
function girisGoster() {
  $('#giris').hidden = false;
  $('#uygulama').hidden = true;
  $('#sekmeler').hidden = true;
  $('#ust-sag').hidden = true;
  kullaniciListesiCiz($('#kullanici-liste'), () => {
    $('#giris').hidden = true;
    uygulamaBaslat();
  });
}

let yoklayici;
function uygulamaBaslat() {
  $('#uygulama').hidden = false;
  $('#sekmeler').hidden = false;
  $('#ust-sag').hidden = false;
  D.sonGorulen = Number(depo.al(`yervar.sonGorulen.${kullaniciId()}`, '0')) || 0;
  sekmeGec(location.hash.slice(1) || 'harita', false);
  // Paylaşılabilir link: /?priz=1&sessiz=1#harita → aynı öneri
  const urlFiltre = parseQuery(location.search);
  if (!bosMu(urlFiltre)) filtreUygula(urlFiltre);
  sayacBaslat();
  yoklayici = yoklama(yenile, 3000);
}

$('#ust-ad').addEventListener('click', () => {
  kullaniciCikis();
  location.href = location.pathname;
});

// ================= Yoklama =================
async function yenile() {
  const [me, tablolar, bildirim] = await Promise.allSettled([
    api('GET', '/api/me'),
    api('GET', '/api/tables'),
    api('GET', '/api/notifications'),
  ]);
  if (me.status === 'rejected' && me.reason?.durum === 401) {
    kullaniciCikis();
    toast('Kullanıcı bulunamadı, tekrar seç.', 'hata');
    yoklayici?.durdur();
    girisGoster();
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
  if (bildirim.status === 'fulfilled') D.bildirimler = bildirim.value || [];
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
  $('#ust-ad').textContent = `${String(u.ad).split(' ')[0]} · Değiştir`;
  $('#ust-ad').setAttribute('aria-label', `${u.ad}. Kullanıcı değiştir`);
  if ($('#guven-panel').open) guvenCiz();
}

const SEVIYE_TABLO = [
  ['normal', '80–100', 'Normal', '20 dk önceden ayırabilirsin, en fazla 3 saat oturum'],
  ['kisitli', '50–79', 'Kısıtlı', '10 dk önceden ayırabilirsin, en fazla 2 saat oturum'],
  ['rezervasyonsuz', '20–49', 'Rezervasyon yok', 'Masa ayıramazsın; kapıdan girip boş masaya oturabilirsin'],
  ['yasakli', '0–19', 'Yasaklı', '24 saat sistemi kullanamazsın'],
];
const PUAN_OLAYLARI = [
  ['Ayırdığın masaya gelmemek', '−15', 'eksi'],
  ['Molayı aşmak (her 10 dk)', '−5', 'eksi'],
  ['Süre bittikten sonra uzatmak', '−3', 'eksi'],
  ['Gürültü uyarısı almak', '−10', 'eksi'],
  ['Sorunsuz biten oturum', '+2', 'arti'],
];
const GUVEN_ACIKLAMA = 'Güven skorun: kurallara uydukça yüksek kalır; düşerse rezervasyon süren kısalır.';

function guvenCiz() {
  const u = D.user;
  if (!u) return;
  const sv = SEVIYE[u.seviye] || SEVIYE.normal;
  $('#guven-icerik').innerHTML = `
    <p class="sheet-ust">Güven skorun</p>
    <h2 class="sheet-baslik guven-baslik" id="guven-baslik">
      <span class="skor-sayi ${skorBandi(u.guvenSkoru)}">${h(u.guvenSkoru)}</span>${h(sv.ad)}
    </h2>
    <p>${GUVEN_ACIKLAMA}</p>
    <table class="seviye-tablo">
      <caption class="gizli-etiket">Skor seviyeleri</caption>
      <thead><tr><th scope="col">Skor</th><th scope="col">Seviye ve etkisi</th></tr></thead>
      <tbody>${SEVIYE_TABLO.map(([k, aralik, ad, etki]) => `
        <tr class="${k === u.seviye ? 'sen' : ''}">
          <td class="sayi">${aralik}</td>
          <td><b>${ad}</b>${k === u.seviye ? ' <span class="sen-rozet">Sen buradasın</span>' : ''}<br><span class="soluk">${etki}</span></td>
        </tr>`).join('')}
      </tbody>
    </table>
    <h3 class="alt-baslik">Puan nasıl değişir?</h3>
    <ul class="puan-olaylar">${PUAN_OLAYLARI.map(([ad, p, s]) => `<li><span>${ad}</span><b class="${s}">${p}</b></li>`).join('')}</ul>`;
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
const katGuncelle = segmentBagla($('#kat-secici'), D.kat, (v) => { D.kat = Number(v); haritaCiz(); });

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
    odakKatinaGec();
  } else {
    try {
      const c = await api('GET', `/api/tables?${q}`);
      if (no !== D.aiNo) return;
      if (Array.isArray(c.tables)) D.tables = c.tables;
      if (c.doluluk) D.doluluk = c.doluluk;
      D.oneriler = Array.isArray(c.oneriler) ? c.oneriler : [];
      D.gevsetildi = Array.isArray(c.gevsetildi) ? c.gevsetildi : [];
      if (c.filtre) { D.filtre = validate(c.filtre); etiketleriCiz(); aktifFiltreCiz(); }
      odakKatinaGec();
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

function odakKatinaGec() {
  const masa = masaBul(D.oneriler?.[D.oneriOdak]?.tableIds?.[0]);
  if (masa && masa.kat !== D.kat) { D.kat = masa.kat; katGuncelle(D.kat); }
}

// ---- Rezervasyon engeli (sunucu da kontrol eder) ----
const ONCEDEN_DK = { normal: 20, kisitli: 10 };
function rezervEngel() {
  const u = D.user;
  if (!u) return 'Bilgilerin yükleniyor…';
  const s = aktifOturum();
  if (s && !(s.durum === 'iceride' && !s.tableId)) return 'Zaten aktif bir oturumun var. Ayrıntılar Oturumum sekmesinde.';
  if (u.cezaBitis && Date.parse(u.cezaBitis) > simdi()) return `Gelinmeyen rezervasyon cezası: ${saatYaz(u.cezaBitis)}'e kadar masa ayıramazsın.`;
  if (u.seviye === 'yasakli') return 'Güven skorun 20\'nin altında: 24 saat sistemi kullanamazsın.';
  if (u.seviye === 'rezervasyonsuz') return 'Güven skorun 50\'nin altında: masa ayıramazsın. Kapıdan girip boş bir masaya oturabilirsin.';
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
    ? `<p class="gevsetme-not"><b>Tüm tercihlerine uyan boş masa yok;</b> şunlardan vazgeçildi: ${h(gevsek.join(', '))}</p>` : '';

  if (!D.oneriler.length) {
    const zorunlu = etiketler(D.filtre).filter((e) => e.alan === 'kisi' || e.alan === 'kat');
    kutu.innerHTML = `<div class="neden-kart">
      ${D.neden ? baslik : ''}
      <h2 class="neden-masa kucuk-baslik">Bu koşullarda boş masa yok</h2>
      ${nedenHtml}
      <p class="neden-metin">${zorunlu.length ? 'Bu koşulu kaldırırsan boş masa bulunabilir:' : 'Yukarıdaki filtrelerden birini ✕ ile kaldırıp tekrar dene.'}</p>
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
      <span class="neden-kat">${ilk ? `${ilk.kat}. kat` : ''}${Number.isFinite(o.puan) ? ` · Uygunluk %${h(o.puan)}` : ''}</span>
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
    odakKatinaGec();
    oneriKartCiz();
    haritaCiz();
    return;
  }
  const ayir = e.target.closest('[data-ayir]');
  if (ayir) {
    const o = D.oneriler?.[D.oneriOdak];
    if (o) rezerveEt(o.tableIds, ayir);
  }
});

// ================= Harita =================
const odakMasalari = () => D.oneriler?.[D.oneriOdak]?.tableIds || [];

function haritaCiz() {
  const d = D.doluluk;
  if (d && d.toplam) {
    const yuzde = Math.round(((d.toplam - d.bos) / d.toplam) * 100);
    $('#doluluk-satir').innerHTML = `<b class="sayi">${d.bos} boş masa</b><span aria-hidden="true">·</span><span class="sayi">%${yuzde} dolu</span>
      <span class="doluluk-cubuk" aria-hidden="true"><i style="width:${yuzde}%"></i></span>`;
  }
  const oneriIds = odakMasalari();
  const oneriKatlari = new Set(oneriIds.map((id) => masaBul(id)?.kat));
  for (const b of document.querySelectorAll('#kat-secici button')) {
    const k = Number(b.dataset.deger);
    b.innerHTML = `${k}. Kat${oneriKatlari.has(k) && k !== D.kat ? ' <span class="kat-oneri">· öneri burada</span>' : ''}`;
  }
  const benim = benimMasalarim();
  krokiCiz($('#kroki'), {
    tables: D.tables,
    kat: D.kat,
    mod: 'ogrenci',
    seciliIds: D.panel?.mod === 'secim' ? D.panel.tableIds : [],
    oneriIds,
    benimIds: benim,
    tiklanabilir: (t) => t.durum === 'bos' || benim.includes(t.id),
    onMasa: masaTiklandi,
  });
  lejantCiz($('#lejant'), { mod: 'ogrenci', oneriVar: oneriIds.some((id) => masaBul(id)?.kat === D.kat) });
}

function masaTiklandi(t) {
  if (benimMasalarim().includes(t.id)) { panelAc({ mod: 'ilerleme' }); return; }
  if (t.durum !== 'bos') { toast(`${t.id} şu an dolu`); return; }
  const grup = (D.oneriler || []).find((o) => o.tableIds.length > 1 && o.tableIds.includes(t.id));
  panelAc({ mod: 'secim', tableIds: grup ? grup.tableIds : [t.id] });
}

// ================= Masa kartı (alttan açılan) =================
const masaPanel = $('#masa-panel');
function panelAc(p) {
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
  // Geri sayım metni her saniye değişir; imzaya katma (yoksa her yoklamada yeniden çizilir)
  const imza = html.replace(/(data-hedef="[^"]*">)[^<]*/g, '$1');
  if (imza === D.panelImza) return;
  D.panelImza = imza;
  $('#masa-icerik').innerHTML = html;
}

function secimHtml(ids) {
  const masalar = ids.map(masaBul).filter(Boolean);
  if (!masalar.length) return '<p>Masa bulunamadı.</p>';
  const ilk = masalar[0];
  const engel = rezervEngel();
  const dolu = masalar.find((t) => t.durum !== 'bos');
  const not = engel || (dolu ? `${dolu.id} şu an dolu.` : '');
  const onceden = ONCEDEN_DK[D.user?.seviye] || 20;
  return `
    <p class="sheet-ust">${ilk.kat}. kat${ids.length > 1 ? ` · ${ids.length} kişilik grup` : ''}</p>
    <h2 class="sheet-baslik" id="masa-baslik">${h(masaAdi(ids))}</h2>
    ${masalar.length === 1
    ? `<p class="ozellik-metin">${h(ozellikMetni(ilk))}</p>`
    : `<ul class="grup-liste">${masalar.map((t) => `<li><b>${h(t.id)}</b><span>${h(ozellikMetni(t))}</span></li>`).join('')}</ul>`}
    <button type="button" class="btn tam buyuk-btn" data-panel="ayir" ${not ? 'disabled aria-describedby="panel-not"' : ''}>${ayirMetni(ids.length)}</button>
    <p class="${not ? 'engel-not' : 'soluk kucuk'}" id="panel-not">${h(not || `Ayırdıktan sonra ${onceden} dk içinde kapıdaki QR'ı okutman gerekir.`)}</p>`;
}

function ilerlemeHtml() {
  const s = aktifOturum();
  if (!s) {
    return `<p class="sheet-ust">Rezervasyon</p><h2 class="sheet-baslik" id="masa-baslik">Aktif rezervasyon yok</h2>
      <p class="soluk">Rezervasyonun iptal edildi ya da süresi doldu. Haritadan yeni bir masa seçebilirsin.</p>`;
  }
  const ids = s.tableId ? [s.tableId, ...(s.grupMasalari || [])] : [];
  const masa = masaBul(s.tableId);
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
    <p class="sheet-ust">${masa ? `${masa.kat}. kat` : 'Rezervasyon'}</p>
    <h2 class="sheet-baslik" id="masa-baslik">${h(ids.length ? masaAdi(ids) : 'Masa seç')}</h2>
    <ol class="adimlar">
      ${adim(1, 'Masa ayrıldı', `${h(ids.length ? masaAdi(ids) : 'Masan')} senin için ayrıldı.`)}
      ${adim(2, 'Kapıda QR okut', 'Kütüphane girişindeki QR kodunu okut.',
    sayac(s.sonGecerlilik, 'Kapı QR\'ını okutman için kalan süre. Süre dolarsa rezervasyon yanar (−15 güven puanı).')
    + qrLink('entrance', null, 'Kapı QR sayfasını bu cihazda aç'))}
      ${adim(3, 'Masadaki QR\'ı okut', 'Masana geç, masanın üstündeki QR kodunu okut.',
      sayac(s.sonGecerlilik, 'Masa QR\'ını okutman için kalan süre')
      + (s.tableId ? qrLink('table', s.tableId, 'Masa QR sayfasını bu cihazda aç') : ''))}
    </ol>
    ${asama === 4 ? `<div class="iyi-calismalar"><p class="iyi-baslik">İyi çalışmalar!</p>
      <p class="soluk">${s.oturumBitis ? `Oturumun ${h(saatYaz(s.oturumBitis))}'e kadar. ` : ''}Mola ve süre uzatma Oturumum sekmesinde.</p>
      <button type="button" class="btn tam" data-panel="oturum">Oturumuma git</button></div>` : ''}`;
}

$('#masa-icerik').addEventListener('click', (e) => {
  const b = e.target.closest('[data-panel]');
  if (!b) return;
  if (b.dataset.panel === 'ayir' && D.panel?.mod === 'secim') rezerveEt(D.panel.tableIds, b);
  if (b.dataset.panel === 'oturum') { masaPanel.close(); sekmeGec('oturum'); }
});

async function rezerveEt(tableIds, btn) {
  if (btn) btn.disabled = true;
  try {
    await api('POST', '/api/reservations', { tableIds });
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

function oturumCiz() {
  const s = aktifOturum();
  const t = simdi();
  const molaAsildi = s?.durum === 'molada' && s.molaBitis && Date.parse(s.molaBitis) <= t;
  const oturumAsildi = s?.durum === 'oturuyor' && s.oturumBitis && Date.parse(s.oturumBitis) <= t;
  const imza = JSON.stringify([s, molaAsildi, oturumAsildi, D.rezsizOneri, s?.tableId && masaBul(s.tableId)?.kat]);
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

  const masa = masaBul(s.tableId);
  const ust = s.tableId
    ? `Masa ${h(masaAdi([s.tableId, ...(s.grupMasalari || [])]))}${masa ? ` · ${masa.kat}. kat` : ''}${s.uzatildi ? ' · süre uzatıldı' : ''}`
    : 'Kütüphanedesin';
  const sayac = (hedef, aciklama) => (hedef
    ? `<div class="geri-sayim buyuk" data-hedef="${h(hedef)}">${sureYaz(Date.parse(hedef) - t)}</div><p class="sayac-not">${aciklama}</p>` : '');
  const iptal = '<button type="button" class="btn tehlike-ince tam" data-eylem="iptal">Rezervasyonu iptal et</button>';
  const maliyet = (asim) => (asim ? '<span class="maliyet eksi">−3 güven puanı</span>' : '<span class="maliyet">ücretsiz</span>');
  let baslik = DURUM_BASLIK[s.durum] || s.durum;
  let govde = '';

  switch (s.durum) {
    case 'rezerve':
      govde = sayac(s.sonGecerlilik, 'Kapıdaki QR\'ı okutman için kalan süre')
        + '<p class="kucuk">Süre dolarsa rezervasyon yanar ve 15 güven puanı kaybedersin.</p>'
        + qrLink('entrance', null, 'Kapı QR sayfasını bu cihazda aç') + iptal;
      break;
    case 'iceride':
      if (s.tableId) {
        govde = sayac(s.sonGecerlilik, 'Masadaki QR\'ı okutman için kalan süre')
          + '<p class="kucuk">Masana geç ve masanın üstündeki QR kodunu okut.</p>'
          + qrLink('table', s.tableId, 'Masa QR sayfasını bu cihazda aç') + iptal;
      } else {
        baslik = 'Masanı seç';
        govde = '<p class="bilgi-kutu">Boş bir masaya otur, masanın QR\'ını okut.</p>'
          + sayac(s.sonGecerlilik, 'Bir masaya oturup QR okutman için kalan süre')
          + rezsizOneriHtml();
      }
      break;
    case 'oturuyor':
      govde = (s.halaBuradaSoruldu
        ? `<p class="uyari-kutu">Hâlâ burada mısın? 15 dk içinde aşağıdaki butona dokunmazsan masan görevliye bildirilir.</p>
           <button type="button" class="btn tam buyuk-btn" data-eylem="hala">Hâlâ buradayım</button>` : '')
        + sayac(s.oturumBitis, 'Oturumunun bitmesine kalan süre')
        + `<div class="mola-grup">
            <button type="button" class="btn ikincil mola-btn" data-eylem="mola-yemek"><span class="mola-ad"><span aria-hidden="true">🍽️</span> Yemek molası</span><span class="mola-alt">60 dk · 4 saatte 1</span></button>
            <button type="button" class="btn ikincil mola-btn" data-eylem="mola-ihtiyac"><span class="mola-ad"><span aria-hidden="true">🚻</span> İhtiyaç molası</span><span class="mola-alt">15 dk · saatte 1</span></button>
          </div>
          <p class="soluk kucuk">Molayı çıkıştaki QR'dan da başlatabilirsin. Mola bitmeden masadaki QR'ı okutmazsan her 10 dk için 5 güven puanı düşer.</p>
          <button type="button" class="btn ikincil tam uzat-btn" data-eylem="uzat-oturum">Süreyi uzat (+60 dk) ${maliyet(oturumAsildi)}</button>
          ${s.halaBuradaSoruldu ? '' : '<button type="button" class="btn ikincil tam" data-eylem="hala">Hâlâ buradayım</button>'}`;
      break;
    case 'molada': {
      const tur = s.molaTuru === 'yemek' ? 'Yemek molanın' : s.molaTuru === 'ihtiyac' ? 'İhtiyaç molanın' : 'Molanın';
      if (molaAsildi) {
        baslik = 'Mola süren aşıldı';
        govde = sayac(s.sonGecerlilik, 'Masanın boşaltılmasına kalan süre')
          + '<p class="uyari-kutu">Her 10 dakikalık aşım 5 güven puanı düşürür. Hemen dön ya da molanı uzat.</p>'
          + `<button type="button" class="btn tam uzat-btn" data-eylem="uzat-mola">Molayı uzat (+10 dk) ${maliyet(true)}</button>`;
      } else {
        govde = sayac(s.molaBitis, `${tur} bitmesine kalan süre`)
          + `<button type="button" class="btn ikincil tam uzat-btn" data-eylem="uzat-mola">Molayı uzat (+10 dk) ${maliyet(false)}</button>`;
      }
      govde += '<p class="soluk kucuk">Döndüğünde masadaki QR\'ı okut.</p>' + qrLink('table', s.tableId, 'Masa QR sayfasını bu cihazda aç');
      break;
    }
    case 'cikti':
      govde = sayac(s.sonGecerlilik, 'Masana dönmen için kalan süre')
        + '<p class="kucuk">Süre içinde masadaki QR\'ı okutmazsan oturumun biter ve masa boşalır.</p>'
        + qrLink('table', s.tableId, 'Masa QR sayfasını bu cihazda aç');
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
  if (!o) return '<p class="soluk kucuk">Sana uygun boş masalar aranıyor…</p>';
  if (!o.length) return '<p class="soluk kucuk">Şu an önerilecek boş masa yok, haritaya göz at.</p>';
  return `<p class="alt-baslik">Önerilen boş masalar</p><ul class="rezsiz-liste">${o.map((x) => `
    <li><b>${h(masaAdi(x.tableIds))}</b><span class="soluk kucuk">${Number.isFinite(x.puan) ? `Uygunluk %${h(x.puan)} · ` : ''}${h(x.tableIds.map((id) => masaBul(id)).filter(Boolean).map(ozellikMetni).join(' / '))}</span>
      ${qrLink('table', x.tableIds[0], `${h(x.tableIds[0])} masa QR sayfasını bu cihazda aç`)}</li>`).join('')}</ul>`;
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
  'uzat-oturum': async () => { await api('POST', '/api/session/extend', { tur: 'oturum' }); return 'Oturumun 60 dk uzatıldı.'; },
  'uzat-mola': async () => { await api('POST', '/api/session/extend', { tur: 'mola' }); return 'Molan 10 dk uzatıldı.'; },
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
  const sv = SEVIYE[u.seviye] || SEVIYE.normal;
  const ceza = u.cezaBitis && Date.parse(u.cezaBitis) > simdi()
    ? `<p class="uyari-kutu">Gelinmeyen rezervasyon cezası: ${h(saatYaz(u.cezaBitis))}'e kadar masa ayıramazsın.</p>` : '';
  const html = `<section class="kart skor-ozet" aria-labelledby="skor-baslik">
    <div class="skor-satir">
      <div class="skor-buyuk ${skorBandi(u.guvenSkoru)}" aria-hidden="true">${h(u.guvenSkoru)}</div>
      <div>
        <h2 class="kart-baslik" id="skor-baslik">Güven skorun: ${h(u.guvenSkoru)}</h2>
        <p class="skor-etiket">Seviye: ${h(sv.ad)}</p>
      </div>
    </div>
    <p class="kucuk">${GUVEN_ACIKLAMA}</p>
    <p class="soluk kucuk">${h(sv.etki)}</p>
    ${ceza}
    <button type="button" class="btn ikincil tam" data-guven>Puan tablosunu gör</button>
  </section>`;
  if ($('#skor-kart').dataset.imza !== html) {
    $('#skor-kart').dataset.imza = html;
    $('#skor-kart').innerHTML = html;
  }
}
$('#skor-kart').addEventListener('click', (e) => { if (e.target.closest('[data-guven]')) guvenAc(); });

// ================= Şikâyet =================
let sikayetMasaImza = '';
function sikayetCiz() {
  const sel = $('#sikayet-masa');
  const imza = D.tables.map((t) => t.id).join();
  if (imza !== sikayetMasaImza) {
    sikayetMasaImza = imza;
    const secili = sel.value;
    sel.innerHTML = '<option value="">Masa seç</option>' + [1, 2].map((k) => `<optgroup label="${k}. Kat">${
      D.tables.filter((t) => t.kat === k).map((t) => `<option value="${h(t.id)}">${h(t.id)}</option>`).join('')}</optgroup>`).join('');
    sel.value = secili;
  }
  // Yakınımdaki dolu masalar (aynı kat, ≤ 30 birim)
  const benim = masaBul(aktifOturum()?.tableId);
  const yakin = benim
    ? D.tables.filter((t) => t.kat === benim.kat && !benimMasalarim().includes(t.id) && t.durum !== 'bos')
      .map((t) => ({ t, m: Math.hypot(t.x - benim.x, t.y - benim.y) })).filter((x) => x.m <= 30)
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
$('#sikayet-masa').addEventListener('change', sikayetCiz);

const KATEGORI = { ses: '🔊 Ses', telefon: '📱 Telefon', hareket: '🚶 Hareket', diger: '❔ Diğer' };
const CIDDIYET = { 1: 'Düşük', 2: 'Orta', 3: 'Yüksek' };
$('#sikayet-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const tableId = $('#sikayet-masa').value;
  const metin = $('#sikayet-metin').value.trim();
  if (!tableId || !metin) { toast('Masa seç ve ne olduğunu yaz.', 'hata'); return; }
  const btn = $('#sikayet-btn');
  btn.disabled = true;
  btn.textContent = 'Gönderiliyor…';
  try {
    const c = await api('POST', '/api/complaints', { tableId, metin });
    const a = c.analiz || {};
    const cid = Number(a.ciddiyet) || 1;
    $('#sikayet-sonuc').innerHTML = `<div class="kart analiz">
      <p class="kart-baslik">Şikâyetin alındı · ${h(tableId)}</p>
      <div class="analiz-etiketler">
        <span class="analiz-hap">Konu: ${h(KATEGORI[a.kategori] || KATEGORI.diger)}</span>
        <span class="analiz-hap c-${cid}">Ciddiyet: ${CIDDIYET[cid] || CIDDIYET[1]}</span>
      </div>
      <p>${h(a.ozet)}</p>
      <p class="soluk kucuk">Yapay zekâ analizi. Şikâyetin anonim iletildi. Aynı masa için başka şikâyetler gelirse önce kullanıcı uyarılır, sonra görevli gelir.</p>
    </div>`;
    $('#sikayet-metin').value = '';
    toast('Şikâyetin gönderildi.', 'basari');
  } catch (err) {
    hataGoster(err);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Şikâyeti gönder';
  }
});

// ================= Bildirimler =================
const TUR_AD = {
  bilgi: 'Bilgi', mola_hatirlatma: 'Mola hatırlatması', mola_asim: 'Mola aşıldı', hala_burada: 'Hâlâ burada mısın?',
  gurultu_uyari: 'Gürültü uyarısı', yandi: 'Rezervasyon yandı', otomatik_cikis: 'Otomatik çıkış',
  supheli: 'Şüpheli masa', kontrol: 'Görevli kontrolü', masa_bosaldi: 'Masa boşaldı',
};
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
if (kullaniciId()) uygulamaBaslat(); else girisGoster();
