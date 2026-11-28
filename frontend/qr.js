// YerVar — yazdırılabilir QR ızgarası
import { api, depo, h } from './api.js';

const TABAN = 'yervar.qrTaban';
const giris = document.getElementById('taban');
const izgara = document.getElementById('izgara');
const durum = document.getElementById('durum');
let masalar = [];

giris.value = depo.al(TABAN) || location.origin;

const temizTaban = () => giris.value.trim().replace(/\/+$/, '') || location.origin;

function qrResmi(metin) {
  const qr = window.qrcode(0, 'M');
  qr.addData(metin);
  qr.make();
  return qr.createDataURL(6, 2);
}

function kart(baslik, aciklama, yol, ozel = false) {
  const url = `${temizTaban()}/${yol}`;
  return `<article class="qr-kart${ozel ? ' ozel' : ''}">
    <img src="${qrResmi(url)}" alt="${h(baslik)} QR kodu">
    <h2>${h(baslik)}</h2>
    <p>${h(aciklama)}</p>
    <p class="qr-url">${h(url)}</p>
  </article>`;
}

function ciz() {
  if (!window.qrcode) { durum.textContent = 'QR kütüphanesi yüklenemedi. İnternet bağlantısını kontrol et.'; return; }
  izgara.innerHTML = [
    kart('Uygulamayı aç', 'Telefonunla okut, kullanıcını seç', '', true),
    kart('Kapı', 'Girişte okut (konum doğrulanır)', 'scan.html?type=entrance', true),
    kart('Çıkış', 'Mola veya çıkış için okut', 'scan.html?type=exit', true),
    ...masalar.map((t) => kart(`Masa ${t.id}`, `${t.kat}. kat · oturunca ve dönünce okut`, `scan.html?type=table&id=${encodeURIComponent(t.id)}`)),
  ].join('');
}

giris.addEventListener('input', () => { depo.yaz(TABAN, giris.value.trim()); ciz(); });
document.getElementById('varsayilan').addEventListener('click', () => {
  giris.value = location.origin; depo.yaz(TABAN, giris.value); ciz();
});
document.getElementById('yazdir').addEventListener('click', () => window.print());

try {
  const c = await api('GET', '/api/tables');
  masalar = [...(c.tables || [])].sort((a, b) => a.kat - b.kat || a.id.localeCompare(b.id, 'tr', { numeric: true }));
  durum.textContent = `${masalar.length} masa + uygulama, kapı ve çıkış QR'ı. Yazdırmadan önce sunucu adresinin telefonlardan erişilebilir olduğundan emin ol.`;
} catch (e) {
  durum.textContent = `Masa listesi alınamadı: ${e.message}. Sadece uygulama, kapı ve çıkış QR'ları gösteriliyor.`;
}
ciz();
