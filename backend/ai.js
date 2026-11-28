// ai.js — masa önerisi (filtre çıkarımı + "neden" metni) + şikâyet analizi (Google Gemini + kural tabanlı yedek).
// Dışa açık yüzey SADECE: recommendTables, analyzeComplaint (bkz. CONTRACT.md "Öneri hattı").
// Masa seçimini HER ZAMAN ranking.js yapar; LLM sadece filtre ve `neden` üretir. Fonksiyonlar asla throw etmez.

import { BOS_FILTRE, TERCIHLER, validate, toQuery } from './filters.js';
import { rankTables, gunesliMi } from './ranking.js';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const LLM_TIMEOUT_MS = 5000;
const NEDEN_MAX = 220;
const OZET_MAX = 100;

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

const buyukBas = (s) => (s ? s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1) : s);

// ---------------------------------------------------------------------------
// Gemini
// ---------------------------------------------------------------------------

/** Gemini'yi çağırır; JSON nesnesi döner. Anahtar yok / HTTP hata / zaman aşımı / bozuk JSON → null. */
async function callGemini(systemText, userText, ekConfig = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const birincil = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  // Kota (429) / kaldırılmış model (404) → hızlı hata; bir kez yedek modelle denenir (aynı 5 sn bütçesi içinde).
  const yedekModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';
  const signal = AbortSignal.timeout(LLM_TIMEOUT_MS);
  const istek = (model) => {
    const generationConfig = { responseMimeType: 'application/json', temperature: 0.2, ...ekConfig };
    // 2.5 Flash'ta "düşünme" gecikme ekler; 5 sn sınırı için kapatılır (sadece destekleyen modellerde).
    if (/^gemini-2\.5-flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
    return fetch(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        systemInstruction: { parts: [{ text: systemText }] },
        generationConfig,
      }),
      signal,
    });
  };
  try {
    let res = await istek(birincil);
    if ((res.status === 429 || res.status === 404) && yedekModel && yedekModel !== birincil) {
      console.warn(`[ai] Gemini HTTP ${res.status} (${birincil}), yedek model deneniyor: ${yedekModel}`);
      res = await istek(yedekModel);
    }
    if (!res.ok) {
      console.warn(`[ai] Gemini HTTP ${res.status}, kural tabanlı yedek kullanılıyor`);
      return null;
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts) ? parts.find((p) => typeof p?.text === 'string' && !p.thought)?.text : undefined;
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
// 1) Filtre çıkarımı (LLM)
// ---------------------------------------------------------------------------

const b = { type: 'BOOLEAN', nullable: true };
const FILTRE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    priz: b, camKenari: b, sessiz: b, gunesAlmayan: b,
    kisi: { type: 'INTEGER' },
    kat: { type: 'INTEGER', nullable: true },
    sure: { type: 'INTEGER', nullable: true },
  },
  required: ['priz', 'camKenari', 'sessiz', 'gunesAlmayan', 'kisi', 'kat', 'sure'],
};

const FILTRE_SYSTEM = `Sen bir üniversite kütüphanesi masa arama asistanısın. Öğrencinin Türkçe mesajını bir masa FİLTRESİNE çevirirsin.
Alanlar (null = fark etmez):
- priz (true/false/null): prizli masa. true → priz/şarj gerekiyor; false → prizsiz olsun.
- camKenari (true/false/null): pencere/cam kenarı.
- sessiz (true/false/null): sessiz çalışma bölgesi.
- gunesAlmayan (true/false/null): true → şu an güneş almayan masa; false → güneş alan masa.
- kisi (1–4): kaç kişilik yan yana masa. Belirtilmezse önceki değer (yoksa 1).
- kat (1, 2 veya null): kat tercihi.
- sure (dakika veya null): ne kadar çalışacağı. "2 saat" → 120, "90 dakika" → 90.
Sana ÖNCEKİ filtre ve yeni mesaj verilir. Önceki filtreyi koru, SADECE mesajın değiştirdiği alanları güncelle ve tam filtreyi döndür.
Mesaj "baştan", "sıfırla", "yeni arama", "her şeyi unut" gibi bir ifade içeriyorsa önceki filtreyi yok say ve boş filtreden başla.
"fark etmez / şart değil / gerekmez" → o alan null. "prizsiz / priz olmasın" → priz false.
Dolaylı ifadeler: "telefonum bitiyor", "şarjım az", "laptopumu şarj etmeliyim" → priz true. "gözüm kamaşmasın", "güneş vurmasın", "gölge olsun", "ekran parlamasın" → gunesAlmayan true. "güneşli olsun", "güneş alsın" → gunesAlmayan false. "manzara", "dışarıyı göreyim" → camKenari true. "kafa dinlemek", "odaklanmam lazım", "sınava çalışıyorum", "sakin" → sessiz true. "arkadaşımla" → kisi 2, "üç kişiyiz" → kisi 3. "üst kat" → kat 2, "zemin / giriş katı" → kat 1.
Sadece JSON filtresi döndür. Masa kodu (A-1 gibi) veya şemada olmayan alan üretme.`;

async function filtreLLM(metin, onceki) {
  const girdi = `ÖNCEKİ FİLTRE: ${JSON.stringify(onceki)}\nYENİ MESAJ: ${metin}`;
  const llm = await callGemini(FILTRE_SYSTEM, girdi, { responseSchema: FILTRE_SCHEMA, temperature: 0.1 });
  if (!llm) return null;
  const ham = llm.filtre && typeof llm.filtre === 'object' ? llm.filtre : llm; // {filtre:{...}} sarmalı da olur
  return validate(ham);
}

// ---------------------------------------------------------------------------
// 2) Yedek: anahtar kelime eşleme (oncekiFiltre üzerine, sadece geçen alanlar değişir)
// ---------------------------------------------------------------------------

const OLUMSUZ = '(?:gerekmez|gerek yok|gerekmiyor|sart degil|onemli degil|fark etmez|farketmez|umurumda degil)';
const ISTEMEZ = '(?:istemiyorum|istemem|olmasin|olmayan|olmayacak)';
const SAYI = { bir: 1, iki: 2, uc: 3, dort: 4 };

function filtreYedek(metin, onceki) {
  const t = norm(metin);
  const f = { ...(/\b(bastan|sifirla|yeni arama|hepsini unut|her seyi unut|temizle)/.test(t) ? BOS_FILTRE : onceki) };
  if (!t) return validate(f);

  // priz
  if (new RegExp(`(priz|sarj)\\w*\\s+(?:\\w+\\s+)?${OLUMSUZ}`).test(t)) f.priz = null;
  else if (/prizsiz/.test(t) || new RegExp(`priz\\w*\\s+${ISTEMEZ}`).test(t)) f.priz = false;
  else if (/priz|sarj|telefon\w*\s+(?:\w+\s+)?bit|pil\w*\s+(?:\w+\s+)?bit|laptop|bilgisayar|tablet/.test(t)) f.priz = true;

  // cam kenarı
  if (new RegExp(`(cam kenar|pencere)\\w*\\s+(?:\\w+\\s+)?${OLUMSUZ}`).test(t)) f.camKenari = null;
  else if (/(cam kenar|cam|pencere)\w*\s+(?:\w+\s+)?uzak/.test(t) || new RegExp(`(cam kenar|pencere)\\w*\\s+${ISTEMEZ}`).test(t)) f.camKenari = false;
  else if (/cam kenar|pencere|manzara|disariyi gor/.test(t)) f.camKenari = true;

  // sessiz
  if (new RegExp(`(sessiz|sakin)\\w*\\s+(?:\\w+\\s+)?${OLUMSUZ}`).test(t)) f.sessiz = null;
  else if (/sessiz|sakin|gurultusuz|kafa dinle|odaklan/.test(t)) f.sessiz = true;

  // güneş (önce olumsuz: "güneş almayan" içinde "güneş al" geçer)
  if (new RegExp(`gunes\\w*\\s+(?:\\w+\\s+)?${OLUMSUZ}`).test(t)) f.gunesAlmayan = null;
  else if (/gunes\w*\s+(almayan|almasin|almiyor|istemiyorum|istemem|olmasin|olmayan|vurmayan|vurmasin|gormeyen|girmesin)|kamas|golge|gunessiz|gunesten uzak|serin|parlamasin|yansima/.test(t)) f.gunesAlmayan = true;
  else if (/gunesli|aydinlik|gunes\w*\s+(alan|alsin|istiyorum|isterim|vuran|goren|olsun)/.test(t)) f.gunesAlmayan = false;

  // kişi
  let m;
  if ((m = t.match(/([1-4]|bir|iki|uc|dort)\s*(kisi|arkadas)/))) f.kisi = SAYI[m[1]] ?? Number(m[1]);
  else if (/(ucumuz|uc kisi)/.test(t)) f.kisi = 3;
  else if (/(ikimiz|arkadasimla|biriyle|partnerimle)/.test(t)) f.kisi = 2;
  else if (/(yalniz|tek basima|tek kisi)/.test(t)) f.kisi = 1;

  // kat
  if (/kat\w*\s+(?:\w+\s+)?(?:gerekmez|fark etmez|farketmez|onemli degil)/.test(t)) f.kat = null;
  else if (/(?:^|[^0-9])1\s*\.?\s*kat|kat\s*1(?![0-9])|birinci kat|zemin|alt kat|giris kat/.test(t)) f.kat = 1;
  else if (/(?:^|[^0-9])2\s*\.?\s*kat|kat\s*2(?![0-9])|ikinci kat|ust kat/.test(t)) f.kat = 2;

  // süre
  if ((m = t.match(/(\d+(?:[.,]5)?)\s*(?:saat|sa\b)/))) f.sure = Math.round(Number(m[1].replace(',', '.')) * 60);
  else if ((m = t.match(/(\d+)\s*(?:dakika|dk)/))) f.sure = Number(m[1]);
  else if (/yarim saat/.test(t)) f.sure = 30;
  else if ((m = t.match(/\b(bir|iki|uc|dort)\s+saat/))) f.sure = SAYI[m[1]] * 60;

  return validate(f);
}

// ---------------------------------------------------------------------------
// 4) "Neden" metni
// ---------------------------------------------------------------------------

const GEVSETME_IFADE = {
  priz: ['prizli masalarda', 'prizsiz masalarda'],
  camKenari: ['cam kenarında', 'cam kenarı dışında'],
  sessiz: ['sessiz bölgede', 'sessiz bölge dışında'],
  gunesAlmayan: ['güneş almayan yerlerde', 'güneş alan yerlerde'],
};

function masaOzellik(t, saat) {
  const p = [t.priz === true ? 'prizli' : 'prizsiz'];
  if (t.camKenari === true) p.push(t.cephe && t.cephe !== 'ic' ? `${CEPHE_AD[t.cephe] || t.cephe} cephesinde cam kenarında` : 'cam kenarında');
  else p.push('iç bölgede');
  if (t.sessizBolge === true) p.push('sessiz bölgede');
  p.push(gunesliMi(t, saat) ? 'şu an güneş alıyor' : 'şu an güneş almıyor');
  p.push(`${t.kat}. katta`);
  return p.join(', ');
}

function grupOzellik(masalar, saat) {
  const n = masalar.length;
  const p = [`yan yana ${n} masa, ${masalar[0].kat}. katta`];
  const priz = masalar.filter((t) => t.priz === true).length;
  if (priz === n) p.push('hepsi prizli');
  else if (priz > 0) p.push(`${priz} tanesi prizli`);
  if (masalar.every((t) => t.sessizBolge === true)) p.push('sessiz bölgede');
  const gunes = masalar.filter((t) => gunesliMi(t, saat)).length;
  if (gunes === 0) p.push('şu an güneş almıyor');
  else if (gunes === n) p.push('şu an güneş alıyor');
  return p.join(', ');
}

function nedenSablon({ filtre, oneriler, gevsetildi, byId, saat }) {
  if (!oneriler.length) {
    const yer = filtre.kat ? `${filtre.kat}. katta` : 'Şu an';
    return filtre.kisi > 1
      ? `${yer} yan yana ${filtre.kisi} boş masa yok. Kişi sayısını azaltmayı${filtre.kat ? ' ya da diğer katı' : ''} deneyebilirsin.`
      : `${yer} boş masa yok.`;
  }
  const parcalar = [];
  if (gevsetildi.length) {
    const ifadeler = gevsetildi.map((a) => GEVSETME_IFADE[a]?.[filtre[a] === false ? 1 : 0] || a);
    const birlesik = ifadeler.length > 1 ? `${ifadeler.slice(0, -1).join(', ')} ve ${ifadeler.at(-1)}` : ifadeler[0];
    parcalar.push(`${buyukBas(birlesik)} boş yer kalmadı.`);
  }
  const ilk = oneriler[0];
  const masalar = ilk.tableIds.map((id) => byId.get(id)).filter(Boolean);
  if (masalar.length) {
    parcalar.push(`${ilk.tableIds.join(', ')}: ${masalar.length > 1 ? grupOzellik(masalar, saat) : masaOzellik(masalar[0], saat)}.`);
  }
  return kisalt(parcalar.join(' '), NEDEN_MAX);
}

const NEDEN_SCHEMA = { type: 'OBJECT', properties: { neden: { type: 'STRING' } }, required: ['neden'] };

const NEDEN_SYSTEM = `Sen bir üniversite kütüphanesi asistanısın. Algoritma öğrenciye masa(lar) önerdi. Öğrenciye neden bu önerilerin seçildiğini anlatan TEK, kısa, samimi bir Türkçe metin yaz (en fazla 200 karakter, 1–2 cümle).
Sadece verilen özellikleri kullan; özellik uydurma. Sadece verilen masa kodlarını kullan, başka masa kodu yazma.
"gevsetildi" listesi boş değilse bu tercihlerde boş yer kalmadığını DÜRÜSTÇE söyle (ör. "Cam kenarında boş yer kalmadı; ...").
Çıktı SADECE şu JSON: {"neden": "..."}`;

const MASA_KODU = /\b[A-Za-z]-\d+\b/g;
const TERCIH_TR = { priz: 'priz', camKenari: 'cam kenarı', sessiz: 'sessiz bölge', gunesAlmayan: 'güneş almayan' };

async function nedenLLM({ metin, filtre, oneriler, gevsetildi, byId, saat }) {
  const tr = (liste) => liste.map((a) => (a === 'gunesAlmayan' && filtre[a] === false ? 'güneş alan' : TERCIH_TR[a] || a));
  const girdi = {
    kullaniciMesaji: metin,
    saat: `${String(saat).padStart(2, '0')}:00`,
    istenenTercihler: tr(TERCIHLER.filter((k) => filtre[k] !== null)),
    kisi: filtre.kisi,
    kat: filtre.kat,
    gevsetildi: tr(gevsetildi),
    oneriler: oneriler.map((o, i) => ({
      sira: i + 1,
      eslesen: tr(o.eslesen),
      eslesmeyen: tr(o.eslesmeyen),
      masalar: o.tableIds.map((id) => byId.get(id)).filter(Boolean).map((t) => ({
        kod: t.id, kat: t.kat, priz: t.priz === true, camKenari: t.camKenari === true,
        cephe: CEPHE_AD[t.cephe] || t.cephe, sessizBolge: t.sessizBolge === true, suAnGunesli: gunesliMi(t, saat),
      })),
    })),
  };
  const cevap = await callGemini(NEDEN_SYSTEM, JSON.stringify(girdi), { responseSchema: NEDEN_SCHEMA, temperature: 0.4 });
  const n = typeof cevap?.neden === 'string' ? cevap.neden.trim() : '';
  if (!n) return null;
  const izinli = new Set(oneriler.flatMap((o) => o.tableIds.map((id) => String(id).toUpperCase())));
  if ((n.match(MASA_KODU) || []).some((k) => !izinli.has(k.toUpperCase()))) return null; // uydurma masa kodu
  if (gevsetildi.length && !/kalmad|yok|bulunamad|bulamad|dolu|gevşet|yerine/i.test(n)) return null; // gevşetmeyi söylemedi
  return kisalt(n, NEDEN_MAX);
}

// ---------------------------------------------------------------------------
// Dışa açık: recommendTables
// ---------------------------------------------------------------------------

export async function recommendTables(girdi) {
  let filtre = { ...BOS_FILTRE };
  try {
    const { metin, oncekiFiltre, tables, now } = girdi && typeof girdi === 'object' ? girdi : {};
    const metinStr = typeof metin === 'string' ? metin.trim() : '';
    const onceki = validate(oncekiFiltre);
    const liste = Array.isArray(tables) ? tables : [];
    const nowMs = Number.isFinite(Number(now)) && now !== null ? Number(now) : Date.now();
    const saat = new Date(nowMs).getHours();

    // 1–2) Filtre: LLM (her zaman validate) → başarısızsa anahtar kelime yedeği
    let llmCalisiyor = false;
    if (!metinStr) filtre = onceki;
    else {
      const llm = process.env.GEMINI_API_KEY ? await filtreLLM(metinStr, onceki) : null;
      if (llm) { filtre = llm; llmCalisiyor = true; }
      else filtre = filtreYedek(metinStr, onceki);
    }

    // 3) Masa seçimi: her zaman algoritma
    const { oneriler, gevsetildi } = rankTables({ tables: liste, filtre, now: nowMs });

    // 4) Neden (filtre çağrısı başarısızsa LLM denenmez)
    const byId = new Map(liste.filter((t) => t && t.id != null).map((t) => [t.id, t]));
    const baglam = { metin: metinStr, filtre, oneriler, gevsetildi, byId, saat };
    const neden = (llmCalisiyor && oneriler.length ? await nedenLLM(baglam) : null) || nedenSablon(baglam);

    return { filtre, query: toQuery(filtre), oneriler, neden, gevsetildi };
  } catch (err) {
    console.warn(`[ai] recommendTables beklenmeyen hata: ${err?.message}`);
    return { filtre, query: toQuery(filtre), oneriler: [], neden: 'Şu an öneri üretilemedi.', gevsetildi: [] };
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
