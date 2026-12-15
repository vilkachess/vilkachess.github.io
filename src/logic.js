// Шахматная логика без привязки к интерфейсу: оценка ходов и объяснения.
import { Chess } from 'chess.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const ACC = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };
const GEN = { p: 'пешки', n: 'коня', b: 'слона', r: 'ладьи', q: 'ферзя', k: 'короля' };
const RU = { K: 'Кр', Q: 'Ф', R: 'Л', B: 'С', N: 'К' };

export const GRADES = {
  brilliant:  { name: 'Бриллиант',  many: 'Бриллианты',  sign: '!!' },
  great:      { name: 'Сильный ход', many: 'Сильные',     sign: '!' },
  best:       { name: 'Лучший ход',  many: 'Лучшие',      sign: '★' },
  excellent:  { name: 'Отлично',     many: 'Отличные',    sign: '✓' },
  good:       { name: 'Хорошо',      many: 'Хорошие',     sign: '·' },
  book:       { name: 'Теория',      many: 'Теория',      sign: '≡' },
  forced:     { name: 'Вынужденно',  many: 'Вынужденные', sign: '→' },
  inaccuracy: { name: 'Неточность',  many: 'Неточности',  sign: '?!' },
  mistake:    { name: 'Ошибка',      many: 'Ошибки',      sign: '?' },
  miss:       { name: 'Упущено',     many: 'Упущено',     sign: '✕' },
  blunder:    { name: 'Бландер',     many: 'Бландеры',    sign: '??' },
};
export const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);

export const sanRu = san => san.replace(/[KQRBN]/g, c => RU[c]);
export const epd = fen => fen.split(' ').slice(0, 3).join(' ');
export const uciOf = m => m.from + m.to + (m.promotion || '');
export const playUci = (chess, uci) =>
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Шансы на победу (0-100) стороны, с чьей точки зрения дана оценка. */
export function winPct(score) {
  if (!score) return 50;
  if (score.mate != null) return score.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1);
}

export function moveAccuracy(loss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
}

/** Точность за партию: среднее между обычным и гармоническим средним. */
export function gameAccuracy(losses) {
  if (!losses.length) return null;
  const acc = losses.map(moveAccuracy);
  const mean = acc.reduce((a, b) => a + b, 0) / acc.length;
  const harm = acc.length / acc.reduce((a, b) => a + 1 / Math.max(b, 5), 0);
  return (mean + harm) / 2;
}

/** Сколько материала выигрывает ходящая сторона разменом на поле (SEE). */
export function exchange(chess, square, depth = 0) {
  const caps = chess.moves({ verbose: true }).filter(m => m.to === square && m.captured);
  if (!caps.length || depth > 10) return { gain: 0, move: null };
  caps.sort((a, b) => VALUE[a.piece] - VALUE[b.piece]);
  const m = caps[0];
  chess.move(m);
  const reply = exchange(chess, square, depth + 1).gain;
  chess.undo();
  const gain = VALUE[m.captured] - reply;
  return gain > 0 ? { gain, move: m } : { gain: 0, move: null };
}

/** Самый выгодный размен для ходящей стороны. */
export function bestCapture(chess) {
  let best = { gain: 0, move: null };
  const squares = new Set(chess.moves({ verbose: true }).filter(m => m.captured).map(m => m.to));
  for (const sq of squares) {
    const r = exchange(chess, sq);
    if (r.gain > best.gain) best = r;
  }
  return best;
}

/** Фигуры, на которые ход нападает с выгодой (две и больше - вилка). */
export function attackedBy(fenAfter, move) {
  const chess = new Chess(fenAfter);
  const out = [];
  const mover = move.promotion || move.piece;
  for (const row of chess.board()) for (const p of row) {
    if (!p || p.color === move.color || p.type === 'p') continue;
    if (!chess.attackers(p.square, move.color).includes(move.to)) continue;
    const defended = chess.attackers(p.square, p.color).length > 0;
    if (p.type === 'k' || VALUE[p.type] > VALUE[mover] || !defended) out.push(p);
  }
  return out.sort((a, b) => VALUE[b.type] - VALUE[a.type]);
}

const material = (chess, color) => chess.board().flat().reduce((s, p) =>
  !p || p.type === 'k' ? s : s + (p.color === color ? 1 : -1) * VALUE[p.type], 0);

/** Изменение материала по варианту движка, с точки зрения цвета color. */
export function swing(fen, pv, color, plies = 8) {
  const chess = new Chess(fen);
  const start = material(chess, color);
  let last = start;
  for (const u of pv.slice(0, plies)) {
    let m; try { m = playUci(chess, u); } catch { break; }
    if (!m.captured && !m.promotion) last = material(chess, color);
  }
  return last - start;
}

export function lineToSan(fen, pv, n = 6) {
  const chess = new Chess(fen);
  const out = [];
  for (const u of pv.slice(0, n)) {
    const no = chess.moveNumber(), white = chess.turn() === 'w';
    let m; try { m = playUci(chess, u); } catch { break; }
    out.push((white ? `${no}. ` : out.length ? '' : `${no}... `) + sanRu(m.san));
  }
  return out.join(' ');
}

/**
 * Оценивает ход.
 * before - варианты движка до хода (оценка ходящего), after - после хода (оценка соперника).
 */
export function gradeMove({ fen, uci, before, after, book = false, prevLoss = 0, prevTo = null }) {
  const chess = new Chess(fen);
  const legal = chess.moves().length;
  const captureBefore = bestCapture(chess);
  const m = playUci(chess, uci);
  const fenAfter = chess.fen();
  const mated = chess.isCheckmate();
  const drawn = !mated && chess.isGameOver();

  const wBefore = winPct(before[0]);
  const wAfter = mated ? 100 : drawn ? 50 : 100 - winPct(after[0]);
  const isBest = before[0]?.pv[0] === uci || mated;
  const loss = isBest ? 0 : Math.max(0, wBefore - wAfter);
  const second = before[1] ? winPct(before[1]) : null;

  let grade;
  if (book && loss < 10) grade = 'book';
  else if (legal === 1) grade = 'forced';
  else if (loss >= 20) grade = 'blunder';
  else if (loss >= 10) grade = 'mistake';
  else if (loss >= 5) grade = 'inaccuracy';
  else if (isBest) grade = 'best';
  else grade = loss < 2 ? 'excellent' : 'good';

  // Соперник только что ошибся, а наказания не последовало
  if ((grade === 'blunder' || grade === 'mistake') && prevLoss >= 10 && wBefore >= 65 && wAfter >= 40) grade = 'miss';

  let sacrifice = null;
  if (!mated && (isBest || loss < 2) && grade !== 'book' && legal > 1) {
    const threat = bestCapture(new Chess(fenAfter));
    const net = threat.gain - (m.captured ? VALUE[m.captured] : 0);
    if (threat.move && net >= 2 && VALUE[threat.move.captured] >= 3 && !m.promotion) sacrifice = threat.move;
    if (sacrifice && wAfter >= 50 && (second == null || second < 97)) grade = 'brilliant';
    else if (isBest && second != null && wBefore - second >= 12 && m.to !== prevTo &&
             !(m.captured && captureBefore.move?.to === m.to)) grade = 'great';
  }
  return { grade, loss, wBefore, wAfter, isBest, move: m, fenAfter, sacrifice, mated, drawn };
}

const plural = (n, a, b, c) => {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? a : d >= 2 && d <= 4 && (h < 12 || h > 14) ? b : c;
};
const inMoves = n => `${n} ${plural(n, 'ход', 'хода', 'ходов')}`;
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' и ' + a.at(-1);
const targets = ps => list(ps.slice(0, 3).map(p => `${ACC[p.type]} ${p.square}`));
const amount = v => v >= 9 ? 'ферзя' : v >= 5 ? 'ладью' : v >= 3 ? 'фигуру' : v === 2 ? 'качество или две пешки' : 'пешку';

/** Чем хорош ход: мат, выигрыш материала, вилка. Возвращает фразу или null. */
function idea(fen, line) {
  const uci = line?.pv[0];
  if (!uci) return null;
  const chess = new Chess(fen);
  const cap = bestCapture(chess);
  const me = chess.turn();
  const m = playUci(chess, uci);
  const san = sanRu(m.san);
  if (chess.isCheckmate()) return { san, kind: 'mate', text: `${san} ставит мат` };
  if (line.mate > 0) return { san, kind: 'mate', text: `${san} ведёт к мату в ${inMoves(line.mate)}` };
  if (m.captured && cap.move?.to === m.to && cap.gain >= 1)
    return { san, kind: 'win', text: `${san} выигрывает ${ACC[m.captured]} на ${m.to}` };
  const hit = attackedBy(chess.fen(), m);
  if (hit.length >= 2) return { san, kind: 'fork', text: `${san} нападает сразу на ${targets(hit)}` };
  const gain = swing(fen, line.pv, me);
  if (gain >= 1) return { san, kind: 'win', text: `${san} в несколько ходов выигрывает ${amount(gain)}` };
  return { san, kind: 'quiet', text: null };
}

/** Объяснение хода обычными словами. */
export function explainMove(ctx, g) {
  const { fen, before, after, opening } = ctx;
  const m = g.move;
  const best = before[0];
  const out = [];
  const chess = new Chess(fen);

  if (g.mated) return 'Мат. Партия окончена.';
  if (g.grade === 'forced') return 'Другого хода по правилам не было.';
  if (g.grade === 'book') return opening ? `Известный ход: ${opening}.` : 'Известный дебютный ход.';

  if (BAD.has(g.grade)) {
    const reply = after[0];
    const r = reply && !g.drawn ? idea(g.fenAfter, reply) : null;
    const want = idea(fen, best);
    if (g.drawn) out.push('Ход приводит к ничьей, хотя позиция позволяла бороться за большее.');
    else if (best?.mate > 0 && !(reply?.mate < 0)) out.push(`Здесь был мат в ${inMoves(best.mate)}: ${want.san}.`);
    else if (r?.kind === 'mate') out.push(`Теперь ${r.text} у соперника.`.replace('ставит мат у соперника', 'ставит мат').replace(' у соперника', ', и защиты нет'));
    else if (r?.text) out.push(`Ответ соперника: ${r.text}.`);

    if (want?.text && best.mate == null) out.push(`Сильнее было иначе: ${want.text}.`);
    else if (want && best.mate == null) {
      const why = !r?.text && principle(chess, m);
      if (why) out.push(why);
      out.push(`Сильнее было ${want.san}${r?.text || why ? '' : `, например ${lineToSan(fen, best.pv, 4)}`}.`);
    }
    return out.join(' ');
  }

  if (g.grade === 'brilliant')
    return `Жертва ${GEN[g.sacrifice.captured]}: соперник может взять на ${g.sacrifice.to}, но тебе это выгодно. Вариант: ${lineToSan(g.fenAfter, after[0]?.pv || [], 5)}.`;

  const mine = idea(fen, { ...(g.isBest ? best : { cp: 0 }), pv: g.isBest ? best.pv : [uciOf(m)] });
  if (g.grade === 'great') return `${mine?.text ? mine.text + '. ' : ''}Единственный по-настоящему сильный ход: остальные заметно хуже.`;
  if (mine?.text) return mine.text + '.';
  const p = praise(chess, m);
  if (p) return p;
  if (g.grade === 'good') return `Нормальный ход. Чуть точнее было ${idea(fen, best)?.san}.`;
  return g.isBest ? 'Движок выбрал бы то же самое.' : 'Почти не уступает лучшему ходу.';
}

function praise(chess, m) {
  if (m.san.startsWith('O-O')) return 'Рокировка: король в безопасности, ладья входит в игру.';
  if (chess.moveNumber() <= 12) {
    const home = m.color === 'w' ? '1' : '8';
    if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === home) return 'Развитие: ещё одна фигура вступает в игру.';
    if (m.piece === 'p' && 'de'.includes(m.to[0]) && '45'.includes(m.to[1])) return 'Пешка занимает центр и открывает дорогу фигурам.';
  }
  return null;
}

function principle(chess, m) {
  if (chess.moveNumber() > 12) return null;
  if (m.piece === 'q' && chess.moveNumber() <= 6) return 'Ферзь вышел рано: на него будут нападать с темпом.';
  if (m.piece === 'k' && !m.san.startsWith('O-O')) return 'Король теряет право на рокировку.';
  if (m.piece === 'n' && 'ah'.includes(m.to[0])) return 'Конь на краю доски контролирует мало полей.';
  if (m.piece === 'p' && 'fgh'.includes(m.to[0])) return 'Ход пешкой ослабляет королевский фланг и не помогает развитию.';
  const home = m.color === 'w' ? '1' : '8';
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] !== home) return 'В дебюте лучше не ходить одной фигурой дважды, пока остальные стоят дома.';
  return null;
}

/** Подсказка в два шага: сначала идея, потом сам ход. */
export function hintText(fen, line) {
  const i = idea(fen, line);
  const chess = new Chess(fen);
  const piece = chess.get(line.pv[0].slice(0, 2));
  const lead = i.kind === 'mate' ? 'Здесь есть форсированный мат.'
    : i.kind === 'win' ? 'Здесь можно выиграть материал.'
    : i.kind === 'fork' ? 'Ищи двойной удар.'
    : 'Тактики нет, улучшай позицию.';
  return `${lead} Посмотри на ${ACC[piece.type]} ${line.pv[0].slice(0, 2)}.`;
}

// Рейтинги Lichess заметно выше, чем на chess.com: внизу шкалы разница около 400, вверху около 150.
// Точки примерно по сводке ChessGoals (опрос игроков, у которых есть рейтинг на обоих сайтах).
const SCALE = [[400, 100], [1000, 600], [1500, 1180], [2000, 1760], [2500, 2340], [3200, 3100]];
/** Перевод рейтинга Lichess в шкалу chess.com (примерно). */
export function toChessCom(r) {
  const k = SCALE.findIndex(([x]) => x > r), i = k < 0 ? SCALE.length - 2 : Math.max(0, k - 1);
  const [[x1, y1], [x2, y2]] = [SCALE[i], SCALE[i + 1]];
  return Math.max(100, Math.round(y1 + (r - x1) * (y2 - y1) / (x2 - x1)));
}

/** Может ли фигура (например 'wn') в принципе пойти с from на to: для премувов, когда позиция ещё изменится. */
export function canReach(piece, from, to) {
  const dx = to.charCodeAt(0) - from.charCodeAt(0), dy = to[1] - from[1];
  const ax = Math.abs(dx), ay = Math.abs(dy), white = piece[0] === 'w';
  if (!ax && !ay) return false;
  switch (piece[1]) {
    case 'n': return ax * ay === 2;
    case 'b': return ax === ay;
    case 'r': return !ax || !ay;
    case 'q': return ax === ay || !ax || !ay;
    case 'k': return Math.max(ax, ay) === 1 || (ax === 2 && !dy && from === (white ? 'e1' : 'e8'));
    case 'p': {
      const fwd = white ? dy : -dy, home = from[1] === (white ? '2' : '7');
      return (!ax && (fwd === 1 || (fwd === 2 && home))) || (ax === 1 && fwd === 1);
    }
  }
  return false;
}
