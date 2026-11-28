// YerVar — görevli paneli (staff.html)
import { api as apiKimlikli, toast, hataGoster, h, saatAyarla, simdi, yoklama, goreliZaman, saatYaz } from './api.js';
import { krokiCiz, lejantCiz, klasikSatiri, segmentBagla, gorunumAl, gorunumYaz, masaEtiketi } from './kroki.js';

// Görevli paneli öğrenci kimliği göndermez
const api = (m, p, b) => apiKimlikli(m, p, b, { kimliksiz: true });
const $ = (s) => document.querySelector(s);

const D = { tables: [], doluluk: null, bildirimler: [], gorunum: gorunumAl(), secili: null, stats: null, sonHata: '' };

// ---------- Simülasyon saati ----------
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

// ---------- Yoklama ----------
async function yenile() {
  const sonuclar = await Promise.allSettled([
    api('GET', '/api/health'),
    api('GET', '/api/stats'),
    api('GET', '/api/tables'),
    api('GET', '/api/notifications?rol=gorevli'),
  ]);
  const [saglik, stats, tablolar, bildirim] = sonuclar;
  const hata = sonuclar.find((r) => r.status === 'rejected');
  if (hata && hata.reason?.message !== D.sonHata) hataGoster(hata.reason);
  D.sonHata = hata ? hata.reason?.message : '';

  if (saglik.status === 'fulfilled' && saglik.value?.time) { saatAyarla(saglik.value.time); saatCiz(); }
  if (stats.status === 'fulfilled') { D.stats = stats.value; statsCiz(); }
  if (tablolar.status === 'fulfilled') {
    D.tables = tablolar.value.tables || [];
    D.doluluk = tablolar.value.doluluk || null;
    seritCiz();
    krokiler();
  }
  if (bildirim.status === 'fulfilled') { D.bildirimler = bildirim.value || []; akisCiz(); }
}

function statsCiz() {
  const s = D.stats || {};
  say($('#kurtarilan'), Number(s.kurtarilanMasaSaat) || 0, fmt1);
  say($('#yanan'), Number(s.yananRezervasyon) || 0, fmt0);
  say($('#otomatik'), Number(s.otomatikBosaltma) || 0, fmt0);
  say($('#uyari'), Number(s.aktifUyari) || 0, fmt0);
}

function seritCiz() {
  const d = D.doluluk;
  if (d?.toplam) $('#s-doluluk').textContent = `%${Math.round(((d.toplam - d.bos) / d.toplam) * 100)}`;
  $('#s-bos').textContent = d?.bos ?? D.tables.filter((t) => t.durum === 'bos').length;
  $('#s-molada').textContent = D.tables.filter((t) => t.durum === 'molada').length;
  const sup = D.tables.filter((t) => t.durum === 'supheli').length;
  $('#s-supheli').textContent = sup;
  $('#s-supheli-kart').classList.toggle('aktif', sup > 0);
}

// ---------- Kroki ----------
segmentBagla($('#gorunum-secici'), D.gorunum, (v) => { D.gorunum = v; gorunumYaz(v); krokiler(); });

function krokiler() {
  $('#klasik-satir').innerHTML = klasikSatiri(D.tables);
  for (const kat of [1, 2]) {
    krokiCiz($(`#kroki-${kat}`), {
      tables: D.tables, kat, gorunum: D.gorunum,
      seciliIds: D.secili ? [D.secili] : [],
      onMasa: (t) => { D.secili = t.id; krokiler(); },
    });
  }
  lejantCiz($('#lejant'), D.gorunum);
  masaBilgi();
}

function masaBilgi() {
  const t = D.tables.find((x) => x.id === D.secili);
  const kutu = $('#masa-bilgi');
  if (!t) { kutu.textContent = 'Ayrıntı için bir masaya tıkla.'; return; }
  const kisi = t.kullaniciAd ? `Kullanan: <b>${h(t.kullaniciAd)}</b>` : 'Masada kayıtlı kimse yok';
  kutu.innerHTML = `<span class="masa-cip">${h(t.id)}</span><b>${h(masaEtiketi(t, 'yervar'))}</b><span>${kisi}</span>`
    + `<span class="soluk kucuk">${t.kat}. kat${t.priz ? ' · ⚡ priz' : ''}${t.camKenari ? ' · 🪟 cam kenarı' : ''}${t.sessizBolge ? ' · 🤫 sessiz bölge' : ''}</span>`;
}

// ---------- Bildirim akışı ----------
function akisCiz() {
  const liste = D.bildirimler;
  $('#bildirimler').innerHTML = liste.length ? liste.map((b) => `
    <li class="bildirim t-${h(b.tur)} ${b.cozuldu ? 'cozuldu' : 'okunmamis'}">
      <div class="bildirim-ust">
        <span class="bildirim-mesaj">${h(b.mesaj)}</span>
        ${b.tableId ? `<button type="button" class="masa-cip" data-masa="${h(b.tableId)}" aria-label="${h(b.tableId)} haritada göster">${h(b.tableId)}</button>` : ''}
      </div>
      <span class="bildirim-zaman">${h(saatYaz(b.zaman))} · ${h(goreliZaman(b.zaman))}${b.cozuldu ? ' · çözüldü' : ''}</span>
      ${b.cozuldu ? '' : `<div class="bildirim-eylem">
        <button type="button" class="btn ikincil" data-id="${h(b.id)}" data-aksiyon="kontrol_edildi">Kontrol edildi</button>
        ${b.tur === 'masa_bosaldi' || b.tur === 'otomatik_cikis' ? '' : `<button type="button" class="btn tehlike" data-id="${h(b.id)}" data-aksiyon="masa_bosalt">Masayı boşalt</button>`}
        ${b.tur === 'kontrol' ? `<button type="button" class="btn ikincil" data-id="${h(b.id)}" data-aksiyon="asilsiz">Asılsız</button>` : ''}
      </div>`}
    </li>`).join('')
    : '<li class="bos-durum soluk">Şu an bildirim yok. Her şey yolunda.</li>';
}

const AKSIYON_MESAJ = { kontrol_edildi: 'Kontrol edildi olarak işaretlendi.', masa_bosalt: 'Masa boşaltıldı.', asilsiz: 'Asılsız olarak işaretlendi.' };
$('#bildirimler').addEventListener('click', async (e) => {
  const m = e.target.closest('[data-masa]');
  if (m) { D.secili = m.dataset.masa; krokiler(); return; }
  const b = e.target.closest('[data-aksiyon]');
  if (!b) return;
  for (const x of b.parentElement.querySelectorAll('button')) x.disabled = true;
  try {
    await api('POST', `/api/staff/notifications/${encodeURIComponent(b.dataset.id)}/resolve`, { aksiyon: b.dataset.aksiyon });
    toast(AKSIYON_MESAJ[b.dataset.aksiyon], 'basari');
    await yoklayici.simdiCalistir();
  } catch (err) {
    hataGoster(err);
    for (const x of b.parentElement.querySelectorAll('button')) x.disabled = false;
  }
});

// ---------- Zaman hızlandırma ----------
document.querySelector('.zaman-grup').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-dakika]');
  if (!b) return;
  const dakika = Number(b.dataset.dakika);
  b.disabled = true;
  try {
    await api('POST', '/api/admin/time-skip', { dakika });
    toast(`Zaman ${dakika} dk ileri alındı.`, 'basari');
    await yoklayici.simdiCalistir();
  } catch (err) { hataGoster(err); } finally { b.disabled = false; }
});

// ---------- Sıfırla (iki aşamalı) ----------
const sifirla = $('#sifirla');
let onayZamani = null;
function sifirlaNormal() {
  clearTimeout(onayZamani); onayZamani = null;
  sifirla.textContent = 'Sıfırla';
  sifirla.classList.remove('onay');
}
sifirla.addEventListener('click', async () => {
  if (!onayZamani) {
    sifirla.textContent = 'Emin misin?';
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
    await yoklayici.simdiCalistir();
  } catch (err) { hataGoster(err); } finally { sifirla.disabled = false; }
});

const yoklayici = yoklama(yenile, 3000);
