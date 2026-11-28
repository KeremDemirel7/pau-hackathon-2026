// YerVar — öğrenci uygulaması (index.html)
import {
  api, toast, hataGoster, h, saatYaz, simdi, skorBandi, skorRozeti, SEVIYE, sayacBaslat, yoklama,
  kullaniciId, kullaniciCikis, kullaniciListesiCiz, goreliZaman, depo, sureYaz,
} from './api.js';
import {
  krokiCiz, lejantCiz, klasikSatiri, segmentBagla, gorunumAl, gorunumYaz, masaEtiketi, ozellikListesi,
} from './kroki.js';

const $ = (s) => document.querySelector(s);

const D = {
  user: null,
  tables: [],
  doluluk: null,
  bildirimler: [],
  kat: 1,
  gorunum: gorunumAl(),
  kisi: 1,
  oneriler: [],
  oneriOdak: null,      // odaklanılan öneri sırası (null = hepsi)
  seciliMasa: null,
  sekme: 'harita',
  oturumImza: '',
  rezsizOneri: null,    // { sessionId, oneriler }
  sonGorulen: 0,        // bildirim sekmesi açıldığında görülen en yeni zaman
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

// ================= Başlangıç =================
// (başlatma dosyanın sonunda: tüm const tanımları hazır olsun diye)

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
    toast('Oturum bulunamadı, tekrar kullanıcı seç.', 'hata');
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
  haritaCiz();
  oturumCiz();
  skorCiz();
  sikayetCiz();
  bildirimCiz();
}

// ================= Sekmeler =================
function sekmeGec(ad, ciz = true) {
  if (!['harita', 'oturum', 'sikayet', 'bildirim'].includes(ad)) ad = 'harita';
  D.sekme = ad;
  for (const s of ['harita', 'oturum', 'sikayet', 'bildirim']) $(`#sekme-${s}`).hidden = s !== ad;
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

// ================= Üst çubuk =================
function ustCiz() {
  if (!D.user) return;
  $('#ust-skor').innerHTML = skorRozeti(D.user.guvenSkoru);
  $('#ust-ad').textContent = `${String(D.user.ad).split(' ')[0]} · Değiştir`;
  $('#ust-ad').setAttribute('aria-label', `${D.user.ad} — kullanıcı değiştir`);
}

// ================= Harita =================
segmentBagla($('#kat-secici'), D.kat, (v) => { D.kat = Number(v); haritaCiz(); });
segmentBagla($('#gorunum-secici'), D.gorunum, (v) => { D.gorunum = v; gorunumYaz(v); haritaCiz(); });
const katSeciciGuncelle = segmentBagla($('#kat-secici'), D.kat, () => {});

function oneriMasaIds() {
  if (D.oneriOdak != null) return D.oneriler[D.oneriOdak]?.tableIds || [];
  return D.oneriler.flatMap((o) => o.tableIds);
}

function haritaCiz() {
  const d = D.doluluk;
  if (d && d.toplam) {
    const yuzde = Math.round(((d.toplam - d.bos) / d.toplam) * 100);
    $('#doluluk-yuzde').innerHTML = `%${yuzde}<small> dolu</small>`;
    $('#doluluk-alt').textContent = `${d.bos} boş / ${d.toplam} masa`;
    $('#doluluk-cubuk').style.width = `${yuzde}%`;
  }
  $('#klasik-satir').innerHTML = klasikSatiri(D.tables);
  krokiCiz($('#kroki'), {
    tables: D.tables,
    kat: D.kat,
    gorunum: D.gorunum,
    seciliIds: D.seciliMasa ? [D.seciliMasa] : [],
    oneriIds: oneriMasaIds(),
    benimIds: benimMasalarim(),
    tiklanabilir: (t) => t.durum === 'bos',
    onMasa: masaTiklandi,
  });
  lejantCiz($('#lejant'), D.gorunum);
}

function masaTiklandi(t) {
  if (t.durum !== 'bos') {
    toast(`${t.id}: ${masaEtiketi(t, D.gorunum)}${t.durum === 'bos' ? '' : ' — rezerve edilemez'}`);
    return;
  }
  D.seciliMasa = t.id;
  haritaCiz();
  biletAc(t);
}

// ---- Rezervasyon engeli (sunucu da kontrol eder) ----
function rezervEngel() {
  const u = D.user;
  if (!u) return 'Kullanıcı bilgisi yükleniyor';
  if (aktifOturum()) return 'Zaten aktif bir oturumun var.';
  if (u.cezaBitis && Date.parse(u.cezaBitis) > simdi()) return `Ceza bitişi: ${saatYaz(u.cezaBitis)}`;
  if (u.seviye === 'yasakli') return 'Hesabın 24 saat yasaklı.';
  if (u.seviye === 'rezervasyonsuz') return 'Güven skorun rezervasyon için yetersiz. Kapıdan girip boş bir masaya doğrudan oturabilirsin.';
  return '';
}

const biletPanel = $('#bilet-panel');
function biletAc(t) {
  $('#bilet-kat').textContent = `${t.kat}. kat · ${t.cephe === 'ic' ? 'iç alan' : `${{ dogu: 'doğu', bati: 'batı', kuzey: 'kuzey', guney: 'güney' }[t.cephe] || t.cephe} cephe`}`;
  $('#bilet-baslik').textContent = `Masa ${t.id}`;
  const oz = ozellikListesi(t);
  $('#bilet-ozellik').innerHTML = oz.length ? oz.map((o) => `<li>${h(o)}</li>`).join('') : '<li>Standart masa</li>';
  const engel = rezervEngel();
  $('#bilet-not').textContent = engel || 'Rezerve ettikten sonra 20 dk içinde kapı QR\'ını okutman gerekir.';
  const btn = $('#bilet-rezerve');
  btn.disabled = Boolean(engel);
  btn.onclick = () => rezerveEt([t.id], btn);
  biletPanel.showModal();
}
biletPanel.addEventListener('close', () => { D.seciliMasa = null; haritaCiz(); });
// closedby desteklemeyen tarayıcılar için arka plana dokununca kapat
if (!('closedBy' in HTMLDialogElement.prototype)) {
  biletPanel.addEventListener('click', (e) => {
    if (e.target !== biletPanel) return;
    const r = biletPanel.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) biletPanel.close();
  });
}

async function rezerveEt(tableIds, btn) {
  if (btn) btn.disabled = true;
  try {
    await api('POST', '/api/reservations', { tableIds });
    toast(`${tableIds.join(', ')} rezerve edildi. 20 dk içinde kapı QR'ını okut.`, 'basari');
    if (biletPanel.open) biletPanel.close();
    D.oneriler = [];
    D.oneriOdak = null;
    $('#ai-sonuc').innerHTML = '';
    D.oturumImza = '';
    await yenile();
    sekmeGec('oturum');
  } catch (e) {
    hataGoster(e);
    if (btn) btn.disabled = false;
  }
}

// ================= AI öneri =================
segmentBagla($('#kisi-secici'), D.kisi, (v) => { D.kisi = Number(v); });

const FILTRE_METIN = (f = {}) => {
  const p = [];
  if (f.priz === true) p.push('⚡ prizli'); if (f.priz === false) p.push('prizsiz');
  if (f.camKenari === true) p.push('🪟 cam kenarı'); if (f.camKenari === false) p.push('cam kenarı olmayan');
  if (f.sessiz === true) p.push('🤫 sessiz');
  if (f.gunes === 'istiyor') p.push('☀ güneşli'); if (f.gunes === 'istemiyor') p.push('güneş almayan');
  if (f.kat) p.push(`${f.kat}. kat`);
  return p;
};

$('#ai-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#ai-btn');
  btn.disabled = true;
  btn.textContent = 'Düşünüyor…';
  try {
    const cevap = await api('POST', '/api/ai/recommend', { metin: $('#ai-metin').value.trim(), kisiSayisi: D.kisi });
    D.oneriler = cevap.oneriler || [];
    D.oneriOdak = null;
    oneriCiz(cevap.filtre);
    const ilk = D.oneriler[0]?.tableIds?.[0];
    const masa = D.tables.find((t) => t.id === ilk);
    if (masa && masa.kat !== D.kat) { D.kat = masa.kat; katSeciciGuncelle(D.kat); }
    haritaCiz();
  } catch (err) {
    hataGoster(err);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Öner';
  }
});

function oneriCiz(filtre) {
  const kutu = $('#ai-sonuc');
  if (!D.oneriler.length) {
    kutu.innerHTML = '<p class="bilgi-kutu">Bu isteğe uyan boş masa bulamadım. Daha az koşulla tekrar dene.</p>';
    return;
  }
  const anlasilan = FILTRE_METIN(filtre);
  const engel = rezervEngel();
  kutu.innerHTML = (anlasilan.length ? `<p class="kucuk soluk">Anladığım: ${h(anlasilan.join(', '))}</p>` : '')
    + (engel ? `<p class="bilgi-kutu">${h(engel)}</p>` : '')
    + D.oneriler.map((o, i) => `
      <div class="oneri-kart">
        <div class="oneri-ust">
          ${o.tableIds.map((id) => `<button type="button" class="masa-cip" data-odak="${i}" aria-label="${h(id)} haritada göster">${h(id)}</button>`).join('')}
          <span class="puan">${h(o.puan)} puan</span>
        </div>
        <p class="oneri-neden">${h(o.neden)}</p>
        <button type="button" class="btn tam" data-rezerve="${i}" ${engel ? 'disabled' : ''}>Bunu rezerve et</button>
      </div>`).join('');
}

$('#ai-sonuc').addEventListener('click', (e) => {
  const odak = e.target.closest('[data-odak]');
  if (odak) {
    D.oneriOdak = Number(odak.dataset.odak);
    const masa = D.tables.find((t) => t.id === D.oneriler[D.oneriOdak]?.tableIds[0]);
    if (masa && masa.kat !== D.kat) { D.kat = masa.kat; katSeciciGuncelle(D.kat); }
    haritaCiz();
    $('#kroki').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const rez = e.target.closest('[data-rezerve]');
  if (rez) rezerveEt(D.oneriler[Number(rez.dataset.rezerve)].tableIds, rez);
});

// ================= Oturumum =================
const DURUM_AD = { rezerve: 'Rezerve edildi', iceride: 'Kütüphanedesin', oturuyor: 'Masandasın', molada: 'Moladasın', cikti: 'Dışarıdasın' };

function oturumCiz() {
  const s = aktifOturum();
  const asildi = s?.durum === 'molada' && s.molaBitis && Date.parse(s.molaBitis) <= simdi();
  const imza = JSON.stringify([s, asildi, D.rezsizOneri?.sessionId]);
  if (imza === D.oturumImza) return;
  D.oturumImza = imza;
  const kap = $('#oturum-icerik');

  if (!s) {
    kap.innerHTML = `<div class="kart bos-durum">
      <div class="buyuk-ikon" aria-hidden="true">🎟</div>
      <p class="kart-baslik">Aktif oturumun yok</p>
      <p class="soluk">Haritadan boş bir masa seç ve rezerve et.</p>
      <button type="button" class="btn tam" data-git="harita" style="margin-top:16px">Haritaya git</button>
    </div>`;
    return;
  }

  const kod = s.tableId ? `Masa ${s.tableId}` : 'Masa seç';
  const grup = s.grupMasalari?.length ? `<div class="bilet-grup">Grup: ${h(s.grupMasalari.join(', '))}</div>` : '';
  const masa = D.tables.find((t) => t.id === s.tableId);
  let govde = '';

  const sayac = (hedef, aciklama) => hedef
    ? `<div><div class="geri-sayim" data-hedef="${h(hedef)}">${sureYaz(Date.parse(hedef) - simdi())}</div><p class="soluk kucuk">${aciklama}</p></div>` : '';
  const qrLink = (tur, metin) => `<a class="kucuk" href="scan.html?type=${tur}${s.tableId && tur === 'table' ? `&id=${encodeURIComponent(s.tableId)}` : ''}">${metin}</a>`;

  switch (s.durum) {
    case 'rezerve':
      govde = sayac(s.sonGecerlilik, 'Kapı QR\'ını okutman için kalan süre')
        + `<p class="kucuk">Süre dolarsa rezervasyon yanar ve güven skorun düşer.</p>`
        + `<button type="button" class="btn tehlike-ince tam" data-eylem="iptal">Rezervasyonu iptal et</button>`
        + qrLink('entrance', 'Kapı QR sayfasını bu cihazda aç');
      break;
    case 'iceride':
      if (s.tableId) {
        govde = sayac(s.sonGecerlilik, 'Masa QR\'ını okutman için kalan süre')
          + `<p class="kucuk">Masana geç ve masadaki QR'ı okut.</p>` + qrLink('table', 'Masa QR sayfasını bu cihazda aç');
      } else {
        govde = `<p class="bilgi-kutu">Boş bir masaya otur, masa QR'ını okut.</p>`
          + sayac(s.sonGecerlilik, 'Masa QR\'ını okutman için kalan süre')
          + rezsizOneriHtml();
      }
      break;
    case 'oturuyor':
      govde = (s.halaBuradaSoruldu ? `<p class="uyari-kutu">Hâlâ burada mısın? 15 dk içinde cevap vermezsen masan şüpheli işaretlenir.</p>` : '')
        + sayac(s.oturumBitis, 'Oturumunun bitmesine kalan süre')
        + `<div class="btn-grup iki">
            <button type="button" class="btn ikincil" data-eylem="mola-yemek">Yemek molası (60 dk)</button>
            <button type="button" class="btn ikincil" data-eylem="mola-ihtiyac">İhtiyaç molası (15 dk)</button>
          </div>
          <p class="soluk kucuk">Molayı çıkıştaki QR'dan da alabilirsin.</p>
          <div class="btn-grup iki">
            <button type="button" class="btn ikincil" data-eylem="uzat-oturum">Süreyi uzat</button>
            <button type="button" class="btn ${s.halaBuradaSoruldu ? 'turkuaz vurgulu' : 'ikincil'}" data-eylem="hala">Hâlâ buradayım</button>
          </div>`;
      break;
    case 'molada': {
      const tur = s.molaTuru === 'yemek' ? 'Yemek molası' : s.molaTuru === 'ihtiyac' ? 'İhtiyaç molası' : 'Mola';
      govde = asildi
        ? `<p class="uyari-kutu">Mola süren aşıldı! Masa ${h(saatYaz(s.sonGecerlilik))}'de boşaltılacak.</p>`
          + sayac(s.sonGecerlilik, 'Masanın boşaltılmasına kalan süre')
          + `<button type="button" class="btn tehlike tam" data-eylem="uzat-mola">Molayı uzat (−3 puan)</button>`
        : sayac(s.molaBitis, `${tur} için kalan süre`)
          + `<button type="button" class="btn ikincil tam" data-eylem="uzat-mola">Molayı uzat</button>`;
      govde += `<p class="soluk kucuk">Döndüğünde masandaki QR'ı okut.</p>` + qrLink('table', 'Masa QR sayfasını bu cihazda aç');
      break;
    }
    case 'cikti':
      govde = sayac(s.sonGecerlilik, 'Masana dönmen için kalan süre')
        + `<p class="kucuk">Süre içinde masa QR'ını okutmazsan oturumun biter ve masa boşalır.</p>`
        + qrLink('table', 'Masa QR sayfasını bu cihazda aç');
      break;
  }

  kap.innerHTML = `<article class="bilet">
    <div class="bilet-ust">
      <div class="bilet-etiket">${masa ? `${masa.kat}. kat` : 'YerVar bileti'}${s.uzatildi ? ' · süre uzatıldı' : ''}</div>
      <div class="bilet-kod">${h(kod)}</div>${grup}
    </div>
    <div class="bilet-yirtik"><i></i></div>
    <div class="bilet-alt">
      <span class="durum-hap ${h(s.durum)}">${DURUM_AD[s.durum] || h(s.durum)}</span>
      ${govde}
    </div>
  </article>`;

  if (s.durum === 'iceride' && !s.tableId && D.rezsizOneri?.sessionId !== s.id) rezsizOneriGetir(s.id);
}

function rezsizOneriHtml() {
  const o = D.rezsizOneri?.oneriler;
  if (!o) return '<p class="soluk kucuk">Sana uygun masalar aranıyor…</p>';
  if (!o.length) return '<p class="soluk kucuk">Şu an önerilecek boş masa yok, haritaya göz at.</p>';
  return `<p class="kart-baslik">Önerilen masalar</p>` + o.map((x) => `
    <div class="oneri-kart"><div class="oneri-ust">${x.tableIds.map((id) => `<span class="masa-cip">${h(id)}</span>`).join('')}<span class="puan">${h(x.puan)} puan</span></div>
    <p class="oneri-neden">${h(x.neden)}</p></div>`).join('');
}

async function rezsizOneriGetir(sessionId) {
  D.rezsizOneri = { sessionId, oneriler: null };
  try {
    const c = await api('POST', '/api/ai/recommend', { metin: '', kisiSayisi: 1 });
    D.rezsizOneri = { sessionId, oneriler: c.oneriler || [] };
  } catch {
    D.rezsizOneri = { sessionId, oneriler: [] };
  }
  D.oturumImza = '';
  oturumCiz();
}

const EYLEMLER = {
  iptal: async (s) => { await api('DELETE', `/api/reservations/${encodeURIComponent(s.id)}`); return 'Rezervasyon iptal edildi.'; },
  'mola-yemek': async () => { await api('POST', '/api/scan/exit', { tur: 'yemek' }); return 'Yemek molası başladı. Afiyet olsun!'; },
  'mola-ihtiyac': async () => { await api('POST', '/api/scan/exit', { tur: 'ihtiyac' }); return 'İhtiyaç molası başladı.'; },
  'uzat-oturum': async () => { await api('POST', '/api/session/extend', { tur: 'oturum' }); return 'Oturum süren uzatıldı.'; },
  'uzat-mola': async () => { await api('POST', '/api/session/extend', { tur: 'mola' }); return 'Molan uzatıldı.'; },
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
  const band = skorBandi(u.guvenSkoru);
  const sv = SEVIYE[u.seviye] || SEVIYE.normal;
  const ceza = u.cezaBitis && Date.parse(u.cezaBitis) > simdi()
    ? `<p class="uyari-kutu" style="grid-column:1/-1">Yeni rezervasyon cezası: ${h(saatYaz(u.cezaBitis))}'e kadar.</p>` : '';
  $('#skor-kart').innerHTML = `<div class="skor-kart">
    <div class="skor-buyuk ${band}" aria-label="Güven skoru ${h(u.guvenSkoru)}">${h(u.guvenSkoru)}</div>
    <div><div class="soluk kucuk">Güven skorun</div><div class="skor-etiket">${h(sv.ad)}</div></div>
    <p class="skor-etki">${h(sv.etki)}</p>
    ${ceza}
  </div>`;
}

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
  // Yakınımdaki masalar (aynı kat, ≤ 30 birim)
  const benim = D.tables.find((t) => t.id === aktifOturum()?.tableId);
  const yakin = benim
    ? D.tables.filter((t) => t.kat === benim.kat && !benimMasalarim().includes(t.id) && t.durum !== 'bos')
      .map((t) => ({ t, m: Math.hypot(t.x - benim.x, t.y - benim.y) })).filter((x) => x.m <= 30)
      .sort((a, b) => a.m - b.m).slice(0, 6)
    : [];
  $('#yakin-alan').hidden = !yakin.length;
  $('#yakin-masalar').innerHTML = yakin.map(({ t }) =>
    `<button type="button" class="masa-cip" data-masa="${h(t.id)}" aria-pressed="${sel.value === t.id}">${h(t.id)}</button>`).join('');
}
$('#yakin-masalar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-masa]');
  if (!b) return;
  $('#sikayet-masa').value = b.dataset.masa;
  sikayetCiz();
});
$('#sikayet-masa').addEventListener('change', sikayetCiz);

const KATEGORI = { ses: ['🔊', 'Ses'], telefon: ['📱', 'Telefon'], hareket: ['🚶', 'Hareket'], diger: ['❔', 'Diğer'] };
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
    const [ikon, ad] = KATEGORI[a.kategori] || KATEGORI.diger;
    const cid = Number(a.ciddiyet) || 1;
    $('#sikayet-sonuc').innerHTML = `<div class="kart analiz">
      <div class="analiz-ust">
        <span class="analiz-ikon" aria-hidden="true">${ikon}</span>
        <div><div class="kart-baslik">${h(ad)} şikâyeti alındı</div>
          <div class="kucuk soluk">Ciddiyet <span class="ciddiyet" aria-label="${cid} / 3">${[1, 2, 3].map((n) => `<i class="${n <= cid ? 'dolu' : ''}"></i>`).join('')}</span></div>
        </div>
      </div>
      <p>${h(a.ozet)}</p>
      <p class="soluk kucuk">Yapay zekâ analizi · Şikâyetin anonim olarak iletildi. Aynı masa için başka şikâyetler gelirse önce kullanıcı uyarılır, sonra görevli gelir.</p>
    </div>`;
    $('#sikayet-metin').value = '';
    toast('Şikâyetin gönderildi.', 'basari');
  } catch (err) {
    hataGoster(err);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Gönder';
  }
});

// ================= Bildirimler =================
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

  if (D.sekme !== 'bildirim') return;
  const esik = D.acilistaGorulen ?? 0;
  $('#bildirim-liste').innerHTML = liste.length
    ? liste.map((b) => `<li class="bildirim t-${h(b.tur)} ${!b.okundu && Date.parse(b.zaman) > esik ? 'okunmamis' : ''}">
        <span class="bildirim-mesaj">${h(b.mesaj)}</span>
        <span class="bildirim-zaman">${h(goreliZaman(b.zaman))}${b.tableId ? ` · ${h(b.tableId)}` : ''}</span>
      </li>`).join('')
    : '<li class="kart bos-durum"><div class="buyuk-ikon" aria-hidden="true">🔔</div><p class="soluk">Henüz bildirimin yok.</p></li>';
}

// ================= Başlat =================
if (kullaniciId()) uygulamaBaslat(); else girisGoster();
