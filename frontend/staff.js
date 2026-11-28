// YerVar — görevli paneli (staff.html)
import { api as apiKimlikli, toast, hataGoster, h, saatAyarla, simdi, yoklama, goreliZaman, saatYaz, skorRozeti } from './api.js';
import {
  krokiCiz, lejantCiz, klasikSatiri, segmentBagla, gorunumAl, gorunumYaz, masaEtiketi, masaSinifi, ozellikMetni,
} from './kroki.js';

// Görevli paneli öğrenci kimliği göndermez
const api = (m, p, b) => apiKimlikli(m, p, b, { kimliksiz: true });
const $ = (s) => document.querySelector(s);
const yaz = (el, html) => { if (el._sonHtml !== html) { el.innerHTML = html; el._sonHtml = html; } };

const D = {
  tables: [], doluluk: null, bildirimler: [], users: [], stats: null,
  gorunum: gorunumAl(), kat: 1, secili: null, filtre: 'tumu', sonHata: '',
};

// ---------- Simülasyon saati (sunucu saatinden, saniyelik ilerler) ----------
const saatCiz = () => {
  $('#sim-saat').textContent = new Date(simdi()).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};
setInterval(saatCiz, 1000);

// ---------- Sayma animasyonu ----------
const azHareket = matchMedia('(prefers-reduced-motion: reduce)');
const fmt1 = (n) => n.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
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
// kırmızı = görevli gitmeli, turuncu = uyarı, gri = bilgi
const KIRMIZI = new Set(['kontrol', 'supheli']);
const TURUNCU = new Set(['masa_bosaldi', 'mola_asim', 'gurultu_uyari', 'yandi', 'otomatik_cikis']);
const ONCELIK = { kirmizi: 'Görevli gitmeli', turuncu: 'Uyarı', gri: 'Bilgi' };
const oncelik = (b) => (KIRMIZI.has(b.tur) ? 'kirmizi' : TURUNCU.has(b.tur) ? 'turuncu' : 'gri');
const aksiyonGerekli = (b) => !b.cozuldu && oncelik(b) !== 'gri';
const zamanMs = (b) => Date.parse(b.zaman) || 0;
// Çözülmemişler en yeni üstte; çözülenler soluk ve en altta
const sirala = (liste) => [...liste].sort((a, b) => (a.cozuldu - b.cozuldu) || (zamanMs(b) - zamanMs(a)));

// ---------- Yoklama ----------
async function yenile() {
  const sonuclar = await Promise.allSettled([
    api('GET', '/api/health'),
    api('GET', '/api/stats'),
    api('GET', '/api/tables'),
    api('GET', '/api/notifications?rol=gorevli'),
    api('GET', '/api/users'),
  ]);
  const [saglik, stats, tablolar, bildirim, kullanicilar] = sonuclar;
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
  hepsiniCiz();
}

function hepsiniCiz() {
  ozetCiz();
  haritaCiz();
  detayCiz();
  akisCiz();
}

// ---------- Değer kartı + özet satırı ----------
function ozetCiz() {
  const s = D.stats || {};
  say($('#kurtarilan'), Number(s.kurtarilanMasaSaat) || 0, fmt1);
  say($('#o-yanan'), Number(s.yananRezervasyon) || 0, fmt0);
  say($('#o-otomatik'), Number(s.otomatikBosaltma) || 0, fmt0);

  // Sayımlar haritadaki YerVar renkleriyle aynı mantık (eşyalı boş masalar "şüpheli" sayılır)
  const say_ = (sinif) => D.tables.filter((t) => masaSinifi(t, { mod: 'gorevli', gorunum: 'yervar' }) === sinif).length;
  const d = D.doluluk;
  const toplam = d?.toplam || D.tables.length;
  const bos = d?.bos ?? D.tables.filter((t) => t.durum === 'bos').length;
  $('#o-dolu').textContent = toplam ? `%${Math.round(((toplam - bos) / toplam) * 100)}` : '%–';
  $('#o-bos').textContent = bos;
  $('#o-molada').textContent = say_('molada');
  $('#o-supheli').textContent = say_('supheli');
}

// ---------- Harita ----------
const katGuncelle = segmentBagla($('#kat-secici'), D.kat, (v) => { D.kat = Number(v); haritaCiz(); });
segmentBagla($('#gorunum-secici'), D.gorunum, (v) => { D.gorunum = v; gorunumYaz(v); haritaCiz(); });

function haritaCiz() {
  $('#klasik-satir').innerHTML = klasikSatiri(D.tables);
  lejantCiz($('#lejant'), { mod: 'gorevli', gorunum: D.gorunum });
  krokiCiz($('#kroki'), {
    tables: D.tables, kat: D.kat, mod: 'gorevli', gorunum: D.gorunum,
    seciliIds: D.secili ? [D.secili] : [],
    tiklanabilir: () => true,
    onMasa: (t) => masaSec(t.id),
  });
}

function masaSec(id) {
  const t = D.tables.find((x) => x.id === id);
  if (!t) return;
  D.secili = id;
  if (t.kat !== D.kat) { D.kat = t.kat; katGuncelle(t.kat); }
  haritaCiz();
  detayCiz();
}

// ---------- Masa detay paneli ----------
const OTURUM_DURUM = {
  rezerve: 'Rezervasyon yapıldı, kapı QR\'ı bekleniyor',
  iceride: 'İçeride, masa QR\'ı bekleniyor',
  oturuyor: 'Masada oturuyor',
  molada: 'Molada',
  cikti: 'Molasız çıktı, dönüşü bekleniyor',
};
const MOLA_AD = { yemek: 'yemek molası', ihtiyac: 'ihtiyaç molası' };

const masaKullanicisi = (id) => D.users.find((u) => u.aktifOturum
  && (u.aktifOturum.tableId === id || (u.aktifOturum.grupMasalari || []).includes(id)));
const masaBildirimleri = (id) => sirala(D.bildirimler.filter((b) => b.tableId === id));
// Bu masanın çözülmemiş en yeni bildirimi (aksiyonlar bunun id'siyle çalışır)
const acikBildirim = (id) => D.bildirimler.filter((b) => b.tableId === id && !b.cozuldu)
  .sort((a, b) => zamanMs(b) - zamanMs(a))[0] || null;

function detayCiz() {
  const kutu = $('#detay');
  const t = D.tables.find((x) => x.id === D.secili);
  if (!t) {
    yaz(kutu, `<h2 class="kart-baslik" id="detay-baslik">Masa detayı</h2>
      <p class="soluk">Ayrıntı görmek için haritada ya da bildirim kartında bir masaya tıkla.</p>`);
    return;
  }
  const yervarSinif = masaSinifi(t, { mod: 'gorevli', gorunum: 'yervar' });
  const durum = masaEtiketi(t, { mod: 'gorevli', gorunum: 'yervar' });
  const ust = `<h2 class="gizli-etiket" id="detay-baslik">Masa detayı: ${h(t.id)}</h2>
    <div class="detay-ust">
      <span class="detay-kod">${h(t.id)}</span>
      <span class="detay-kat">${h(t.kat)}. kat</span>
      <button type="button" class="detay-kapat" data-kapat>Kapat</button>
    </div>
    <p class="detay-ozellik">${h(ozellikMetni(t))}</p>`;

  const olaylar = masaBildirimleri(t.id).slice(0, 5);
  const olayHtml = `<div>
      <p class="alt-baslik">Son olaylar</p>
      ${olaylar.length ? `<ul class="olaylar">${olaylar.map((b) => `
        <li class="${b.cozuldu ? 'cozuldu' : ''}"><time datetime="${h(b.zaman)}">${h(saatYaz(b.zaman))}</time>
          <span class="metin">${h(b.mesaj)}${b.cozuldu ? ' (çözüldü)' : ''}</span></li>`).join('')}</ul>`
        : '<p class="detay-not">Bu masa için kayıtlı olay yok.</p>'}
    </div>`;

  if (t.durum === 'bos' && !t.esyaliBos) {
    yaz(kutu, `${ust}
      <dl class="bilgi-tablo"><dt>Durum</dt><dd><i class="durum-nokta bos" aria-hidden="true"></i>Masa boş</dd></dl>
      ${olayHtml}`);
    return;
  }

  const u = masaKullanicisi(t.id);
  const s = u?.aktifOturum;
  let kisi;
  let neZaman = '—';
  let oturum = '';
  if (u) {
    kisi = `${h(u.id)} ${skorRozeti(u.guvenSkoru)}`;
    if (s.rezervasyonZamani) neZaman = `${h(goreliZaman(s.rezervasyonZamani))} rezerve (${h(saatYaz(s.rezervasyonZamani))})`;
    const molaEk = s.durum === 'molada' && MOLA_AD[s.molaTuru] ? ` (${MOLA_AD[s.molaTuru]}, bitiş ${h(saatYaz(s.molaBitis))})` : '';
    oturum = `<dt>Oturum</dt><dd>${h(OTURUM_DURUM[s.durum] || s.durum)}${molaEk}</dd>`;
    if (s.oturumBitis) oturum += `<dt>Oturum bitişi</dt><dd>${h(saatYaz(s.oturumBitis))}</dd>`;
  } else {
    kisi = '<span class="soluk">kayıtlı demo kullanıcısı değil</span>';
  }

  const acik = acikBildirim(t.id);
  const bosaltBirincil = acik && acik.tur === 'supheli';
  const eylem = acik
    ? `<div class="detay-eylem">
        <button type="button" class="btn ${bosaltBirincil ? 'ikincil' : ''}" data-id="${h(acik.id)}" data-aksiyon="kontrol_edildi">Kontrol edildi</button>
        <button type="button" class="btn ${bosaltBirincil ? 'tehlike' : 'ikincil'}" data-id="${h(acik.id)}" data-aksiyon="masa_bosalt">Masayı boşalt</button>
      </div>
      <p class="detay-not">Açık bildirim: ${h(ONCELIK[oncelik(acik)])} · ${h(saatYaz(acik.zaman))}</p>`
    : `<div class="detay-eylem">
        <button type="button" class="btn ikincil" disabled>Kontrol edildi</button>
        <button type="button" class="btn ikincil" disabled>Masayı boşalt</button>
      </div>
      <p class="detay-not">Bu masa için açık bildirim yok.</p>`;

  yaz(kutu, `${ust}
    <dl class="bilgi-tablo">
      <dt>Durum</dt><dd><i class="durum-nokta ${h(yervarSinif)}" aria-hidden="true"></i>${h(durum)}</dd>
      <dt>Ne zamandan beri</dt><dd>${neZaman}</dd>
      <dt>Kullanıcı</dt><dd>${kisi}</dd>
      ${oturum}
    </dl>
    ${olayHtml}
    ${eylem}`);
}

$('#detay').addEventListener('click', (e) => {
  if (e.target.closest('[data-kapat]')) { D.secili = null; haritaCiz(); detayCiz(); return; }
  const b = e.target.closest('[data-aksiyon]');
  if (b) aksiyonCalistir(b);
});

// ---------- Bildirim akışı ----------
segmentBagla($('#akis-filtre'), D.filtre, (v) => { D.filtre = v; akisCiz(); });

function kartEylemleri(b) {
  const btn = (aksiyon, ad, sinif) => `<button type="button" class="btn ${sinif}" data-id="${h(b.id)}" data-aksiyon="${aksiyon}">${ad}</button>`;
  if (b.tur === 'kontrol') {
    return btn('kontrol_edildi', 'Kontrol edildi', '') + btn('masa_bosalt', 'Masayı boşalt', 'ikincil') + btn('asilsiz', 'Asılsız', 'ikincil');
  }
  if (b.tur === 'supheli') {
    return btn('masa_bosalt', 'Masayı boşalt', 'tehlike') + btn('kontrol_edildi', 'Kontrol edildi', 'ikincil');
  }
  return btn('kontrol_edildi', 'Tamam', 'ikincil');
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
    return `<li class="bildirim p-${p}${b.cozuldu ? ' cozuldu' : ''}">
      <div class="bildirim-ust">
        <span class="oncelik">${b.cozuldu ? 'Çözüldü' : ONCELIK[p]}</span>
        ${masa}
        <span class="bildirim-zaman"><time datetime="${h(b.zaman)}">${h(saatYaz(b.zaman))}</time> · ${h(goreliZaman(b.zaman))}</span>
      </div>
      <p class="bildirim-mesaj">${h(b.mesaj)}</p>
      ${b.cozuldu ? '' : `<div class="bildirim-eylem">${kartEylemleri(b)}</div>`}
    </li>`;
  }).join(''));
}

$('#bildirimler').addEventListener('click', (e) => {
  const m = e.target.closest('[data-masa]');
  if (m) { masaSec(m.dataset.masa); return; }
  const b = e.target.closest('[data-aksiyon]');
  if (b) aksiyonCalistir(b);
});

// ---------- Bildirim çözme (kart ve detay paneli ortak) ----------
const AKSIYON_MESAJ = {
  kontrol_edildi: 'Kontrol edildi olarak işaretlendi.',
  masa_bosalt: 'Masa boşaltıldı.',
  asilsiz: 'Şikâyet asılsız olarak işaretlendi.',
};
async function aksiyonCalistir(b) {
  const grup = b.parentElement.querySelectorAll('button');
  for (const x of grup) x.disabled = true;
  try {
    await api('POST', `/api/staff/notifications/${encodeURIComponent(b.dataset.id)}/resolve`, { aksiyon: b.dataset.aksiyon });
    toast(b.textContent.trim() === 'Tamam' ? 'Bildirim kapatıldı.' : AKSIYON_MESAJ[b.dataset.aksiyon], 'basari');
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
  if (!acik) sifirlaNormal();
});
const menuKapat = () => { try { menu.hidePopover(); } catch { /* zaten kapalı */ } };

menu.querySelector('.zaman-grup').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-dakika]');
  if (!b) return;
  const dakika = Number(b.dataset.dakika);
  b.disabled = true;
  try {
    await api('POST', '/api/admin/time-skip', { dakika });
    toast(`Zaman ${dakika} dk ileri alındı.`, 'basari');
    menuKapat();
    await yenile();
  } catch (err) { hataGoster(err); } finally { b.disabled = false; }
});

// Sıfırla: iki aşamalı (ilk tık onay ister, 3 sn içinde ikinci tık sıfırlar)
const sifirla = $('#sifirla');
let onayZamani = null;
function sifirlaNormal() {
  clearTimeout(onayZamani); onayZamani = null;
  sifirla.textContent = 'Sıfırla';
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
    menuKapat();
    await yenile();
  } catch (err) { hataGoster(err); } finally { sifirla.disabled = false; }
});

const yoklayici = yoklama(yenile, 3000);
