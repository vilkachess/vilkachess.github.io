import { T } from './i18n.js';
// Загрузка партий игрока через открытые API chess.com и Lichess.
async function get(url, accept) {
  let res;
  try { res = await fetch(url, accept ? { headers: { Accept: accept } } : undefined); }
  catch { throw new Error(T('Сайт не ответил. Проверь интернет или вставь партию в формате PGN.', 'The site did not respond. Check your connection or paste the game as PGN.')); }
  if (res.status === 404) throw new Error(T('Такого игрока нет. Проверь ник.', 'No such player. Check the username.'));
  if (res.status === 429) throw new Error(T('Слишком много запросов. Подожди минуту и попробуй снова.', 'Too many requests. Wait a minute and try again.'));
  if (!res.ok) throw new Error(T(`Сайт вернул ошибку ${res.status}. Можно вставить партию в формате PGN.`, `The site returned error ${res.status}. You can paste the game as PGN.`));
  return res;
}
const isMe = (a, b) => a?.toLowerCase() === b.toLowerCase();

export async function chesscom(nick) {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(nick.toLowerCase())}`;
  const { archives } = await (await get(`${base}/games/archives`)).json();
  const out = [];
  for (const url of archives.slice(-3).reverse()) {
    const { games } = await (await get(url)).json();
    for (const g of games.reverse()) {
      if (g.rules !== 'chess' || !g.pgn) continue;
      out.push({
        pgn: g.pgn, date: g.end_time * 1000, speed: g.time_class,
        white: g.white.username, black: g.black.username, wr: g.white.rating, br: g.black.rating,
        me: isMe(g.white.username, nick) ? 'w' : 'b',
        winner: g.white.result === 'win' ? 'w' : g.black.result === 'win' ? 'b' : null,
      });
    }
    if (out.length >= 30) break;
  }
  return out.slice(0, 30);
}

export async function lichess(nick) {
  const res = await get(`https://lichess.org/api/games/user/${encodeURIComponent(nick)}?max=30&pgnInJson=true&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence`, 'application/x-ndjson');
  return (await res.text()).trim().split('\n').filter(Boolean).slice(0, 30).map(l => JSON.parse(l)).map(g => {
    const name = p => p.user?.name || (p.aiLevel ? `Stockfish ${p.aiLevel}` : T('Аноним', 'Anonymous'));
    return {
      pgn: g.pgn, date: g.lastMoveAt, speed: g.speed,
      white: name(g.players.white), black: name(g.players.black), wr: g.players.white.rating, br: g.players.black.rating,
      me: isMe(g.players.white.user?.name, nick) ? 'w' : 'b',
      winner: g.winner ? g.winner[0] : null,
    };
  });
}
