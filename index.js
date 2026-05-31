import express from 'express';
import { scrape } from './scraper.js';

const app = express();
app.use(express.json({ limit: '1mb' }));

const API_KEY = process.env.SCRAPER_API_KEY || 'dev-key-change-in-prod';

app.get('/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));

app.post('/scrape', async (req, res) => {
  const key = req.headers['x-api-key'];
  if (key !== API_KEY) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const { url } = req.body;
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'url required' });
  }

  // 対応プロトコル確認
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return res.status(400).json({ error: 'url must start with http(s)://' });
  }

  console.log(`[scrape] ${new Date().toISOString()} ${url}`);

  try {
    const result = await scrape(url);
    console.log(`[scrape] OK title="${result.title}" images=${result.images.length}`);
    res.json(result);
  } catch (e) {
    console.error(`[scrape] ERROR ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

const port = process.env.PORT || 3001;
app.listen(port, () => {
  console.log(`Scraper service running on :${port}`);
});
