import { mkdir, readFile, writeFile } from 'node:fs/promises';
const SERIES = { en: ['bw', 'xy', 'sm', 'swsh', 'sv', 'me'], ja: ['BW', 'XY', 'SM', 'S', 'SV', 'M'] };
const today = new Date().toISOString().slice(0, 10);
let saved = 0;

async function get(path) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch('https://api.tcgdex.net/v2/' + path, { signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch {}
    await new Promise(ok => setTimeout(ok, 2000));
  }
  return null;
}

// Same version names as the app uses
function prices(card) {
  const out = [], p = card.pricing || {};
  for (const [k, v] of Object.entries(p.tcgplayer || {}))
    if (v && v.marketPrice > 0) out.push([k.replace(/-/g, ' '), v.marketPrice, 'usd']);
  if (!out.length && p.cardmarket) {
    const m = p.cardmarket;
    if (m.trend > 0) out.push(['standard', m.trend, 'eur']);
    if (m['trend-holo'] > 0) out.push(['holo', m['trend-holo'], 'eur']);
  }
  return out;
}

for (const [lang, list] of Object.entries(SERIES)) {
  await mkdir(`history/${lang}`, { recursive: true });
  for (const id of list) {
    const series = await get(`${lang}/series/${id}`);
    for (const set of series?.sets ?? []) {
      const detail = await get(`${lang}/sets/${encodeURIComponent(set.id)}`);
      if (!detail) continue;
      const file = `history/${lang}/${set.id}.json`;
      let history = {};
      try { history = JSON.parse(await readFile(file, 'utf8')); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
      const queue = [...detail.cards];
      await Promise.all(Array.from({ length: 6 }, async () => {
        while (queue.length) {
          const c = queue.shift();
          const card = await get(`${lang}/cards/${encodeURIComponent(c.id)}`);
          if (!card) continue;
          for (const [name, value, cur] of prices(card)) {
            const points = ((history[c.id] ??= {})[name] ??= []).filter(x => x[0] !== today);
            points.push([today, value, cur]);
            history[c.id][name] = points.slice(-104); // about two years
            saved++;
          }
        }
      }));
      await writeFile(file, JSON.stringify(history));
      console.log(lang, set.id, 'done');
    }
  }
}
if (!saved) throw new Error('No prices were fetched');
console.log('Saved', saved, 'prices');
