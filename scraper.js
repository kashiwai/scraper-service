import { chromium } from 'playwright';

const TIMEOUT = 30_000;

export async function scrape(url) {
  const browser = await chromium.launch({
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
    ],
  });

  try {
    const context = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 800 },
      extraHTTPHeaders: {
        'Accept-Language': 'ja-JP,ja;q=0.9,en;q=0.8',
        'Accept':
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      },
    });

    const page = await context.newPage();

    // クッキー同意バナーを自動クリック
    page.on('dialog', d => d.dismiss().catch(() => {}));

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: TIMEOUT });

    // JS描画を待つ（最大5秒）
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});

    // クッキー同意ボタンを自動クリック
    for (const sel of [
      'button[id*="accept"]', 'button[id*="cookie"]',
      'button[class*="accept"]', '[aria-label*="Accept"]',
      '#onetrust-accept-btn-handler',
    ]) {
      await page.click(sel, { timeout: 1000 }).catch(() => {});
    }

    const data = await page.evaluate(() => {
      // OGP / Twitter Card から高品質画像を優先取得
      const ogImage =
        document.querySelector('meta[property="og:image"]')?.content ||
        document.querySelector('meta[name="twitter:image"]')?.content ||
        document.querySelector('meta[name="twitter:image:src"]')?.content ||
        null;

      const ogTitle =
        document.querySelector('meta[property="og:title"]')?.content ||
        document.querySelector('title')?.textContent?.trim() ||
        '';

      const ogDesc =
        document.querySelector('meta[property="og:description"]')?.content ||
        document.querySelector('meta[name="description"]')?.content ||
        '';

      // 商品画像スコアリング（大きい・中央にある・product/itemが含まれる → 高スコア）
      const scored = Array.from(document.querySelectorAll('img'))
        .map(img => {
          const src = img.currentSrc || img.src || img.dataset.src || img.dataset.lazySrc || '';
          if (!src.startsWith('http')) return null;
          // アイコン・ロゴ・装飾画像を除外
          if (/logo|icon|avatar|banner|badge|sprite|tracking|pixel/i.test(src)) return null;
          const rect = img.getBoundingClientRect();
          const w = img.naturalWidth || Math.round(rect.width) || 0;
          const h = img.naturalHeight || Math.round(rect.height) || 0;
          if (w < 80 || h < 80) return null;
          const score =
            w * h +
            (src.includes('product') || src.includes('item') ? 50000 : 0) +
            (rect.top < 1200 ? 20000 : 0) +
            (Math.abs(rect.left + rect.width / 2 - 640) < 300 ? 10000 : 0);
          return { src, score };
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score)
        .map(x => x.src);

      // 重複除去
      const images = [...new Set(scored)].slice(0, 8);

      // メインテキスト（nav/footer/script除く）
      const clone = document.body.cloneNode(true);
      for (const el of clone.querySelectorAll('nav,footer,script,style,noscript,aside,header')) {
        el.remove();
      }
      const bodyText = (clone.innerText || clone.textContent || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 4000);

      // 価格検出
      const priceMatch =
        document.body.innerText.match(
          /[¥￥\$€£][\s]?[\d,]+(?:\.\d{2})?|[\d,]+\s*円/
        )?.[0] || null;

      return { ogImage, ogTitle, ogDesc, images, bodyText, price: priceMatch };
    });

    const allImages = [
      ...new Set([data.ogImage, ...data.images].filter(Boolean)),
    ].slice(0, 8);

    return {
      title: data.ogTitle,
      description: data.ogDesc,
      ogImage: data.ogImage || allImages[0] || null,
      images: allImages,
      text: data.bodyText,
      price: data.price,
    };
  } finally {
    await browser.close();
  }
}
