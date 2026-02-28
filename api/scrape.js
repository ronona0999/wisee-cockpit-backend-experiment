const puppeteer = require("puppeteer-core");

const parseAbbrev = (s) => {
    if (!s) return null;
    const cleaned = String(s).replace(/,/g, "").trim();
    const m = cleaned.match(/^(\d+(?:\.\d+)?)([KMB])?$/i);
    if (!m) return null;
    let n = Number(m[1]);
    const suf = (m[2] || "").toUpperCase();
    if (suf === "K") n *= 1e3;
    if (suf === "M") n *= 1e6;
    if (suf === "B") n *= 1e9;
    return Math.round(n);
};

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: "Use POST" });
    const { urls } = req.body;
    const startTime = Date.now();

    const BROWSER_WS = `wss://chrome.browserless.io?token=${process.env.BROWSERLESS_TOKEN}&stealth=true`;
    const browser = await puppeteer.connect({ browserWSEndpoint: BROWSER_WS });

    try {
        const page = await browser.newPage();
        await page.setRequestInterception(true);
        page.on('request', (r) => {
            if (['image', 'stylesheet', 'font'].includes(r.resourceType())) r.abort();
            else r.continue();
        });

        const results = [];
        for (const url of urls) {
            if (Date.now() - startTime > 50000) break; // 50s safety cutoff
            try {
                await page.goto(url, { waitUntil: "domcontentloaded", timeout: 10000 });
                const content = await page.evaluate(() =>
                    document.querySelector('meta[property="og:description"]')?.content || ""
                );
                const match = content.match(/([\d.,]+[KMB]?)\s+Followers?,\s+([\d.,]+[KMB]?)\s+Following,\s+([\d.,]+[KMB]?)\s+Posts?/i);
                results.push({
                    url,
                    success: !!match,
                    followers: match ? parseAbbrev(match[1]) : null,
                    posts: match ? parseAbbrev(match[3]) : null
                });
            } catch (e) { results.push({ url, success: false, error: "Timeout" }); }
        }
        res.status(200).json(results);
    } finally {
        await browser.close();
    }
}
