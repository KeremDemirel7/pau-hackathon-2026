// YerVar — ortak yardımcılar: API çağrısı, sunucu saati, toast, biçimlendirme, yoklama.

// ---------- Güvenli localStorage ----------
export const depo = {
  al(k, varsayilan = null) { try { const v = localStorage.getItem(k); return v ?? varsayilan; } catch { return varsayilan; } },
  yaz(k, v) { try { localStorage.setItem(k, v); } catch { /* yoksay */ } },
  sil(k) { try { localStorage.removeItem(k); } catch { /* yoksay */ } },
};

// Oturum: öğrenci uygulaması "PAÜ hesabıyla" girişli açılır (varsayılan u1); arayüzde kullanıcı değiştirme YOK.
// Demo: görevli panelindeki Demo menüsü localStorage['yervar.userId']'yi yazar; ikinci telefon/sekme için
// ?demoKullanici=u2 → yalnızca o sekmeye (sessionStorage) uygulanır ve adres çubuğundan hemen silinir.
const KULLANICI = 'yervar.userId';
const DEMO_SEKME = 'yervar.demoKullanici';
const VARSAYILAN_KULLANICI = 'u1';
const gecerliId = (v) => (typeof v === 'string' && /^u\d{1,2}$/.test(v) ? v : null);
try {
  const p = new URLSearchParams(location.search);
  if (p.has('demoKullanici')) {
    const id = gecerliId(p.get('demoKullanici'));
    if (id) sessionStorage.setItem(DEMO_SEKME, id);
    p.delete('demoKullanici');
    const q = p.toString();
    history.replaceState(history.state, '', location.pathname + (q ? `?${q}` : '') + location.hash);
  }
} catch { /* yoksay */ }
export const kullaniciId = () => {
  let sekme = null;
  try { sekme = gecerliId(sessionStorage.getItem(DEMO_SEKME)); } catch { /* yoksay */ }
  return sekme || gecerliId(depo.al(KULLANICI)) || VARSAYILAN_KULLANICI;
};
/** Sadece görevli panelinin Demo menüsü kullanır */
export const kullaniciSec = (id) => depo.yaz(KULLANICI, id);
export const kullaniciCikis = () => depo.sil(KULLANICI);

// ---------- Sunucu (simülasyon) saati ----------
let fark = 0;
export function saatAyarla(iso) {
  const t = Date.parse(iso);
  if (!Number.isNaN(t)) fark = t - Date.now();
}
export const simdi = () => Date.now() + fark;

// ---------- API ----------
export class ApiHata extends Error {
  constructor(mesaj, durum) { super(mesaj); this.durum = durum; }
}

export async function api(method, path, body, { kimliksiz = false } = {}) {
  const headers = {};
  const uid = kimliksiz ? null : kullaniciId();
  if (uid) headers['x-user-id'] = uid;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiHata('Sunucuya ulaşılamadı. Bağlantını kontrol et.', 0);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiHata(data?.error?.message || `İstek başarısız (${res.status})`, res.status);
  if (data && typeof data.simdi === 'string') saatAyarla(data.simdi);
  return data;
}

// ---------- Toast ----------
let toastKutu;
export function toast(mesaj, tur = 'bilgi') {
  if (!toastKutu) {
    toastKutu = document.createElement('div');
    toastKutu.className = 'toastlar';
    toastKutu.setAttribute('role', 'status');
    toastKutu.setAttribute('aria-live', 'polite');
    document.body.append(toastKutu);
  }
  const el = document.createElement('div');
  el.className = `toast ${tur}`;
  el.textContent = mesaj;
  toastKutu.append(el);
  setTimeout(() => {
    el.classList.add('cikiyor');
    setTimeout(() => el.remove(), 260);
  }, 3000);
}
export const hataGoster = (e) => toast(e?.message || 'Beklenmeyen hata', 'hata');

// ---------- Biçimlendirme ----------
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function saatYaz(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

const iki = (n) => String(n).padStart(2, '0');
export function sureYaz(ms) {
  const negatif = ms < 0;
  let s = Math.floor(Math.abs(ms) / 1000);
  const sa = Math.floor(s / 3600); s -= sa * 3600;
  const dk = Math.floor(s / 60); s -= dk * 60;
  const metin = sa > 0 ? `${sa}:${iki(dk)}:${iki(s)}` : `${iki(dk)}:${iki(s)}`;
  return negatif ? `−${metin}` : metin;
}

export function goreliZaman(iso) {
  const fark = Math.round((simdi() - Date.parse(iso)) / 60000);
  if (Number.isNaN(fark)) return '';
  if (fark < 1) return 'az önce';
  if (fark < 60) return `${fark} dk önce`;
  const sa = Math.floor(fark / 60);
  if (sa < 24) return `${sa} sa önce`;
  return `${Math.floor(sa / 24)} gün önce`;
}

export function skorBandi(skor) {
  if (skor >= 80) return 'iyi';
  if (skor >= 50) return 'orta';
  if (skor >= 20) return 'dusuk';
  return 'yasak';
}
export const skorRozeti = (skor) => `<span class="rozet-skor ${skorBandi(skor)}">Güven ${h(skor)}</span>`;

export const SEVIYE = {
  normal: { ad: 'Normal', etki: '20 dk önceden rezervasyon, en fazla 3 saat oturum. Gelmezsen 30 dk ceza.' },
  kisitli: { ad: 'Kısıtlı', etki: '10 dk önceden rezervasyon, en fazla 2 saat oturum. Gelmezsen 60 dk ceza.' },
  rezervasyonsuz: { ad: 'Rezervasyon yok', etki: 'Rezervasyon yapamazsın; kapıdan girip boş bir masaya doğrudan oturabilirsin.' },
  yasakli: { ad: 'Yasaklı', etki: '24 saat boyunca kütüphane sistemini kullanamazsın.' },
};

export const MASA_DURUM = { bos: 'Boş', rezerve: 'Rezerve', dolu: 'Dolu', molada: 'Molada', supheli: 'Şüpheli' };

// ---------- Geri sayım (her saniye [data-hedef] öğelerini günceller) ----------
let sayacAktif = false;
export function sayacBaslat() {
  if (sayacAktif) return;
  sayacAktif = true;
  const tik = () => {
    for (const el of document.querySelectorAll('[data-hedef]')) {
      const kalan = Date.parse(el.dataset.hedef) - simdi();
      if (Number.isNaN(kalan)) continue;
      el.textContent = sureYaz(kalan);
      el.classList.toggle('asim', kalan <= 0);
      el.classList.toggle('uyari', kalan > 0 && kalan <= 5 * 60000);
    }
  };
  tik();
  setInterval(tik, 1000);
}

// ---------- Yoklama (sekme görünürken) ----------
export function yoklama(fn, ms = 3000) {
  let calisiyor = false;
  const calistir = async () => {
    if (calisiyor || document.visibilityState !== 'visible') return;
    calisiyor = true;
    try { await fn(); } finally { calisiyor = false; }
  };
  calistir();
  const zamanlayici = setInterval(calistir, ms);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') calistir(); });
  return { simdiCalistir: calistir, durdur: () => clearInterval(zamanlayici) };
}

// ---------- Kullanıcı seçim listesi (giriş + scan.html) ----------
export async function kullaniciListesiCiz(ul, onSec) {
  ul.innerHTML = '<li class="soluk">Kullanıcılar yükleniyor…</li>';
  try {
    const users = await api('GET', '/api/users');
    ul.innerHTML = users.map((u) => `
      <li><button type="button" class="kullanici-btn" data-id="${h(u.id)}">
        <span class="kullanici-avatar" aria-hidden="true">${h(String(u.ad || '?').trim().charAt(0).toLocaleUpperCase('tr-TR'))}</span>
        <span class="kullanici-ad">${h(u.ad)}</span>
        ${skorRozeti(u.guvenSkoru)}
      </button></li>`).join('');
    ul.onclick = (e) => {
      const b = e.target.closest('.kullanici-btn');
      if (!b) return;
      kullaniciSec(b.dataset.id);
      onSec(b.dataset.id);
    };
  } catch (e) {
    ul.innerHTML = `<li class="uyari-kutu">${h(e.message)}</li>`;
  }
}
