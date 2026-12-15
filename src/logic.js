// Шахматная логика без привязки к интерфейсу: оценка ходов и объяснения.
import { Chess } from 'chess.js';
import { T, lang } from './i18n.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const ACC_RU = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };
const GEN_RU = { p: 'пешки', n: 'коня', b: 'слона', r: 'ладьи', q: 'ферзя', k: 'короля' };
const EN = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
// Названия фигур в нужном падеже: на английском падежей нет, добавляем артикль
const ACC = new Proxy({}, { get: (_, t) => T(ACC_RU[t], 'the ' + EN[t]) });
const GEN = new Proxy({}, { get: (_, t) => T(GEN_RU[t], EN[t]) });
const RU = { K: 'Кр', Q: 'Ф', R: 'Л', B: 'С', N: 'К' };

const grade = (sign, ru, ruMany, en, enMany) => ({ sign, get name() { return T(ru, en); }, get many() { return T(ruMany, enMany); } });
export const GRADES = {
  brilliant:  grade('!!', 'Бриллиант', 'Бриллианты', 'Brilliant', 'Brilliant'),
  great:      grade('!', 'Сильный ход', 'Сильные', 'Great move', 'Great'),
  best:       grade('★', 'Лучший ход', 'Лучшие', 'Best move', 'Best'),
  excellent:  grade('✓', 'Отлично', 'Отличные', 'Excellent', 'Excellent'),
  good:       grade('·', 'Хорошо', 'Хорошие', 'Good', 'Good'),
  book:       grade('≡', 'Теория', 'Теория', 'Book', 'Book'),
  forced:     grade('→', 'Вынужденно', 'Вынужденные', 'Forced', 'Forced'),
  inaccuracy: grade('?!', 'Неточность', 'Неточности', 'Inaccuracy', 'Inaccuracies'),
  mistake:    grade('?', 'Ошибка', 'Ошибки', 'Mistake', 'Mistakes'),
  miss:       grade('✕', 'Упущено', 'Упущено', 'Miss', 'Misses'),
  blunder:    grade('??', 'Бландер', 'Бландеры', 'Blunder', 'Blunders'),
};
export const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);

/** Запись хода на языке интерфейса: по-русски фигуры обозначаются Кр, Ф, Л, С, К. */
export const sanRu = san => lang === 'en' ? san : san.replace(/[KQRBN]/g, c => RU[c]);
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
const inMoves = n => T(`${n} ${plural(n, 'ход', 'хода', 'ходов')}`, `${n}`);
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + T(' и ', ' and ') + a.at(-1);
const targets = ps => list(ps.slice(0, 3).map(p => T(`${ACC[p.type]} ${p.square}`, `the ${EN[p.type]} on ${p.square}`)));
const amount = v => v >= 9 ? T('ферзя', 'a queen') : v >= 5 ? T('ладью', 'a rook') : v >= 3 ? T('фигуру', 'a piece') : v === 2 ? T('качество или две пешки', 'the exchange or two pawns') : T('пешку', 'a pawn');

/** Чем хорош ход: мат, выигрыш материала, вилка. Возвращает фразу или null. */
function idea(fen, line) {
  const uci = line?.pv[0];
  if (!uci) return null;
  const chess = new Chess(fen);
  const cap = bestCapture(chess);
  const me = chess.turn();
  const m = playUci(chess, uci);
  const san = sanRu(m.san);
  if (chess.isCheckmate()) return { san, kind: 'mate', text: T(`${san} ставит мат`, `${san} is checkmate`) };
  if (line.mate > 0) return { san, kind: 'mate', text: T(`${san} ведёт к мату в ${inMoves(line.mate)}`, `${san} leads to mate in ${line.mate}`) };
  if (m.captured && cap.move?.to === m.to && cap.gain >= 1)
    return { san, kind: 'win', text: T(`${san} выигрывает ${ACC[m.captured]} на ${m.to}`, `${san} wins the ${EN[m.captured]} on ${m.to}`) };
  const hit = attackedBy(chess.fen(), m);
  if (hit.length >= 2) return { san, kind: 'fork', text: T(`${san} нападает сразу на ${targets(hit)}`, `${san} attacks ${targets(hit)} at once`) };
  const gain = swing(fen, line.pv, me);
  if (gain >= 1) return { san, kind: 'win', text: T(`${san} в несколько ходов выигрывает ${amount(gain)}`, `${san} wins ${amount(gain)} within a few moves`) };
  return { san, kind: 'quiet', text: null };
}

/** Объяснение хода обычными словами. */
export function explainMove(ctx, g) {
  const { fen, before, after, opening } = ctx;
  const m = g.move;
  const best = before[0];
  const out = [];
  const chess = new Chess(fen);

  if (g.mated) return T('Мат. Партия окончена.', 'Checkmate. The game is over.');
  if (g.grade === 'forced') return T('Другого хода по правилам не было.', 'This was the only legal move.');
  if (g.grade === 'book') return opening ? T(`Известный ход: ${opening}.`, `Book move: ${opening}.`) : T('Известный дебютный ход.', 'A known opening move.');

  if (BAD.has(g.grade)) {
    const reply = after[0];
    const r = reply && !g.drawn ? idea(g.fenAfter, reply) : null;
    const want = idea(fen, best);
    if (g.drawn) out.push(T('Ход приводит к ничьей, хотя позиция позволяла бороться за большее.', 'This move allows a draw, though the position offered more.'));
    else if (best?.mate > 0 && !(reply?.mate < 0)) out.push(T(`Здесь был мат в ${inMoves(best.mate)}: ${want.san}.`, `There was mate in ${best.mate} here: ${want.san}.`));
    else if (r?.kind === 'mate') out.push(T(`Теперь ${r.text} у соперника.`.replace('ставит мат у соперника', 'ставит мат').replace(' у соперника', ', и защиты нет'),
      r.text.endsWith('checkmate') ? `Now the opponent has ${r.text.replace(' is checkmate', '')}, checkmate.` : `Now the opponent has ${r.text.replace(' leads to', ', which leads to')}, and there is no defence.`));
    else if (r?.text) out.push(T(`Ответ соперника: ${r.text}.`, `The opponent replies: ${r.text}.`));

    if (want?.text && best.mate == null) out.push(T(`Сильнее было иначе: ${want.text}.`, `Stronger was: ${want.text}.`));
    else if (want && best.mate == null) {
      const why = !r?.text && principle(chess, m);
      if (why) out.push(why);
      out.push(T(`Сильнее было ${want.san}`, `Stronger was ${want.san}`) + (r?.text || why ? '' : T(`, например ${lineToSan(fen, best.pv, 4)}`, `, for example ${lineToSan(fen, best.pv, 4)}`)) + '.');
    }
    return out.join(' ');
  }

  if (g.grade === 'brilliant')
    return T(`Жертва ${GEN[g.sacrifice.captured]}: соперник может взять на ${g.sacrifice.to}, но тебе это выгодно. Вариант: ${lineToSan(g.fenAfter, after[0]?.pv || [], 5)}.`,
      `A ${GEN[g.sacrifice.captured]} sacrifice: the opponent can take on ${g.sacrifice.to}, but it works in your favour. Line: ${lineToSan(g.fenAfter, after[0]?.pv || [], 5)}.`);

  const mine = idea(fen, { ...(g.isBest ? best : { cp: 0 }), pv: g.isBest ? best.pv : [uciOf(m)] });
  if (g.grade === 'great') return `${mine?.text ? mine.text + '. ' : ''}${T('Единственный по-настоящему сильный ход: остальные заметно хуже.', 'The only really strong move: everything else is clearly worse.')}`;
  if (mine?.text) return mine.text + '.';
  const p = praise(chess, m);
  if (p) return p;
  if (g.grade === 'good') return T(`Нормальный ход. Чуть точнее было ${idea(fen, best)?.san}.`, `A decent move. Slightly more precise was ${idea(fen, best)?.san}.`);
  return g.isBest ? T('Движок выбрал бы то же самое.', 'The engine would play the same.') : T('Почти не уступает лучшему ходу.', 'Nearly as good as the best move.');
}

function praise(chess, m) {
  if (m.san.startsWith('O-O')) return T('Рокировка: король в безопасности, ладья входит в игру.', 'Castling: the king is safe and the rook joins the game.');
  if (chess.moveNumber() <= 12) {
    const home = m.color === 'w' ? '1' : '8';
    if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === home) return T('Развитие: ещё одна фигура вступает в игру.', 'Development: one more piece joins the game.');
    if (m.piece === 'p' && 'de'.includes(m.to[0]) && '45'.includes(m.to[1])) return T('Пешка занимает центр и открывает дорогу фигурам.', 'The pawn takes the centre and opens lines for the pieces.');
  }
  return null;
}

function principle(chess, m) {
  if (chess.moveNumber() > 12) return null;
  if (m.piece === 'q' && chess.moveNumber() <= 6) return T('Ферзь вышел рано: на него будут нападать с темпом.', 'The queen came out early and will be attacked with tempo.');
  if (m.piece === 'k' && !m.san.startsWith('O-O')) return T('Король теряет право на рокировку.', 'The king loses the right to castle.');
  if (m.piece === 'n' && 'ah'.includes(m.to[0])) return T('Конь на краю доски контролирует мало полей.', 'A knight on the rim controls few squares.');
  if (m.piece === 'p' && 'fgh'.includes(m.to[0])) return T('Ход пешкой ослабляет королевский фланг и не помогает развитию.', 'This pawn move weakens the kingside and does not help development.');
  const home = m.color === 'w' ? '1' : '8';
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] !== home) return T('В дебюте лучше не ходить одной фигурой дважды, пока остальные стоят дома.', 'In the opening, avoid moving the same piece twice while others are still at home.');
  return null;
}

/** Подсказка в два шага: сначала идея, потом сам ход. */
export function hintText(fen, line) {
  const i = idea(fen, line);
  const chess = new Chess(fen);
  const piece = chess.get(line.pv[0].slice(0, 2));
  const lead = i.kind === 'mate' ? T('Здесь есть форсированный мат.', 'There is a forced mate here.')
    : i.kind === 'win' ? T('Здесь можно выиграть материал.', 'You can win material here.')
    : i.kind === 'fork' ? T('Ищи двойной удар.', 'Look for a double attack.')
    : T('Тактики нет, улучшай позицию.', 'No tactics here, improve your position.');
  return lead + T(` Посмотри на ${ACC[piece.type]} ${line.pv[0].slice(0, 2)}.`, ` Look at the ${EN[piece.type]} on ${line.pv[0].slice(0, 2)}.`);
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
