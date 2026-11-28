// ai.js — masa önerisi + şikâyet analizi (Google Gemini + kural tabanlı yedek).
// Dışa açık yüzey SADECE: recommendTables, analyzeComplaint (bkz. CONTRACT.md).
// Fonksiyonlar asla throw etmez; LLM yoksa / hata verirse kural tabanlı yedek çalışır.

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const LLM_TIMEOUT_MS = 5000;
const MAX_ONERI = 3;
const NEDEN_MAX = 140;
const OZET_MAX = 100;

// Puanlama ağırlıkları (eşleşme +w, eşleşmeme −w)
const AGIRLIK = { priz: 20, camKenari: 15, sessiz: 15, gunes: 20, kat: 25 };
// Grup: komşu masalar ~12–15 birim; bunun üstündeki ortalama ikili mesafe cezalandırılır
const GRUP_MESAFE_TOLERANS = 15;
const GRUP_MESAFE_CEZA = 0.7; // birim başına puan

const CEPHE_AD = { dogu: 'doğu', bati: 'batı', kuzey: 'kuzey', guney: 'güney', ic: 'iç' };

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

/** Türkçe karakter + büyük/küçük harf toleranslı normalleştirme → ASCII küçük harf. */
function norm(s) {
  return String(s ?? '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o')
    .replace(/ş/g, 's').replace(/ü/g, 'u')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function kisalt(s, max) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const kes = t.slice(0, max - 1);
  const bosluk = kes.lastIndexOf(' ');
  return (bosluk > max * 0.6 ? kes.slice(0, bosluk) : kes).replace(/[\s,.;:]+$/, '') + '…';
}

function clampInt(n, lo, hi) {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function mesafe(a, b) {
  if (a.kat !== b.kat) return Infinity;
  return Math.hypot((Number(a.x) || 0) - (Number(b.x) || 0), (Number(a.y) || 0) - (Number(b.y) || 0));
}

/** CONTRACT.md güneş kuralı. */
function gunesliMi(table, saat) {
  if (table.camKenari !== true) return false;
  switch (table.cephe) {
    case 'dogu': return saat >= 7 && saat < 12;
    case 'bati': return saat >= 13 && saat < 19;
    case 'guney': return saat >= 10 && saat < 16;
    default: return false;
  }
}

function idSirala(a, b) {
  return String(a).localeCompare(String(b), 'tr', { numeric: true });
}

// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------

/** Gemini'yi çağırır; JSON nesnesi döner. Anahtar yok / HTTP hata / zaman aşımı / bozuk JSON → null. */
async function callGemini(systemText, userText) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const generationConfig = { responseMimeType: 'application/json', temperature: 0.2 };
  // 2.5 Flash'ta "düşünme" gecikme ekler; 5 sn sınırı için kapatılır (sadece destekleyen modellerde).
  if (/^gemini-2\.5-flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  try {
    const res = await fetch(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        systemInstruction: { parts: [{ text: systemText }] },
        generationConfig,
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[ai] Gemini HTTP ${res.status}, kural tabanlı yedek kullanılıyor`);
      return null;
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== 'string') return null;
    const temiz = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const obj = JSON.parse(temiz);
    return obj && typeof obj === 'object' ? obj : null;
  } catch (err) {
    console.warn(`[ai] Gemini çağrısı başarısız (${err?.name || 'hata'}), kural tabanlı yedek kullanılıyor`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Filtre çıkarımı
// ---------------------------------------------------------------------------

function bosFiltre() {
  return { priz: null, camKenari: null, sessiz: null, gunes: null, kat: null };
}

function boolVeyaNull(v) {
  return v === true || v === false ? v : null;
}

function filtreDogrula(obj) {
  const f = bosFiltre();
  if (!obj || typeof obj !== 'object') return f;
  if (obj.filtre && typeof obj.filtre === 'object') obj = obj.filtre; // {filtre:{...}} sarmalını da kabul et
  f.priz = boolVeyaNull(obj.priz);
  f.camKenari = boolVeyaNull(obj.camKenari);
  f.sessiz = boolVeyaNull(obj.sessiz);
  f.gunes = obj.gunes === 'istiyor' || obj.gunes === 'istemiyor' ? obj.gunes : null;
  const kat = Number(obj.kat);
  f.kat = (typeof obj.kat === 'number' || typeof obj.kat === 'string') && (kat === 1 || kat === 2) ? kat : null;
  return f;
}

const OLUMSUZ = '(?:gerekmez|gerek yok|sart degil|onemli degil|fark etmez|farketmez)';
const ISTEMEZ = '(?:istemiyorum|istemem|olmasin|olmayan)';

/** Kural tabanlı (anahtar kelime) filtre çıkarımı. */
function filtreYedek(metin) {
  const t = norm(metin);
  const f = bosFiltre();
  if (!t) return f;

  // priz
  if (new RegExp(`(priz|sarj)\\w*\\s+(?:\\w+\\s+)?${OLUMSUZ}`).test(t)) f.priz = null;
  else if (/prizsiz/.test(t) || new RegExp(`priz\\w*\\s+${ISTEMEZ}`).test(t)) f.priz = false;
  else if (/priz|sarj/.test(t)) f.priz = true;

  // cam kenarı
  if (new RegExp(`(cam kenar|pencere)\\w*\\s+(?:\\w+\\s+)?${OLUMSUZ}`).test(t)) f.camKenari = null;
  else if (/(cam kenar|cam|pencere)\w*\s+(?:\w+\s+)?uzak/.test(t) || new RegExp(`(cam kenar|pencere)\\w*\\s+${ISTEMEZ}`).test(t)) f.camKenari = false;
  else if (/cam kenar|pencere|manzara/.test(t)) f.camKenari = true;

  // sessiz
  if (new RegExp(`(sessiz|sakin)\\w*\\s+(?:\\w+\\s+)?${OLUMSUZ}`).test(t)) f.sessiz = null;
  else if (/sessiz|sakin|gurultusuz/.test(t)) f.sessiz = true;

  // güneş (önce olumsuz: "güneş almayan" içinde "güneş al" geçer)
  if (/gunes\w*\s+(almayan|almasin|almiyor|istemiyorum|istemem|olmasin|olmayan|vurmayan|vurmasin|gormeyen)|golge|gunessiz|gunesten uzak|serin/.test(t)) {
    f.gunes = 'istemiyor';
  } else if (/gunesli|aydinlik|gunes\w*\s+(alan|alsin|istiyorum|isterim|vuran|goren|olsun)/.test(t)) {
    f.gunes = 'istiyor';
  }

  // kat
  if (/(?:^|[^0-9])1\s*\.?\s*kat|kat\s*1(?![0-9])|birinci kat|zemin|alt kat|giris kat/.test(t)) f.kat = 1;
  else if (/(?:^|[^0-9])2\s*\.?\s*kat|kat\s*2(?![0-9])|ikinci kat|ust kat/.test(t)) f.kat = 2;

  return f;
}

/** Metindeki zaman ifadesinden güneş hesabı saati (yoksa null). */
function saatIpucu(metin) {
  const t = norm(metin);
  if (!t) return null;
  if (/ogleden sonra|ogle?den sonra|ikindi|aksam ustu|aksamustu/.test(t)) return { saat: 15, ifade: 'öğleden sonra' };
  if (/sabah/.test(t)) return { saat: 9, ifade: 'sabah' };
  if (/ogle(n|yin)?\b|oglen/.test(t)) return { saat: 12, ifade: 'öğlen' };
  if (/aksam/.test(t)) return { saat: 18, ifade: 'akşam' };
  return null;
}

const FILTRE_SYSTEM = `Sen bir üniversite kütüphanesi masa öneri asistanısın. Öğrencinin serbest Türkçe isteğini SADECE şu JSON nesnesine çevir:
{"priz": true|false|null, "camKenari": true|false|null, "sessiz": true|false|null, "gunes": "istiyor"|"istemiyor"|null, "kat": 1|2|null}
Kurallar: Bir tercih açıkça belirtilmemişse null yaz. "fark etmez/gerekmez" → null. "priz/şarj" → priz true. "cam kenarı/pencere/manzara" → camKenari true. "sessiz/sakin" → sessiz true. "güneş almayan/gölge/serin" → gunes "istemiyor"; "güneşli/aydınlık" → gunes "istiyor". "zemin/birinci kat" → kat 1, "üst kat/ikinci kat" → kat 2. "sabah/öğleden sonra" gibi zaman ifadeleri filtre değildir. Başka alan ekleme, masa kodu yazma.`;

// ---------------------------------------------------------------------------
// Puanlama
// ---------------------------------------------------------------------------

function aktifAgirlikToplami(f) {
  let toplam = 0;
  for (const k of Object.keys(AGIRLIK)) if (f[k] !== null) toplam += AGIRLIK[k];
  return toplam;
}

function konforSayisi(t) {
  return (t.priz === true ? 1 : 0) + (t.sessizBolge === true ? 1 : 0) + (t.camKenari === true ? 1 : 0);
}

function masaPuani(t, f, saat) {
  const maks = aktifAgirlikToplami(f);
  if (maks === 0) return 60 + 10 * konforSayisi(t); // tercih yok: konfor özelliklerine göre 60–90
  const esles = (kosul, w) => (kosul ? w : -w);
  let ham = 0;
  if (f.priz !== null) ham += esles((t.priz === true) === f.priz, AGIRLIK.priz);
  if (f.camKenari !== null) ham += esles((t.camKenari === true) === f.camKenari, AGIRLIK.camKenari);
  if (f.sessiz !== null) ham += esles((t.sessizBolge === true) === f.sessiz, AGIRLIK.sessiz);
  if (f.gunes !== null) ham += esles(gunesliMi(t, saat) === (f.gunes === 'istiyor'), AGIRLIK.gunes);
  if (f.kat !== null) ham += esles(Number(t.kat) === f.kat, AGIRLIK.kat);
  return clampInt(50 + (50 * ham) / maks, 0, 100);
}

function tekliOneriler(bos, puanlar) {
  return [...bos]
    .sort((a, b) =>
      puanlar.get(b.id) - puanlar.get(a.id) ||
      konforSayisi(b) - konforSayisi(a) ||
      idSirala(a.id, b.id))
    .slice(0, MAX_ONERI)
    .map((t) => ({ masalar: [t], puan: puanlar.get(t.id) }));
}

function ikiliMesafeToplami(uyeler) {
  let s = 0;
  for (let i = 0; i < uyeler.length; i++)
    for (let j = i + 1; j < uyeler.length; j++) s += mesafe(uyeler[i], uyeler[j]);
  return s;
}

/** Her masayı tohum alıp açgözlü şekilde kümeye en az mesafe katan N−1 masayı ekler. */
function grupOneriler(bos, puanlar, n) {
  const katlar = new Map();
  for (const t of bos) {
    const k = String(t.kat);
    if (!katlar.has(k)) katlar.set(k, []);
    katlar.get(k).push(t);
  }
  const adaylar = new Map();
  for (const masalar of katlar.values()) {
    if (masalar.length < n) continue;
    for (const tohum of masalar) {
      const kume = [tohum];
      while (kume.length < n) {
        let enIyi = null;
        let enIyiEk = Infinity;
        for (const m of masalar) {
          if (kume.includes(m)) continue;
          const ek = kume.reduce((s, u) => s + mesafe(u, m), 0);
          if (ek < enIyiEk || (ek === enIyiEk && enIyi && puanlar.get(m.id) > puanlar.get(enIyi.id))) {
            enIyi = m;
            enIyiEk = ek;
          }
        }
        if (!enIyi) break;
        kume.push(enIyi);
      }
      if (kume.length !== n) continue;
      kume.sort((a, b) => idSirala(a.id, b.id));
      const anahtar = kume.map((m) => m.id).join('|');
      if (adaylar.has(anahtar)) continue;
      const toplam = ikiliMesafeToplami(kume);
      const ciftSayisi = (n * (n - 1)) / 2;
      const ortMesafe = toplam / ciftSayisi;
      const ortPuan = kume.reduce((s, m) => s + puanlar.get(m.id), 0) / n;
      const ceza = Math.max(0, ortMesafe - GRUP_MESAFE_TOLERANS) * GRUP_MESAFE_CEZA;
      adaylar.set(anahtar, { masalar: kume, puan: clampInt(ortPuan - ceza, 0, 100), toplam, ortPuan });
    }
  }
  const sirali = [...adaylar.values()].sort((a, b) =>
    b.puan - a.puan || b.ortPuan - a.ortPuan || a.toplam - b.toplam || idSirala(a.masalar[0].id, b.masalar[0].id));
  const secilen = [];
  const kullanilan = new Set();
  for (const k of sirali) {
    if (k.masalar.some((m) => kullanilan.has(m.id))) continue;
    secilen.push({ masalar: k.masalar, puan: k.puan });
    k.masalar.forEach((m) => kullanilan.add(m.id));
    if (secilen.length === MAX_ONERI) break;
  }
  return secilen;
}

// ---------------------------------------------------------------------------
// "Neden" metinleri
// ---------------------------------------------------------------------------

function nedenSablon(oneri, saat, ipucu) {
  const m = oneri.masalar;
  const zaman = ipucu ? `${ipucu.ifade} ` : '';
  if (m.length === 1) {
    const t = m[0];
    const parcalar = [];
    if (t.priz === true) parcalar.push('prizli');
    if (t.camKenari === true) {
      const gunes = gunesliMi(t, saat) ? `${zaman}güneş alan` : `${zaman}güneş almayan`;
      const cephe = CEPHE_AD[t.cephe];
      parcalar.push(cephe && t.cephe !== 'ic' ? `${gunes} ${cephe} cephesinde cam kenarında` : `${gunes} cam kenarında`);
    } else {
      parcalar.push(`${zaman}güneş almayan iç bölgede`);
    }
    if (t.sessizBolge === true) parcalar.push('sessiz bölgede');
    parcalar.push(`${t.kat}. katta`);
    const s = parcalar.join(', ');
    return kisalt(s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1) + '.', NEDEN_MAX);
  }
  const n = m.length;
  const priz = m.filter((t) => t.priz === true).length;
  const sessiz = m.filter((t) => t.sessizBolge === true).length;
  const gunesli = m.filter((t) => gunesliMi(t, saat)).length;
  const parcalar = [`${n} masa birbirine yakın, ${m[0].kat}. katta`];
  if (priz === n) parcalar.push('hepsi prizli');
  else if (priz > 0) parcalar.push(`${priz} tanesi prizli`);
  if (sessiz === n) parcalar.push('sessiz bölgede');
  if (gunesli === 0) parcalar.push(`${zaman}güneş almıyor`);
  else if (gunesli === n) parcalar.push(`${zaman}güneş alıyor`);
  return kisalt(parcalar.join(', ') + '.', NEDEN_MAX);
}

const NEDEN_SYSTEM = `Sen bir üniversite kütüphanesi asistanısın. Algoritmanın seçtiği masa önerilerinin her biri için öğrenciye "neden bu masa" diye kısa, samimi, tek bir Türkçe cümle yaz (en fazla 120 karakter).
Sadece verilen özellikleri kullan; özellik uydurma, masa kodu yazma veya değiştirme. Çıktı SADECE şu JSON: {"nedenler": ["...", "..."]} — dizideki sıra ve eleman sayısı önerilerle birebir aynı olmalı.`;

const MASA_KODU = /\b[A-Za-z]-\d+\b/g;

async function nedenleriUret(oneriler, metin, saat, ipucu) {
  const sablonlar = oneriler.map((o) => nedenSablon(o, saat, ipucu));
  const girdi = {
    kullaniciIstegi: String(metin ?? ''),
    degerlendirmeSaati: `${String(saat).padStart(2, '0')}:00${ipucu ? ` (kullanıcı "${ipucu.ifade}" dedi)` : ''}`,
    oneriler: oneriler.map((o, i) => ({
      sira: i + 1,
      masalar: o.masalar.map((t) => ({
        id: t.id, kat: t.kat, priz: t.priz === true, camKenari: t.camKenari === true,
        cephe: CEPHE_AD[t.cephe] || t.cephe, sessizBolge: t.sessizBolge === true, gunesli: gunesliMi(t, saat),
      })),
    })),
  };
  const cevap = await callGemini(NEDEN_SYSTEM, JSON.stringify(girdi));
  const liste = Array.isArray(cevap?.nedenler) ? cevap.nedenler : null;
  if (!liste || liste.length !== oneriler.length) return sablonlar;
  return liste.map((n, i) => {
    if (typeof n !== 'string' || !n.trim()) return sablonlar[i];
    const izinli = new Set(oneriler[i].masalar.map((t) => String(t.id).toUpperCase()));
    const kodlar = n.match(MASA_KODU) || [];
    if (kodlar.some((k) => !izinli.has(k.toUpperCase()))) return sablonlar[i]; // uydurma masa kodu
    return kisalt(n, NEDEN_MAX);
  });
}

// ---------------------------------------------------------------------------
// Dışa açık: recommendTables
// ---------------------------------------------------------------------------

export async function recommendTables(girdi) {
  let filtre = bosFiltre();
  try {
    const { metin, kisiSayisi, tables, now } = girdi && typeof girdi === 'object' ? girdi : {};
    const metinStr = typeof metin === 'string' ? metin : '';
    let n = Number.parseInt(kisiSayisi, 10);
    if (!Number.isFinite(n) || n < 1) n = 1;
    if (n > 4) n = 4;

    // 1) Filtre çıkarımı (LLM → doğrula; başarısızsa anahtar kelime)
    let llmCalisiyor = Boolean(process.env.GEMINI_API_KEY);
    if (metinStr.trim()) {
      const llm = llmCalisiyor ? await callGemini(FILTRE_SYSTEM, metinStr) : null;
      if (llm) filtre = filtreDogrula(llm);
      else {
        llmCalisiyor = false; // ilk çağrı başarısızsa ikinci çağrıyı deneme
        filtre = filtreYedek(metinStr);
      }
    } else {
      llmCalisiyor = false; // boş metin: hızlı yol (ör. kapı QR'ı), sadece şablon neden
    }

    // 2) Güneş saati: metindeki zaman ifadesi > simülasyon saati
    const ipucu = saatIpucu(metinStr);
    const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    const saat = ipucu ? ipucu.saat : new Date(nowMs).getHours();

    // 3) Puanlama (sadece boş masalar)
    const bos = (Array.isArray(tables) ? tables : []).filter((t) => t && t.id != null && t.durum === 'bos');
    if (bos.length < n) return { filtre, oneriler: [] };
    const puanlar = new Map(bos.map((t) => [t.id, masaPuani(t, filtre, saat)]));
    const secilen = n === 1 ? tekliOneriler(bos, puanlar) : grupOneriler(bos, puanlar, n);
    if (secilen.length === 0) return { filtre, oneriler: [] };

    // 4) Neden metinleri
    const nedenler = llmCalisiyor
      ? await nedenleriUret(secilen, metinStr, saat, ipucu)
      : secilen.map((o) => nedenSablon(o, saat, ipucu));

    return {
      filtre,
      oneriler: secilen.map((o, i) => ({
        tableIds: o.masalar.map((t) => t.id),
        puan: o.puan,
        neden: nedenler[i],
      })),
    };
  } catch (err) {
    console.warn(`[ai] recommendTables beklenmeyen hata: ${err?.message}`);
    return { filtre, oneriler: [] };
  }
}

// ---------------------------------------------------------------------------
// Dışa açık: analyzeComplaint
// ---------------------------------------------------------------------------

const KATEGORILER = ['ses', 'telefon', 'hareket', 'diger'];
const KATEGORI_DESEN = {
  telefon: /telefon|\barama\b|ariyor|caliyor|\bzil|titresim|mesaj sesi|bildirim/g,
  ses: /konus|gurultu|bagir|kahkaha|muzik|kulaklik|\bses\b|sesle|sesli|sesi\b|fisilda|guluyor|gulusme|cigli/g,
  hareket: /dolas|sandalye|\bkapi|\bayak|gidip gel|masaya vur|vuruyor|tikirt|yuruyor|surekli kalk|kipirda/g,
};
const OZET_SABLON = {
  ses: 'Gürültü şikâyeti',
  telefon: 'Telefon şikâyeti',
  hareket: 'Hareket/dikkat dağıtma şikâyeti',
  diger: 'Şikâyet',
};

function kategoriYedek(t) {
  let enIyi = 'diger';
  let enCok = 0;
  for (const k of ['telefon', 'ses', 'hareket']) {
    const sayi = (t.match(KATEGORI_DESEN[k]) || []).length;
    if (sayi > enCok) { enIyi = k; enCok = sayi; }
  }
  return enIyi;
}

function ciddiyetYedek(t) {
  if (!t) return 1;
  if (/bagir|surekli|\bcok\b|hala\b|saatlerdir|dayanilmaz|defalarca|israrla|hep\b/.test(t)) return 3;
  if (/hafif|biraz|ara sira|bazen|azicik/.test(t)) return 1;
  return 2;
}

function ozetYedek(kategori, metin) {
  const ham = String(metin ?? '').replace(/\s+/g, ' ').trim();
  if (!ham) return `${OZET_SABLON[kategori]}: açıklama yok.`;
  return kisalt(`${OZET_SABLON[kategori]}: ${kisalt(ham, 60)}`, OZET_MAX);
}

const SIKAYET_SYSTEM = `Sen bir üniversite kütüphanesinde görevliye giden şikâyetleri sınıflandıran asistansın. Şikâyet metnini SADECE şu JSON'a çevir:
{"kategori": "ses"|"telefon"|"hareket"|"diger", "ciddiyet": 1|2|3, "ozet": "..."}
kategori: ses = konuşma/gürültü/müzik/kahkaha; telefon = telefonla konuşma/çalma/titreşim; hareket = dolaşma/sandalye/kapı/masaya vurma; diger = diğerleri.
ciddiyet: 1 = hafif/ara sıra, 2 = normal, 3 = sürekli/bağırma/uzun süredir.
ozet: görevli için kısa, tarafsız Türkçe özet (en fazla 90 karakter); şikâyet edenin kimliğini veya ismini içermez, hakaret içermez.`;

export async function analyzeComplaint(metin) {
  const ham = typeof metin === 'string' ? metin : String(metin ?? '');
  const t = norm(ham);
  let yedek;
  try {
    const kategori = kategoriYedek(t);
    yedek = { kategori, ciddiyet: ciddiyetYedek(t), ozet: ozetYedek(kategori, ham) };
  } catch {
    yedek = { kategori: 'diger', ciddiyet: 2, ozet: 'Şikâyet' };
  }
  if (!t) return yedek;
  try {
    const llm = await callGemini(SIKAYET_SYSTEM, ham);
    if (!llm) return yedek;
    const kategori = KATEGORILER.includes(llm.kategori) ? llm.kategori : null;
    const c = Number(llm.ciddiyet);
    const ciddiyet = c === 1 || c === 2 || c === 3 ? c : null;
    if (!kategori || !ciddiyet) return yedek; // izinli kümede değil → yedek
    const ozet = typeof llm.ozet === 'string' && llm.ozet.trim()
      ? kisalt(llm.ozet, OZET_MAX)
      : ozetYedek(kategori, ham);
    return { kategori, ciddiyet, ozet };
  } catch {
    return yedek;
  }
}
