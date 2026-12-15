import { Chess } from 'chess.js';
import { Board } from './board.js';
import { engine } from './engine.js';
import { store, save } from './store.js';
import { $, esc, actions, wait } from './ui.js';
import { GRADES, BAD, gradeMove, explainMove, hintText, epd, uciOf, sanRu, playUci, winPct } from './logic.js';
import { THEMES } from './puzzles.js';
import { loadOpenings, reviewGame } from './review.js';

// Слабые уровни выбирают ход случайно среди нескольких вариантов:
// noise - разброс в сантипешках, random - доля совсем случайных ходов.
const LEVELS = [
  { name: 'Первые шаги', about: 'около 400', noise: 350, random: 0.3 },
  { name: 'Новичок', about: 'около 700', noise: 200, random: 0.14 },
  { name: 'Любитель', about: 'около 1000', noise: 110, random: 0.05 },
  { name: 'Уверенный', about: 'около 1400', elo: 1400 },
  { name: 'Клубный игрок', about: 'около 1800', elo: 1800 },
  { name: 'Мастер', about: 'около 2300', elo: 2300 },
  { name: 'Без поблажек', about: 'полная сила' },
];
const opening = (name, color, moves) => ({ name, color, moves: moves.split(' ') });
export const STARTS = {
  normal: { name: 'Обычная партия' },
  italian: opening('Итальянская партия', 'w', 'e4 e5 Nf3 Nc6 Bc4'),
  spanish: opening('Испанская партия', 'w', 'e4 e5 Nf3 Nc6 Bb5'),
  scotch: opening('Шотландская партия', 'w', 'e4 e5 Nf3 Nc6 d4'),
  kingsgambit: opening('Королевский гамбит', 'w', 'e4 e5 f4'),
  queens: opening('Ферзевый гамбит', 'w', 'd4 d5 c4'),
  london: opening('Лондонская система', 'w', 'd4 d5 Bf4'),
  sicilian: opening('Сицилианская защита', 'b', 'e4 c5'),
  french: opening('Французская защита', 'b', 'e4 e6'),
  caro: opening('Защита Каро-Канн', 'b', 'e4 c6'),
  scandi: opening('Скандинавская защита', 'b', 'e4 d5'),
  kingsindian: opening('Староиндийская защита', 'b', 'd4 Nf6 c4 g6'),
  qmate: { name: 'Мат ферзём', color: 'w', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', goal: 'win', tip: 'Отрезай короля ферзём и подводи своего короля. Следи, чтобы не вышел пат.' },
  rmate: { name: 'Мат ладьёй', color: 'w', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'win', tip: 'Ладья отрезает короля по линии, а твой король встаёт напротив и вытесняет его к краю.' },
  bbmate: { name: 'Мат двумя слонами', color: 'w', fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', goal: 'win', tip: 'Слоны рядом строят стену из диагоналей. Загоняй короля в угол.' },
  opposition: { name: 'Король и пешка', color: 'w', fen: '8/8/8/4k3/8/4K3/4P3/8 b - - 0 1', goal: 'win', tip: 'Веди короля впереди пешки и занимай оппозицию: короли друг напротив друга, ход соперника.' },
  lucena: { name: 'Позиция Лусены', color: 'w', fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', goal: 'win', tip: 'Построй мост: поставь ладью на четвёртую горизонталь, чтобы закрыть короля от шахов.' },
  philidor: { name: 'Позиция Филидора', color: 'b', fen: '4k3/7R/8/3KP3/8/8/8/1r6 b - - 0 1', goal: 'draw', tip: 'Держи ладью на шестой горизонтали. Как только пешка пойдёт туда, уводи ладью назад и давай шахи с тыла.' },
};
const GROUPS = { Дебюты: k => STARTS[k].moves, Окончания: k => STARTS[k].fen };

/** Ход соперника нужной силы. */
async function botMove(fen, level, signal) {
  const L = LEVELS[level];
  if (!L.noise) return (await engine.analyse(fen, { depth: 14, movetime: 700, elo: L.elo, signal })).bestmove;
  const legal = new Chess(fen).moves({ verbose: true });
  if (Math.random() < L.random) return uciOf(legal[Math.floor(Math.random() * legal.length)]);
  const lines = await engine.analyse(fen, { depth: 8, lines: Math.min(8, legal.length), signal });
  const cp = l => l.mate != null ? Math.sign(l.mate) * 2000 : l.cp;
  const weights = lines.map(l => Math.exp((cp(l) - cp(lines[0])) / L.noise));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  return (lines.find((_, i) => (r -= weights[i]) <= 0) ?? lines[0]).pv[0];
}

/** Темы, в которых игрок ошибается чаще всего. */
function weakSpots() {
  return Object.entries(store.themes)
    .filter(([t, [, n]]) => THEMES[t] && n >= 4)
    .map(([t, [ok, n]]) => ({ t, rate: ok / n }))
    .filter(x => x.rate < 0.75)
    .sort((a, b) => a.rate - b.rate)
    .slice(0, 3);
}

export function coach(app, signal) {
  const opts = store.coach, weak = weakSpots();
  app.innerHTML = `
    <section class="choose">
      <h1>Сыграй, а тренер объяснит каждый ход</h1>
      <form id="setup">
        <fieldset><legend>Соперник</legend><div class="levels">${LEVELS.map((l, i) =>
          `<label><input type="radio" name="level" value="${i}" ${i === opts.level ? 'checked' : ''}><span><b>${l.name}</b>${l.about}</span></label>`).join('')}</div></fieldset>
        <div class="row">
          <label class="field grow">Что тренируем<select name="start"><option value="normal">Обычная партия</option>${Object.entries(GROUPS).map(([g, f]) =>
            `<optgroup label="${g}">${Object.keys(STARTS).filter(f).map(k => `<option value="${k}">${STARTS[k].name}</option>`).join('')}</optgroup>`).join('')}</select></label>
          <label class="field" id="colorField">Цвет<select name="color"><option value="w">Белые</option><option value="b">Чёрные</option><option value="r">Случайный</option></select></label>
          <label class="field">Комментарии<select name="talk"><option value="all">К каждому ходу</option><option value="bad">Только к ошибкам</option></select></label>
        </div>
        <p class="note" id="tip"></p>
        <button class="main">Начать</button>
      </form>
      <h2>Что подтянуть</h2>
      ${weak.length
        ? `<p>По твоим пазлам чаще всего не получается вот это:</p><ul class="weak">${weak.map(w => `<li><a href="#puzzles?theme=${w.t}">${THEMES[w.t]}</a><span>${Math.round(w.rate * 100)}% верно</span></li>`).join('')}</ul>`
        : '<p>Реши десяток-другой <a href="#puzzles">пазлов</a>, и тренер покажет темы, в которых ты ошибаешься чаще всего.</p>'}
      ${store.mistakes.length ? `<p><a href="#puzzles?mode=mine">Ошибки из твоих партий</a>: ${store.mistakes.length}</p>` : ''}
    </section>`;
  const form = $('#setup');
  form.start.value = STARTS[opts.start] ? opts.start : 'normal';
  form.color.value = opts.color;
  form.talk.value = opts.talk;
  const sync = () => {
    const s = STARTS[form.start.value];
    $('#colorField').hidden = !!s.color;
    $('#tip').textContent = s.tip || (s.color ? `Играешь ${s.color === 'w' ? 'белыми' : 'чёрными'}.` : '');
  };
  form.addEventListener('change', sync);
  sync();
  form.addEventListener('submit', e => {
    e.preventDefault();
    Object.assign(opts, { level: Number(form.level.value), start: form.start.value, color: form.color.value, talk: form.talk.value });
    save();
    play(app, signal, { ...opts });
  });
}

async function play(app, outer, opts) {
  const run = new AbortController(), signal = run.signal;
  outer.addEventListener('abort', () => run.abort(), { once: true });
  const start = STARTS[opts.start], level = LEVELS[opts.level];
  const me = start.color || (opts.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : opts.color);
  const chess = new Chess(start.fen);
  start.moves?.forEach(m => chess.move(m));
  const base = chess.history().length;
  const grades = new Map();
  // token меняется при каждом ходе, возврате и остановке: ответы движка для старой позиции отбрасываются
  let before = null, hints = 0, over = false, token = 0, prevLoss = 0;

  app.innerHTML = `
    <div class="stage"><div id="board"></div></div>
    <section class="panel">
      <p class="vs">${level.name}, ${level.about}. ${start.name}.</p>
      <div id="status" class="status" aria-live="polite"></div>
      <div class="row"><button data-do="hint" id="hint">Подсказка</button><button data-do="undo" id="undo">Вернуть ход</button><button data-do="flip">Перевернуть</button></div>
      <ol id="moves" class="moves"></ol>
      <div class="row" id="end"></div>
    </section>`;
  const board = new Board($('#board'), { fen: chess.fen(), orientation: me });
  signal.addEventListener('abort', () => board.destroy());
  const book = await loadOpenings();
  if (signal.aborted) return;

  const say = (title, text = '', grade) => {
    $('#status').innerHTML = `<h1>${grade ? `<span class="chip g-${grade}">${GRADES[grade].sign}</span>` : ''}${esc(title)}</h1>${text ? `<p>${esc(text)}</p>` : ''}`;
  };
  const stale = t => signal.aborted || t !== token;
  const guard = p => p.catch(e => {
    if (e.name === 'AbortError' || signal.aborted) return;
    say('Движок остановился', `${e.message}. Обнови страницу и попробуй ещё раз.`);
  });
  const last = () => chess.history({ verbose: true }).at(-1);

  function drawMoves() {
    const rows = [], all = chess.history({ verbose: true });
    all.forEach((m, i) => {
      if (m.color === 'w' || !rows.length) rows.push({ no: new Chess(m.before).moveNumber(), cells: m.color === 'b' ? ['<span>…</span>'] : [] });
      const g = grades.get(i);
      rows.at(-1).cells.push(`<span>${esc(sanRu(m.san))}${g ? `<span class="chip g-${g}" title="${GRADES[g].name}">${GRADES[g].sign}</span>` : ''}</span>`);
    });
    $('#moves').innerHTML = rows.map(r => `<li><span class="no">${r.no}.</span>${r.cells.join('')}</li>`).join('');
    $('#moves').scrollTop = 1e6;
    $('#undo').disabled = !all.slice(base).some(m => m.color === me);
  }
  function drawEnd() {
    $('#hint').disabled = over;
    $('#end').innerHTML = over
      ? `${chess.history().length ? '<button class="main" data-do="review">Разобрать партию</button>' : ''}<button data-do="again">Ещё раз</button><button data-do="menu">Другие настройки</button>`
      : '<button data-do="stop">Закончить</button>';
  }

  function finished() {
    if (!chess.isGameOver()) return false;
    over = true;
    board.cancelPremoves();
    board.lock();
    const mate = chess.isCheckmate(), won = mate && chess.turn() !== me;
    const goalMet = won || (start.goal === 'draw' && !mate);
    say(won ? 'Мат! Победа за тобой' : mate ? 'Мат, победил соперник' : chess.isStalemate() ? 'Пат, ничья' : 'Ничья',
      start.goal ? (goalMet ? 'Упражнение выполнено.' : 'Цель упражнения не достигнута. Попробуй ещё раз.') : 'Разбери партию, чтобы увидеть переломные моменты.');
    drawEnd();
    return true;
  }

  /** Ход игрока: движок заранее считает лучшие ходы для подсказок и оценки. */
  function myTurn() {
    hints = 0;
    before = engine.analyse(chess.fen(), { depth: 16, movetime: 1200, lines: 2, signal });
    before.catch(() => {});
    $('#hint').disabled = false;
    board.input(chess, me, mv => guard(onMove(mv)));
  }

  async function onMove(mv) {
    const t = ++token, fen = chess.fen(), prevTo = last()?.to;
    const m = chess.move(mv);
    board.show(chess, { last: m, animated: false });
    drawMoves();
    $('#hint').disabled = true;
    if (!chess.isGameOver()) board.premove(me);
    const lines = await before;
    const after = chess.isGameOver() ? [] : await engine.analyse(chess.fen(), { depth: 16, movetime: 1200, signal });
    if (stale(t)) return;

    const named = book[epd(chess.fen())];
    const ctx = { fen, uci: uciOf(m), before: lines, after, book: !start.fen && !!named, opening: named?.[1], prevLoss, prevTo };
    const g = gradeMove(ctx);
    grades.set(chess.history().length - 1, g.grade);
    drawMoves();
    board.setBadge(m.to, g.grade);
    if (finished()) return;
    const bad = BAD.has(g.grade);
    if (opts.talk === 'all' || bad) say(`${sanRu(m.san)}: ${GRADES[g.grade].name.toLowerCase()}`, explainMove(ctx, g) + (g.loss >= 10 ? ' Можешь вернуть ход и попробовать иначе.' : ''), g.grade);
    else say('Соперник думает');
    await wait(bad ? 1400 : 600, signal);
    if (!stale(t)) await reply(t, after);
  }

  async function reply(t, seen) {
    board.premove(me);
    const uci = await botMove(chess.fen(), opts.level, signal);
    if (stale(t)) return;
    const m = playUci(chess, uci);
    board.show(chess, { last: m });
    drawMoves();
    if (finished()) return;
    if (!$('#status .chip')) say('Твой ход', start.tip || '');
    myTurn();
    const now = await before;
    if (stale(t)) return;
    prevLoss = seen?.[0] ? Math.max(0, winPct(seen[0]) + winPct(now[0]) - 100) : 0;
    if (prevLoss >= 15 && !hints) $('#status').insertAdjacentHTML('beforeend', `<p><b>Соперник ошибся ходом ${esc(sanRu(m.san))}.</b> Найди, как этим воспользоваться.</p>`);
  }

  const restart = fn => { run.abort(); app.innerHTML = ''; fn(); };
  actions(app, {
    flip: () => board.flip(),
    hint: () => guard((async () => {
      if (over || chess.turn() !== me) return;
      const t = token, lines = await before;
      if (stale(t) || !lines[0]) return;
      hints++;
      if (hints === 1) {
        board.hint(lines[0].pv[0].slice(0, 2));
        say('Подсказка', `${hintText(chess.fen(), lines[0])} Нажми ещё раз, чтобы увидеть ход.`);
      } else {
        board.arrow(lines[0].pv[0]);
        say('Подсказка', 'Сильнейший ход показан стрелкой.');
      }
    })()),
    undo: () => {
      const t = ++token;
      over = false;
      prevLoss = 0;
      board.cancelPremoves();
      board.lock();
      do { chess.undo(); grades.delete(chess.history().length); } while (chess.turn() !== me && chess.history().length > base);
      board.show(chess, { last: last() });
      drawMoves();
      drawEnd();
      say('Ход возвращён', 'Попробуй найти что-то получше.');
      if (chess.turn() === me) myTurn(); else guard(reply(t));
    },
    stop: () => { token++; over = true; board.cancelPremoves(); board.lock(); say('Партия остановлена', 'Разбери её или начни новую.'); drawEnd(); },
    review: () => {
      chess.setHeader('White', me === 'w' ? 'Ты' : level.name);
      chess.setHeader('Black', me === 'b' ? 'Ты' : level.name);
      reviewGame({ pgn: chess.pgn(), me });
    },
    again: () => restart(() => play(app, outer, opts)),
    menu: () => restart(() => coach(app, outer)),
  }, signal);

  drawMoves();
  drawEnd();
  if (chess.turn() === me) {
    say('Твой ход', start.tip || (start.moves ? `${start.name}: продолжай развивать фигуры.` : 'Займи центр и выводи фигуры.'));
    myTurn();
  } else {
    say('Соперник думает');
    guard(reply(token));
  }
}
