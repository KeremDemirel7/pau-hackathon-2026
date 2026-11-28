// YerVar — görevli paneli (staff.html) · A Blok
import { api as apiKimlikli, toast, hataGoster, h, saatAyarla, simdi, yoklama, goreliZaman, saatYaz } from './api.js';
import { krokiCiz, lejantCiz, segmentBagla } from './kroki.js';

// Görevli paneli öğrenci kimliği göndermez
const api = (m, p, b) => apiKimlikli(m, p, b, { kimliksiz: true });
const $ = (s) => document.querySelector(s);
const yaz = (el, html) => { if (el._sonHtml !== html) { el.innerHTML = html; el._sonHtml = html; } };

const D = {
  tables: [], doluluk: null, bildirimler: [], users: [], stats: null, sikayetler: [], konum: null,
  secili: null, filtre: 'tumu', sonHata: '', gorulenKontrol: null, vurgu: null,
};
const DURUM_AD = { bos: 'Boş', rezerve: 'Rezerve', dolu: 'Dolu', molada: 'Molada' };
const KATEGORI_AD = { gurultu: 'Gürültü', telefon: 'Telefon', yemek: 'Yemek', masa_isgali: 'Masa işgali', diger: 'Diğer' };
const YON_AD = { dogu: 'doğu', bati: 'batı', kuzey: 'kuzey', guney: 'güney' };
const KONUM_AD = { salonda: 'Salonda', evde: 'Evde', kapali: 'Kapalı' };
const ozellikler = (t) => [
  t.priz && 'Prizli',
  t.camKenari && `Cam kenarı${t.pencereYonu ? ` (${YON_AD[t.pencereYonu] || t.pencereYonu})` : ''}`,
  t.bolge === 'sessiz' && 'Sessiz bölge',
].filter(Boolean).join(' · ') || 'Standart koltuk';

// ---------- Simülasyon saati (sunucu saatinden, saniyelik ilerler) ----------
const saatCiz = () => {
  $('#sim-saat').textContent = new Date(simdi()).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const ms = $('#menu-saat');
  if (ms) ms.textContent = new Date(simdi()).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
};
setInterval(saatCiz, 1000);

// ---------- Sayma animasyonu ----------
const azHareket = matchMedia('(prefers-reduced-motion: reduce)');
const fmt1 = (n) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmt0 = (n) => Math.round(n).toLocaleString('tr-TR');
const animasyonlar = new Map();
function say(el, hedef, bicim) {
  const eski = Number(el.dataset.deger ?? 0);
  el.dataset.deger = String(hedef);
  if (eski === hedef || azHareket.matches) { el.textContent = bicim(hedef); return; }
  cancelAnimationFrame(animasyonlar.get(el));
  const bas = performance.now();
  const sure = 900;
  const adim = (t) => {
    const k = Math.min(1, (t - bas) / sure);
    const e = 1 - (1 - k) ** 3;
    el.textContent = bicim(eski + (hedef - eski) * e);
    if (k < 1) animasyonlar.set(el, requestAnimationFrame(adim));
  };
  animasyonlar.set(el, requestAnimationFrame(adim));
}

// ---------- Bildirim önceliği ----------
// kırmızı = kontrole git, turuncu = eşya olabilir, gri = bilgi (bilinmeyen türler dahil)
const KIRMIZI = new Set(['kontrole_git']);
const TURUNCU = new Set(['esya_olabilir']);
const ONCELIK = { kirmizi: 'Kontrole git', turuncu: 'Uyarı', gri: 'Bilgi' };
const oncelik = (b) => (KIRMIZI.has(b.tur) ? 'kirmizi' : TURUNCU.has(b.tur) ? 'turuncu' : 'gri');
const aksiyonGerekli = (b) => !b.cozuldu && oncelik(b) !== 'gri';
const zamanMs = (b) => Date.parse(b.zaman) || 0;
// Çözülmemişler en yeni üstte; çözülenler soluk ve en altta
const sirala = (liste) => [...liste].sort((a, b) => (Boolean(a.cozuldu) - Boolean(b.cozuldu)) || (zamanMs(b) - zamanMs(a)));

// ---------- Yoklama ----------
async function yenile() {
  const sonuclar = await Promise.allSettled([
    api('GET', '/api/health'),
    api('GET', '/api/stats'),
    api('GET', '/api/tables'),
    api('GET', '/api/notifications?rol=gorevli'),
    api('GET', '/api/users'),
    api('GET', '/api/staff/complaints'),
    api('GET', '/api/admin/location'),
  ]);
  const [saglik, stats, tablolar, bildirim, kullanicilar, sikayet, konum] = sonuclar;
  const hata = sonuclar.find((r) => r.status === 'rejected');
  if (hata && hata.reason?.message !== D.sonHata) hataGoster(hata.reason);
  D.sonHata = hata ? hata.reason?.message : '';

  if (saglik.status === 'fulfilled' && saglik.value?.time) { saatAyarla(saglik.value.time); saatCiz(); }
  if (stats.status === 'fulfilled') D.stats = stats.value;
  if (tablolar.status === 'fulfilled') {
    D.tables = tablolar.value?.tables || [];
    D.doluluk = tablolar.value?.doluluk || null;
  }
  if (bildirim.status === 'fulfilled') D.bildirimler = Array.isArray(bildirim.value) ? bildirim.value : [];
  if (kullanicilar.status === 'fulfilled') D.users = Array.isArray(kullanicilar.value) ? kullanicilar.value : [];
  if (sikayet.status === 'fulfilled') D.sikayetler = Array.isArray(sikayet.value) ? sikayet.value : [];
  if (konum.status === 'fulfilled') D.konum = konum.value?.mod || null;
  yeniKontrolBak();
  hepsiniCiz();
}

// Yeni "kontrole_git" geldiğinde kısa uyarı (ilk yüklemede toast yok)
function yeniKontrolBak() {
  const kontroller = D.bildirimler.filter((b) => b.tur === 'kontrole_git');
  if (D.gorulenKontrol) {
    const yeni = kontroller.filter((b) => !D.gorulenKontrol.has(b.id));
    if (yeni.length) {
      toast(`Kontrole git: ${yeni[0].tableId || ''}`.trim(), 'hata');
      D.vurgu = new Set(yeni.map((b) => b.id));
      setTimeout(() => { D.vurgu = null; akisCiz(); }, 4000);
    }
  }
  D.gorulenKontrol = new Set(kontroller.map((b) => b.id));
}

function hepsiniCiz() {
  ozetCiz();
  haritaCiz();
  detayCiz();
  sikayetCiz();
  akisCiz();
  demoCiz();
}

// ---------- Değer kartı + özet satırı ----------
function ozetCiz() {
  const s = D.stats || {};
  say($('#kurtarilan'), Number(s.kurtarilanMasaSaat) || 0, fmt1);
  say($('#o-yanan'), Number(s.yananRezervasyon) || 0, fmt0);
  say($('#o-otomatik'), Number(s.otomatikBosaltma) || 0, fmt0);

  const sayDurum = (durum) => D.tables.filter((t) => t.durum === durum).length;
  const d = D.doluluk;
  const toplam = d?.toplam || D.tables.length;
  const bos = d?.bos ?? sayDurum('bos');
  $('#o-dolu').textContent = toplam ? `%${Math.round(((toplam - bos) / toplam) * 100)}` : '%–';
  $('#o-bos').textContent = bos;
  $('#o-molada').textContent = sayDurum('molada');
  $('#o-rezerve').textContent = sayDurum('rezerve');
}

// ---------- Harita ----------
function haritaCiz() {
  lejantCiz($('#lejant'), { mod: 'gorevli' });
  krokiCiz($('#kroki'), {
    tables: D.tables, mod: 'gorevli',
    seciliIds: D.secili ? [D.secili] : [],
    tiklanabilir: () => true,
    onMasa: (t) => masaSec(t.id),
  });
}

function masaSec(id) {
  const t = D.tables.find((x) => x.id === id);
  if (!t) return;
  D.secili = id;
  haritaCiz();
  detayCiz();
}

// ---------- Masa detay paneli ----------
function detayCiz() {
  const kutu = $('#detay');
  const t = D.tables.find((x) => x.id === D.secili);
  if (!t) {
    yaz(kutu, `<h2 class="kart-baslik" id="detay-baslik">Masa detayı</h2>
      <p class="soluk">Ayrıntı görmek için haritada ya da bildirim kartında bir masaya tıkla.</p>`);
    return;
  }
  const kisi = t.kullaniciAd ? h(t.kullaniciAd) : '<span class="soluk">—</span>';
  const olaylar = sirala(D.bildirimler.filter((b) => b.tableId === t.id)).slice(0, 4);
  const sik = D.sikayetler.filter((g) => g.tableId === t.id && g.durum === 'bekliyor');
  const sikHtml = sik.length
    ? `<p class="detay-uyari">Açık şikâyet: ${sik.map((g) => `${h((g.kategoriler || []).map((k) => KATEGORI_AD[k] || k).join(', '))} (${h(fmt1(g.toplamAgirlik || 0))} / 4)`).join('; ')}</p>` : '';
  const olayHtml = `<div>
      <p class="alt-baslik">Bu masayla ilgili bildirimler</p>
      ${olaylar.length ? `<ul class="olaylar">${olaylar.map((b) => `
        <li class="${b.cozuldu ? 'cozuldu' : ''}"><time datetime="${h(b.zaman)}">${h(saatYaz(b.zaman))}</time>
          <span class="metin">${h(b.mesaj)}${b.cozuldu ? ' (çözüldü)' : ''}</span></li>`).join('')}</ul>`
        : '<p class="detay-not">Bu masa için kayıtlı bildirim yok.</p>'}
    </div>`;
  const acik = D.bildirimler.find((b) => b.tableId === t.id && b.tur === 'esya_olabilir' && !b.cozuldu);
  const eylem = acik
    ? `<div class="detay-eylem"><button type="button" class="btn" data-id="${h(acik.id)}" data-aksiyon="kontrol_edildi">Kontrol edildi</button></div>` : '';

  yaz(kutu, `<h2 class="gizli-etiket" id="detay-baslik">Masa detayı: ${h(t.id)}</h2>
    <div class="detay-ust">
      <span class="detay-kod">${h(t.id)}</span>${t.masaNo ? `<span class="detay-masa">Masa ${h(t.masaNo)} · Koltuk ${h(t.koltuk || '')}</span>` : ''}
      <button type="button" class="detay-kapat" data-kapat>Kapat</button>
    </div>
    <dl class="bilgi-tablo">
      <dt>Durum</dt><dd><i class="durum-nokta ${h(t.durum)}" aria-hidden="true"></i>${h(DURUM_AD[t.durum] || t.durum)}${t.esyaliBos ? ' (eşyalı)' : ''}</dd>
      <dt>Kullanıcı</dt><dd>${kisi}</dd>
      <dt>Özellikler</dt><dd>${h(ozellikler(t))}</dd>
    </dl>
    ${sikHtml}
    ${olayHtml}
    ${eylem}`);
}

$('#detay').addEventListener('click', (e) => {
  if (e.target.closest('[data-kapat]')) { D.secili = null; haritaCiz(); detayCiz(); return; }
  const b = e.target.closest('[data-aksiyon]');
  if (b) aksiyonCalistir(b);
});

// ---------- Şikâyet kuyruğu ----------
function sikayetCiz() {
  const zaman = (g) => Date.parse(g.zaman) || 0;
  const bekleyen = D.sikayetler.filter((g) => g.durum === 'bekliyor').sort((a, b) => zaman(b) - zaman(a));
  const biten = D.sikayetler.filter((g) => g.durum !== 'bekliyor').sort((a, b) => zaman(b) - zaman(a)).slice(0, 5);
  $('#sikayet-sayi').textContent = bekleyen.length ? `(${bekleyen.length})` : '';
  const kart = (g) => {
    const ag = Number(g.toplamAgirlik) || 0;
    const kontrol = g.durum === 'bekliyor' && ag >= 4;
    const kat = (g.kategoriler || []).map((k) => KATEGORI_AD[k] || k).join(', ') || 'Diğer';
    const durumEtiket = g.durum === 'dogrulandi' ? 'Doğrulandı' : g.durum === 'sorun_yok' ? 'Sorun yok' : '';
    return `<li class="sikayet-kart${g.durum !== 'bekliyor' ? ' cozuldu' : ''}${kontrol ? ' kontrol' : ''}" data-masa-kart="${h(g.tableId)}">
      <div class="bildirim-ust">
        <button type="button" class="masa-cip" data-masa="${h(g.tableId)}" aria-label="${h(g.tableId)} masasını haritada göster">${h(g.tableId)}</button>
        <strong>${h(kat)}</strong>
        ${kontrol ? '<span class="oncelik kontrol-rozet">Kontrole git</span>' : ''}
        ${durumEtiket ? `<span class="oncelik">${durumEtiket}</span>` : ''}
        <span class="bildirim-zaman"><time datetime="${h(g.zaman)}">${h(saatYaz(g.zaman))}</time></span>
      </div>
      <p class="sikayet-meta">Ağırlık <b>${h(fmt1(ag))} / 4</b> · ${h(g.sayi ?? 0)} kişi · Masada: ${g.kullaniciAd ? h(g.kullaniciAd) : '—'}</p>
      ${g.ozet ? `<p class="bildirim-mesaj">${h(g.ozet)}</p>` : ''}
      ${g.durum === 'bekliyor' ? `<div class="bildirim-eylem">
        <button type="button" class="btn tehlike" data-id="${h(g.id)}" data-karar="dogrula">Doğrula (−10)</button>
        <button type="button" class="btn ikincil" data-id="${h(g.id)}" data-karar="sorun_yok">Sorun yok</button></div>` : ''}
    </li>`;
  };
  const liste = [...bekleyen, ...biten];
  yaz($('#sikayetler'), liste.length ? liste.map(kart).join('') : '<li class="bos-durum soluk">Bekleyen şikâyet yok.</li>');
}

$('#sikayetler').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-karar]');
  if (b) {
    const grup = b.parentElement.querySelectorAll('button');
    for (const x of grup) x.disabled = true;
    try {
      await api('POST', `/api/staff/complaints/${encodeURIComponent(b.dataset.id)}/resolve`, { karar: b.dataset.karar });
      toast(b.dataset.karar === 'dogrula' ? 'Şikâyet doğrulandı, masadakine −10 puan.' : 'Şikâyet kapatıldı: sorun yok.', 'basari');
      await yenile();
    } catch (err) {
      hataGoster(err);
      for (const x of grup) if (x.isConnected) x.disabled = false;
    }
    return;
  }
  const m = e.target.closest('[data-masa]') || e.target.closest('[data-masa-kart]');
  if (m) masaSec(m.dataset.masa || m.dataset.masaKart);
});

// ---------- Bildirim akışı ----------
segmentBagla($('#akis-filtre'), D.filtre, (v) => { D.filtre = v; akisCiz(); });

function kartEylemleri(b) {
  if (b.tur === 'esya_olabilir') {
    return `<button type="button" class="btn" data-id="${h(b.id)}" data-aksiyon="kontrol_edildi">Kontrol edildi</button>`;
  }
  if (b.tur === 'kontrole_git') return '<span class="detay-not">Şikâyet kuyruğundan Doğrula / Sorun yok seç.</span>';
  return '';
}

function akisCiz() {
  const aksiyonSayi = D.bildirimler.filter(aksiyonGerekli).length;
  $('#aksiyon-sayi').textContent = aksiyonSayi ? `(${aksiyonSayi})` : '';
  const liste = sirala(D.filtre === 'aksiyon' ? D.bildirimler.filter(aksiyonGerekli) : D.bildirimler);
  const ul = $('#bildirimler');
  if (!liste.length) {
    yaz(ul, `<li class="bos-durum soluk">${D.filtre === 'aksiyon'
      ? 'Aksiyon gereken bildirim yok. Her şey yolunda.' : 'Şu an bildirim yok. Her şey yolunda.'}</li>`);
    return;
  }
  yaz(ul, liste.map((b) => {
    const p = oncelik(b);
    const masa = b.tableId
      ? `<button type="button" class="masa-cip" data-masa="${h(b.tableId)}" aria-label="${h(b.tableId)} masasını haritada göster">${h(b.tableId)}</button>`
      : '';
    const eylem = b.cozuldu ? '' : kartEylemleri(b);
    return `<li class="bildirim p-${p}${b.cozuldu ? ' cozuldu' : ''}${D.vurgu?.has(b.id) ? ' vurgu' : ''}"${b.tableId ? ` data-masa-kart="${h(b.tableId)}"` : ''}>
      <div class="bildirim-ust">
        <span class="oncelik">${b.cozuldu ? 'Çözüldü' : ONCELIK[p]}</span>
        ${masa}
        <span class="bildirim-zaman"><time datetime="${h(b.zaman)}">${h(saatYaz(b.zaman))}</time> · ${h(goreliZaman(b.zaman))}</span>
      </div>
      <p class="bildirim-mesaj">${h(b.mesaj)}</p>
      ${eylem ? `<div class="bildirim-eylem">${eylem}</div>` : ''}
    </li>`;
  }).join(''));
}

$('#bildirimler').addEventListener('click', (e) => {
  const b = e.target.closest('[data-aksiyon]');
  if (b) { aksiyonCalistir(b); return; }
  const m = e.target.closest('[data-masa]') || e.target.closest('[data-masa-kart]');
  if (m) masaSec(m.dataset.masa || m.dataset.masaKart);
});

// ---------- Bildirim çözme (kart ve detay paneli ortak) ----------
async function aksiyonCalistir(b) {
  const grup = b.parentElement.querySelectorAll('button');
  for (const x of grup) x.disabled = true;
  try {
    await api('POST', `/api/staff/notifications/${encodeURIComponent(b.dataset.id)}/resolve`, { aksiyon: b.dataset.aksiyon });
    toast('Kontrol edildi olarak işaretlendi.', 'basari');
    await yenile();
  } catch (err) {
    hataGoster(err);
    for (const x of grup) if (x.isConnected) x.disabled = false;
  }
}

// ---------- Demo kontrolleri (popover menü) ----------
const menu = $('#demo-menu');
const tetik = $('#demo-tetik');
// Invoker Commands (commandfor) desteklenmiyorsa popovertarget ile aynı davranış
if (!('command' in HTMLButtonElement.prototype) && 'popoverTargetElement' in HTMLButtonElement.prototype) {
  tetik.popoverTargetElement = menu;
}
menu.addEventListener('toggle', (e) => {
  const acik = e.newState === 'open';
  tetik.setAttribute('aria-expanded', String(acik));
  if (!acik) sifirlaNormal(); else demoCiz();
});
const menuKapat = () => { try { menu.hidePopover(); } catch { /* zaten kapalı */ } };

// Konum rozeti, konum düğmeleri, sim saat ve öğrenci listesi
function demoCiz() {
  const rozet = $('#konum-rozet');
  rozet.textContent = `📍 ${KONUM_AD[D.konum] || '–'}`;
  rozet.dataset.mod = D.konum || '';
  for (const b of document.querySelectorAll('#konum-grup [data-mod]')) {
    const secili = b.dataset.mod === D.konum;
    b.setAttribute('aria-pressed', String(secili));
    b.classList.toggle('secili', secili);
  }
  const simId = (() => { try { return localStorage.getItem('yervar.userId') || 'u1'; } catch { return 'u1'; } })();
  const simU = D.users.find((u) => u.id === simId);
  const simEl = $('#sim-kullanici'); if (simEl) simEl.textContent = simU ? simU.ad : simId;
  yaz($('#ogr-liste'), D.users.map((u) => `<li><button type="button" class="ogr-btn${u.id === simId ? ' secili' : ''}" aria-pressed="${u.id === simId}" data-uid="${h(u.id)}">
      <span>${h(u.ad)}</span><span class="ogr-skor">${h(u.guvenSkoru)}</span></button></li>`).join(''));
}

$('#konum-grup').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-mod]');
  if (!b) return;
  try {
    const r = await api('POST', '/api/admin/location', { mod: b.dataset.mod });
    D.konum = r?.mod || b.dataset.mod;
    toast(`Konum: ${KONUM_AD[D.konum] || D.konum}`, 'basari');
    demoCiz();
  } catch (err) { hataGoster(err); }
});

$('#ogr-liste').addEventListener('click', (e) => {
  const b = e.target.closest('[data-uid]');
  if (!b) return;
  try { localStorage.setItem('yervar.userId', b.dataset.uid); } catch { /* yoksay */ }
  demoCiz();
  toast('Simüle kullanıcı değişti; öğrenci sekmesi açılıyor', 'basari');
  window.open('/#oturum', 'ogrenci');
});

menu.querySelector('.zaman-grup').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-dakika]');
  if (!b) return;
  const dakika = Number(b.dataset.dakika);
  b.disabled = true;
  try {
    await api('POST', '/api/admin/time-skip', { dakika });
    toast(`Zaman ${dakika} dk ileri alındı.`, 'basari');
    await yenile();
  } catch (err) { hataGoster(err); } finally { b.disabled = false; }
});

// Sıfırla: iki aşamalı (ilk tık onay ister, 3 sn içinde ikinci tık sıfırlar)
const sifirla = $('#sifirla');
let onayZamani = null;
function sifirlaNormal() {
  clearTimeout(onayZamani); onayZamani = null;
  sifirla.textContent = '↺ Sıfırla';
  sifirla.classList.remove('onay');
}
sifirla.addEventListener('click', async () => {
  if (!onayZamani) {
    sifirla.textContent = 'Emin misin? Tekrar bas';
    sifirla.classList.add('onay');
    onayZamani = setTimeout(sifirlaNormal, 3000);
    return;
  }
  sifirlaNormal();
  sifirla.disabled = true;
  try {
    await api('POST', '/api/admin/reset');
    toast('Demo verisi sıfırlandı.', 'basari');
    D.secili = null;
    D.gorulenKontrol = null;
    menuKapat();
    await yenile();
  } catch (err) { hataGoster(err); } finally { sifirla.disabled = false; }
});

yoklama(yenile, 3000);
