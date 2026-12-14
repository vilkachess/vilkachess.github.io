// Собирает локальные данные из открытых наборов Lichess (лицензия CC0):
//   public/data/puzzles.json  - случайная выборка пазлов
//   public/data/openings.json - названия дебютов по позиции
// Запуск: npm run data -- [сколько страниц по 100 пазлов]
import { writeFile, mkdir } from 'node:fs/promises';

const API = 'https://datasets-server.huggingface.co/rows';
const PAGES = Number(process.argv[2]) || 220;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function page(dataset, offset, length = 100) {
  const url = `${API}?dataset=${encodeURIComponent(dataset)}&config=default&split=train&offset=${offset}&length=${length}`;
  for (let attempt = 0; attempt < 7; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
      const wait = Number(res.headers.get('retry-after')) * 1000 || 2000 * 2 ** attempt;
      await sleep(Math.min(wait, 60000));
    } catch { await sleep(2000 * 2 ** attempt); }
  }
  return null;
}

async function pool(items, n, fn) {
  const queue = [...items]; let done = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (queue.length) {
      await fn(queue.shift());
      if (++done % 20 === 0) console.log(`  ${done}/${items.length}`);
    }
  }));
}

await mkdir('public/data', { recursive: true });

console.log('Дебюты');
const openings = {};
const first = await page('Lichess/chess-openings', 0, 1);
const pagesO = Array.from({ length: Math.ceil(first.num_rows_total / 100) }, (_, i) => i * 100);
await pool(pagesO, 3, async off => {
  const data = await page('Lichess/chess-openings', off);
  if (!data) return console.warn('пропущена страница дебютов', off);
  for (const { row } of data.rows) openings[row.epd.split(' ').slice(0, 3).join(' ')] = [row.eco, row.name];
});
await writeFile('public/data/openings.json', JSON.stringify(openings));
console.log('дебютов:', Object.keys(openings).length);

console.log('Пазлы');
const { num_rows_total: total } = await page('Lichess/chess-puzzles', 0, 1);
const step = Math.floor(total / PAGES);
const themes = [], themeIdx = new Map(), rows = [];
await pool(Array.from({ length: PAGES }, (_, i) => i * step + Math.floor(Math.random() * (step - 100))), 3, async off => {
  const data = await page('Lichess/chess-puzzles', off);
  if (!data) return console.warn('пропущена страница', off);
  for (const { row } of data.rows) {
    if (row.Popularity < 80 || row.NbPlays < 50) continue;
    const t = row.Themes.map(x => { if (!themeIdx.has(x)) { themeIdx.set(x, themes.length); themes.push(x); } return themeIdx.get(x); });
    rows.push([row.PuzzleId, row.FEN, row.Moves, row.Rating, t]);
  }
});
rows.sort((a, b) => a[3] - b[3]);
await writeFile('public/data/puzzles.json', JSON.stringify({ total, themes, rows }));
console.log('пазлов:', rows.length, 'из', total);
