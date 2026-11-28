// YerVar — QR hedef sayfası: scan.html?type=entrance|table|exit&id=...
import { api, h, saatYaz, skorRozeti, kullaniciId, kullaniciCikis, kullaniciListesiCiz } from './api.js';
import { ozellikMetni } from './kroki.js';

const ekran = document.getElementById('ekran');
const p = new URLSearchParams(location.search);
const tur = p.get('type');
const masaId = p.get('id');

const BASLIK = { entrance: 'Kapı girişi', exit: 'Çıkış', table: masaId ? `Masa ${masaId}` : 'Masa' };
const IKON = { entrance: '🚪', exit: '👋', table: '🪑' };
const geriDon = '<a class="btn tam buyuk-btn" href="./#oturum">Uygulamaya dön</a>';

function sonuc(basarili, baslik, aciklama, ek = '') {
  ekran.innerHTML = `
    <div class="tarama-ikon ${basarili ? 'basari' : 'hata'}" aria-hidden="true">${basarili ? '✓' : '✕'}</div>
    <h1>${h(baslik)}</h1>
    <p class="soluk">${aciklama}</p>
    ${ek}
    ${geriDon}`;
}
const hata = (e) => sonuc(false, 'İşlem yapılamadı', h(e.message));

function bekle(mesaj) {
  ekran.innerHTML = `
    <div class="tarama-ikon bekle" aria-hidden="true">${IKON[tur] || '⏳'}</div>
    <h1>${h(BASLIK[tur] || 'YerVar')}</h1>
    <p class="soluk">${h(mesaj)}</p>`;
}

function ustGuncelle(u) {
  const sag = document.getElementById('ust-sag');
  if (!u) { sag.hidden = true; return; }
  sag.hidden = false;
  document.getElementById('ust-skor').innerHTML = skorRozeti(u.guvenSkoru);
  document.getElementById('ust-ad').textContent = `${String(u.ad).split(" ")[0]} · Değiştir`;
}
document.getElementById('ust-ad').addEventListener('click', () => { kullaniciCikis(); ustGuncelle(null); kullaniciSor(); });

function kullaniciSor() {
  ekran.innerHTML = `
    <div class="tarama-ikon" aria-hidden="true">${IKON[tur] || '👤'}</div>
    <h1>${h(BASLIK[tur] || 'YerVar')}</h1>
    <p class="soluk">Devam etmek için kim olduğunu seç.</p>
    <ul class="kullanici-liste" id="kullanici-liste" style="text-align:left"></ul>`;
  kullaniciListesiCiz(document.getElementById('kullanici-liste'), () => baslat());
}

async function baslat() {
  if (!BASLIK[tur]) { sonuc(false, 'Geçersiz QR kodu', 'Bu QR kodu YerVar\'a ait değil.'); return; }
  if (!kullaniciId()) { kullaniciSor(); return; }
  bekle('Yükleniyor…');
  let me;
  try {
    me = await api('GET', '/api/me');
  } catch (e) {
    if (e.durum === 401) { kullaniciCikis(); kullaniciSor(); return; }
    hata(e); return;
  }
  ustGuncelle(me);
  if (tur === 'entrance') return kapi();
  if (tur === 'table') return masa(me);
  if (tur === 'exit') return cikis();
}

// ---------- Kapı ----------
function konumAl() {
  return new Promise((coz) => {
    if (!navigator.geolocation) { coz({ lat: null, lng: null }); return; }
    navigator.geolocation.getCurrentPosition(
      (k) => coz({ lat: k.coords.latitude, lng: k.coords.longitude }),
      () => coz({ lat: null, lng: null }),
      { timeout: 5000, maximumAge: 60000, enableHighAccuracy: true },
    );
    setTimeout(() => coz({ lat: null, lng: null }), 6000); // bazı tarayıcılar timeout'u yok sayar
  });
}

async function kapi() {
  bekle('Konumun doğrulanıyor…');
  const konum = await konumAl();
  try {
    const c = await api('POST', '/api/scan/entrance', konum);
    const s = c.session;
    if (s?.tableId) {
      sonuc(true, 'Kapı girişi onaylandı', `Masan <b>${h(s.tableId)}</b>. ${saatYaz(s.sonGecerlilik) ? `${h(saatYaz(s.sonGecerlilik))}'e kadar` : '10 dk içinde'} masa QR'ını okut.`);
    } else {
      const o = c.oneriler || [];
      // Öneriler artık "neden" taşımaz: masa özelliklerini GET /api/tables'tan yazıyla göster
      let masalar = [];
      if (o.length) { try { masalar = (await api('GET', '/api/tables')).tables || []; } catch { /* özelliksiz göster */ } }
      const ozellik = (x) => x.tableIds.map((id) => masalar.find((t) => t.id === id)).filter(Boolean).map(ozellikMetni).join(' / ');
      const liste = o.length ? `<div class="ai-sonuc" style="text-align:left"><p class="kart-baslik">Senin için boş masalar</p>${o.map((x) => `
        <div class="oneri-kart"><div class="oneri-ust">${x.tableIds.map((id) => `<span class="masa-cip">${h(id)}</span>`).join('')}<span class="puan">Uygunluk %${h(x.puan)}</span></div>
        ${ozellik(x) ? `<p class="oneri-neden">${h(ozellik(x))}</p>` : ''}</div>`).join('')}</div>` : '';
      sonuc(true, 'Hoş geldin!', 'Rezervasyonun yok; boş bir masaya otur ve masadaki QR\'ı okut.', liste);
    }
  } catch (e) { hata(e); }
}

// ---------- Masa ----------
async function masa(me) {
  if (!masaId) { sonuc(false, 'Geçersiz QR kodu', 'Masa kodu bulunamadı.'); return; }
  const durum = me.aktifOturum?.durum;
  const donus = durum === 'molada' || durum === 'cikti';
  bekle(donus ? 'Masana dönüşün kaydediliyor…' : 'Masaya oturuşun kaydediliyor…');
  try {
    const s = await api('POST', donus ? '/api/scan/return' : '/api/scan/table', { tableId: masaId });
    sonuc(true, donus ? 'Tekrar hoş geldin' : `${masaId} masasındasın`,
      `İyi çalışmalar!${s?.oturumBitis ? ` Oturumun ${h(saatYaz(s.oturumBitis))}'e kadar.` : ''}`);
  } catch (e) { hata(e); }
}

// ---------- Çıkış ----------
function cikis() {
  ekran.innerHTML = `
    <div class="tarama-ikon" aria-hidden="true">👋</div>
    <h1>Çıkış</h1>
    <p class="soluk">Ne yapmak istiyorsun?</p>
    <div class="btn-grup">
      <button type="button" class="btn buyuk-btn" data-tur="yemek">🍽 Yemek molası (60 dk)</button>
      <button type="button" class="btn buyuk-btn ikincil" data-tur="ihtiyac">🚻 İhtiyaç molası (15 dk)</button>
      <button type="button" class="btn buyuk-btn tehlike-ince" data-tur="cikis">Çıkış yap</button>
    </div>`;
  ekran.querySelector('.btn-grup').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-tur]');
    if (!b) return;
    for (const x of ekran.querySelectorAll('[data-tur]')) x.disabled = true;
    try {
      const s = await api('POST', '/api/scan/exit', { tur: b.dataset.tur });
      if (b.dataset.tur === 'cikis') {
        sonuc(true, 'Çıkışın kaydedildi', `${s?.sonGecerlilik ? `${h(saatYaz(s.sonGecerlilik))}'e kadar` : '20 dk içinde'} dönüp masa QR'ını okutmazsan masan boşaltılır.`);
      } else {
        sonuc(true, b.dataset.tur === 'yemek' ? 'Yemek molası başladı' : 'İhtiyaç molası başladı',
          `${s?.molaBitis ? `${h(saatYaz(s.molaBitis))}'e kadar` : 'Mola bitmeden'} dönüp masa QR'ını okut. Masan seni bekliyor.`);
      }
    } catch (err) { hata(err); }
  });
}

baslat();
