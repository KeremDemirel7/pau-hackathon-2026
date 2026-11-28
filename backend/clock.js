// Simülasyon saati: tüm kurallar now() kullanır. "Zamanı hızlandır" kaydırmayı artırır.
let kaydirma = 0;

export function now() {
  return Date.now() + kaydirma;
}

export function skip(dakika) {
  kaydirma += Number(dakika) * 60_000;
  return now();
}

export function resetClock() {
  kaydirma = 0;
}
