import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// --- API ---
app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// Yeni endpoint'ler buraya (CLAUDE.md'deki API sözleşmesine göre).

// Bilinmeyen API yolu
app.use('/api', (req, res) => {
  res.status(404).json({ error: { message: 'Endpoint bulunamadı' } });
});

// Hata yakalayıcı: her hata aynı JSON formatında döner
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: { message: err.message || 'Sunucu hatası' } });
});

// --- Frontend (statik dosyalar) ---
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.listen(PORT, () => {
  console.log(`Sunucu çalışıyor: http://localhost:${PORT}`);
});
