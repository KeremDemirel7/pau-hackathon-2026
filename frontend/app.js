// Backend aynı sunucudan çalıştığı için göreli yol yeterli.
async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
  return data;
}

api('GET', '/api/health')
  .then(() => { document.getElementById('durum').textContent = 'çalışıyor ✓'; })
  .catch((e) => { document.getElementById('durum').textContent = 'hata: ' + e.message; });
