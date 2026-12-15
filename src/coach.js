import { Chess } from 'chess.js';
import { Board } from './board.js';
import { engine } from './engine.js';
import { store, save } from './store.js';
import { $, esc, actions, wait } from './ui.js';
import { GRADES, BAD, gradeMove, explainMove, hintText, epd, uciOf, sanRu, playUci, winPct } from './logic.js';
import { THEMES } from './puzzles.js';
import { loadOpenings, reviewGame } from './review.js';
import { openingRu } from './openings.js';
import { T } from './i18n.js';

// Слабые уровни выбирают ход случайно среди нескольких вариантов:
// noise - разброс в сантипешках, random - доля совсем случайных ходов.
// Название и подпись меняются вместе с языком
const level = (ru, en, about, extra) => ({ get name() { return T(ru, en); }, get about() { return about ? T(`около ${about}`, `about ${about}`) : T('полная сила', 'full strength'); }, ...extra });
const LEVELS = [
  level('Первые шаги', 'First steps', 400, { noise: 350, random: 0.3 }),
  level('Новичок', 'Beginner', 700, { noise: 200, random: 0.14 }),
  level('Любитель', 'Casual', 1000, { noise: 110, random: 0.05 }),
  level('Уверенный', 'Intermediate', 1400, { elo: 1400 }),
  level('Клубный игрок', 'Club player', 1800, { elo: 1800 }),
  level('Мастер', 'Master', 2300, { elo: 2300 }),
  level('Без поблажек', 'No mercy', 0, {}),
];
const opening = (ru, en, color, moves) => ({ get name() { return T(ru, en); }, color, moves: moves.split(' ') });
const ending = (ru, en, color, fen, goal, tipRu, tipEn) => ({ get name() { return T(ru, en); }, get tip() { return T(tipRu, tipEn); }, color, fen, goal });
export const STARTS = {
  normal: { get name() { return T('Обычная партия', 'Normal game'); } },
  italian: opening('Итальянская партия', 'Italian Game', 'w', 'e4 e5 Nf3 Nc6 Bc4'),
  spanish: opening('Испанская партия', 'Ruy Lopez', 'w', 'e4 e5 Nf3 Nc6 Bb5'),
  scotch: opening('Шотландская партия', 'Scotch Game', 'w', 'e4 e5 Nf3 Nc6 d4'),
  kingsgambit: opening('Королевский гамбит', "King's Gambit", 'w', 'e4 e5 f4'),
  queens: opening('Ферзевый гамбит', "Queen's Gambit", 'w', 'd4 d5 c4'),
  london: opening('Лондонская система', 'London System', 'w', 'd4 d5 Bf4'),
  sicilian: opening('Сицилианская защита', 'Sicilian Defense', 'b', 'e4 c5'),
  french: opening('Французская защита', 'French Defense', 'b', 'e4 e6'),
  caro: opening('Защита Каро-Канн', 'Caro-Kann Defense', 'b', 'e4 c6'),
  scandi: opening('Скандинавская защита', 'Scandinavian Defense', 'b', 'e4 d5'),
  kingsindian: opening('Староиндийская защита', "King's Indian Defense", 'b', 'd4 Nf6 c4 g6'),
  qmate: ending('Мат ферзём', 'Queen mate', 'w', '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', 'win', 'Отрезай короля ферзём и подводи своего короля. Следи, чтобы не вышел пат.', 'Box the king in with the queen and bring your own king closer. Watch out for stalemate.'),
  rmate: ending('Мат ладьёй', 'Rook mate', 'w', '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', 'win', 'Ладья отрезает короля по линии, а твой король встаёт напротив и вытесняет его к краю.', 'The rook cuts the king off along a line, while your king stands opposite and pushes it to the edge.'),
  bbmate: ending('Мат двумя слонами', 'Two bishops mate', 'w', '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', 'win', 'Слоны рядом строят стену из диагоналей. Загоняй короля в угол.', 'Side by side, the bishops build a wall of diagonals. Drive the king into a corner.'),
  opposition: ending('Король и пешка', 'King and pawn', 'w', '8/8/8/4k3/8/4K3/4P3/8 b - - 0 1', 'win', 'Веди короля впереди пешки и занимай оппозицию: короли друг напротив друга, ход соперника.', 'Lead with the king in front of the pawn and take the opposition: kings face each other with the opponent to move.'),
  lucena: ending('Позиция Лусены', 'Lucena position', 'w', '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', 'win', 'Построй мост: поставь ладью на четвёртую горизонталь, чтобы закрыть короля от шахов.', 'Build a bridge: put the rook on the fourth rank to shield your king from checks.'),
  philidor: ending('Позиция Филидора', 'Philidor position', 'b', '4k3/7R/8/3KP3/8/8/8/1r6 b - - 0 1', 'draw', 'Держи ладью на шестой горизонтали. Как только пешка пойдёт туда, уводи ладью назад и давай шахи с тыла.', 'Keep your rook on the sixth rank. As soon as the pawn steps there, drop the rook back and check from behind.'),
};
const GROUPS = [[['Дебюты', 'Openings'], k => STARTS[k].moves], [['Окончания', 'Endgames'], k => STARTS[k].fen]];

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
  if (store.game) return play(app, signal, store.game.opts, store.game);
  const opts = store.coach, weak = weakSpots();
  app.innerHTML = `
    <section class="choose">
      <h1>${T('Сыграй, а тренер объяснит каждый ход', 'Play, and the coach explains every move')}</h1>
      <form id="setup">
        <fieldset><legend>${T('Соперник', 'Opponent')}</legend><div class="levels">${LEVELS.map((l, i) =>
          `<label><input type="radio" name="level" value="${i}" ${i === opts.level ? 'checked' : ''}><span><b>${l.name}</b>${l.about}</span></label>`).join('')}</div></fieldset>
        <div class="row">
          <label class="field grow">${T('Что тренируем', 'What to practise')}<select name="start"><option value="normal">${STARTS.normal.name}</option>${GROUPS.map(([g, f]) =>
            `<optgroup label="${T(...g)}">${Object.keys(STARTS).filter(f).map(k => `<option value="${k}">${STARTS[k].name}</option>`).join('')}</optgroup>`).join('')}</select></label>
          <label class="field" id="colorField">${T('Цвет', 'Colour')}<select name="color"><option value="w">${T('Белые', 'White')}</option><option value="b">${T('Чёрные', 'Black')}</option><option value="r">${T('Случайный', 'Random')}</option></select></label>
          <label class="field">${T('Комментарии', 'Comments')}<select name="talk"><option value="all">${T('К каждому ходу', 'Every move')}</option><option value="bad">${T('Только к ошибкам', 'Mistakes only')}</option></select></label>
        </div>
        <p class="note" id="tip"></p>
        <button class="main">${T('Начать', 'Start')}</button>
      </form>
      <h2>${T('Что подтянуть', 'What to work on')}</h2>
      ${weak.length
        ? `<p>${T('По твоим пазлам чаще всего не получается вот это:', 'Your puzzles show these themes go wrong most often:')}</p><ul class="weak">${weak.map(w => `<li><a href="#puzzles?theme=${w.t}">${THEMES[w.t]}</a><span>${Math.round(w.rate * 100)}% ${T('верно', 'correct')}</span></li>`).join('')}</ul>`
        : T('<p>Реши десяток-другой <a href="#puzzles">пазлов</a>, и тренер покажет темы, в которых ты ошибаешься чаще всего.</p>', '<p>Solve a dozen or two <a href="#puzzles">puzzles</a> and the coach will show the themes you miss most often.</p>')}
      ${store.mistakes.length ? `<p><a href="#puzzles?mode=mine">${T('Ошибки из твоих партий', 'Mistakes from your games')}</a>: ${store.mistakes.length}</p>` : ''}
    </section>`;
  const form = $('#setup');
  form.start.value = STARTS[opts.start] ? opts.start : 'normal';
  form.color.value = opts.color;
  form.talk.value = opts.talk;
  const sync = () => {
    const s = STARTS[form.start.value];
    $('#colorField').hidden = !!s.color;
    $('#tip').textContent = s.tip || (s.color ? (s.color === 'w' ? T('Играешь белыми.', 'You play White.') : T('Играешь чёрными.', 'You play Black.')) : '');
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

/** Партия с тренером. saved - сохранённая незаконченная партия, она продолжается с того же места. */
async function play(app, outer, opts, saved = null) {
  const run = new AbortController(), signal = run.signal;
  outer.addEventListener('abort', () => run.abort(), { once: true });
  const start = STARTS[opts.start], level = LEVELS[opts.level];
  const me = saved?.me || start.color || (opts.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : opts.color);
  const chess = new Chess(start.fen);
  start.moves?.forEach(m => chess.move(m));
  const base = chess.history().length;
  const grades = new Map();
  if (saved) {
    try { saved.moves.forEach(u => playUci(chess, u)); saved.grades.forEach(([i, g]) => grades.set(i, g)); }
    catch { store.game = null; save(); return coach(app, outer); }
  }
  // token меняется при каждом ходе, возврате и остановке: ответы движка для старой позиции отбрасываются
  // view - номер просматриваемого полухода, null - текущая позиция; waiting - ждём хода игрока
  let before = null, hints = 0, over = false, token = 0, prevLoss = 0, view = null, waiting = false;
  /** Незаконченная партия сохраняется после каждого хода и переживает перезагрузку страницы. */
  const persist = () => {
    store.game = over ? null : { opts, me, moves: chess.history({ verbose: true }).slice(base).map(uciOf), grades: [...grades] };
    save();
  };

  app.innerHTML = `
    <div class="stage"><div id="board"></div></div>
    <section class="panel">
      <p class="vs">${level.name}, ${level.about}. ${start.name}.</p>
      <div id="status" class="status" aria-live="polite"></div>
      <div class="row"><button data-do="hint" id="hint">${T('Подсказка', 'Hint')}</button><button data-do="undo" id="undo">${T('Вернуть ход', 'Take back')}</button><button data-do="flip">${T('Перевернуть', 'Flip')}</button></div>
      <div class="row nav">
        <button data-do="first" aria-label="${T('В начало', 'To start')}">«</button>
        <button data-do="prev" aria-label="${T('Предыдущий ход', 'Previous move')}">‹</button>
        <button data-do="next" aria-label="${T('Следующий ход', 'Next move')}">›</button>
        <button data-do="live" aria-label="${T('К текущей позиции', 'To current position')}">»</button>
      </div>
      <p id="viewing" class="note" hidden></p>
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
    say(T('Движок остановился', 'The engine stopped'), `${e.message}. ${T('Обнови страницу и попробуй ещё раз.', 'Reload the page and try again.')}`);
  });
  const last = () => chess.history({ verbose: true }).at(-1);

  function drawMoves() {
    const rows = [], all = chess.history({ verbose: true });
    all.forEach((m, i) => {
      if (m.color === 'w' || !rows.length) rows.push({ no: new Chess(m.before).moveNumber(), cells: m.color === 'b' ? ['<span>…</span>'] : [] });
      const g = grades.get(i);
      rows.at(-1).cells.push(`<button data-do="ply" data-i="${i + 1}"${(view ?? all.length) === i + 1 ? ' aria-current="true"' : ''}>${esc(sanRu(m.san))}${g ? `<span class="chip g-${g}" title="${GRADES[g].name}">${GRADES[g].sign}</span>` : ''}</button>`);
    });
    $('#moves').innerHTML = rows.map(r => `<li><span class="no">${r.no}.</span>${r.cells.join('')}</li>`).join('');
    const cur = $('#moves [aria-current]'), box = $('#moves');
    box.scrollTop = view == null || !cur ? 1e6 : cur.offsetTop - box.clientHeight / 2;
    $('#undo').disabled = !all.slice(base).some(m => m.color === me);
    const n = all.length, at = view ?? n;
    app.querySelector('[data-do=first]').disabled = app.querySelector('[data-do=prev]').disabled = at === 0;
    app.querySelector('[data-do=next]').disabled = app.querySelector('[data-do=live]').disabled = view == null;
    $('#viewing').hidden = view == null;
    $('#viewing').innerHTML = view == null ? '' : T('Ты смотришь прошлый ход. Нажми », чтобы вернуться к игре.', 'You are looking at an earlier move. Press » to return to the game.');
    persist();
  }

  /** Показать позицию после k полуходов. Пока смотришь прошлое, ходить нельзя. */
  function look(k) {
    const all = chess.history({ verbose: true });
    k = Math.max(0, Math.min(all.length, k));
    if (k === all.length) return live();
    view = k;
    board.cancelPremoves();
    board.lock();
    const pos = new Chess(k ? all[k - 1].after : all[0]?.before ?? chess.fen());
    board.show(pos, { last: all[k - 1], grade: grades.get(k - 1), animated: false });
    drawMoves();
  }
  /** Вернуться к текущей позиции партии. */
  function live() {
    if (view == null) return;
    view = null;
    const m = last();
    board.show(chess, { last: m, grade: m && grades.get(chess.history().length - 1), animated: false });
    drawMoves();
    if (over) return;
    if (waiting) board.input(chess, me, mv => guard(onMove(mv)));
    else if (chess.turn() !== me) board.premove(me);
  }
  function drawEnd() {
    $('#hint').disabled = over;
    $('#end').innerHTML = over
      ? `${chess.history().length ? `<button class="main" data-do="review">${T('Разобрать партию', 'Review game')}</button>` : ''}<button data-do="again">${T('Ещё раз', 'Play again')}</button><button data-do="menu">${T('Другие настройки', 'Change settings')}</button>`
      : `<button data-do="stop">${T('Закончить', 'Stop')}</button>`;
  }

  function finished() {
    if (!chess.isGameOver()) return false;
    over = true;
    persist();
    board.cancelPremoves();
    board.lock();
    const mate = chess.isCheckmate(), won = mate && chess.turn() !== me;
    const goalMet = won || (start.goal === 'draw' && !mate);
    say(won ? T('Мат! Победа за тобой', 'Checkmate! You win') : mate ? T('Мат, победил соперник', 'Checkmate, the opponent wins') : chess.isStalemate() ? T('Пат, ничья', 'Stalemate, draw') : T('Ничья', 'Draw'),
      start.goal ? (goalMet ? T('Упражнение выполнено.', 'Exercise complete.') : T('Цель упражнения не достигнута. Попробуй ещё раз.', 'Goal not reached. Try again.')) : T('Разбери партию, чтобы увидеть переломные моменты.', 'Review the game to see the turning points.'));
    drawEnd();
    return true;
  }

  /** Ход игрока: движок заранее считает лучшие ходы для подсказок и оценки. */
  function myTurn() {
    hints = 0;
    waiting = true;
    before = engine.analyse(chess.fen(), { depth: 16, movetime: 1200, lines: 2, signal });
    before.catch(() => {});
    $('#hint').disabled = false;
    if (view == null) board.input(chess, me, mv => guard(onMove(mv)));
  }

  async function onMove(mv) {
    const t = ++token, fen = chess.fen(), prevTo = last()?.to;
    waiting = false;
    const m = chess.move(mv);
    board.show(chess, { last: m, animated: false });
    drawMoves();
    $('#hint').disabled = true;
    if (!chess.isGameOver()) board.premove(me);
    const lines = await before;
    const after = chess.isGameOver() ? [] : await engine.analyse(chess.fen(), { depth: 16, movetime: 1200, signal });
    if (stale(t)) return;

    const named = book[epd(chess.fen())];
    const ctx = { fen, uci: uciOf(m), before: lines, after, book: !start.fen && !!named, opening: openingRu(named?.[1]), prevLoss, prevTo };
    const g = gradeMove(ctx);
    grades.set(chess.history().length - 1, g.grade);
    drawMoves();
    if (view == null) board.setBadge(m.to, g.grade);
    if (finished()) return;
    const bad = BAD.has(g.grade);
    if (opts.talk === 'all' || bad) say(`${sanRu(m.san)}: ${GRADES[g.grade].name.toLowerCase()}`, explainMove(ctx, g) + (g.loss >= 10 ? T(' Можешь вернуть ход и попробовать иначе.', ' You can take it back and try something else.') : ''), g.grade);
    else say(T('Соперник думает', 'Opponent is thinking'));
    await wait(bad ? 1400 : 600, signal);
    if (!stale(t)) await reply(t, after);
  }

  async function reply(t, seen) {
    if (view == null) board.premove(me);
    const uci = await botMove(chess.fen(), opts.level, signal);
    if (stale(t)) return;
    const m = playUci(chess, uci);
    view = null; // ход соперника возвращает к текущей позиции
    board.show(chess, { last: m });
    drawMoves();
    if (finished()) return;
    if (!$('#status .chip')) say(T('Твой ход', 'Your move'), start.tip || '');
    myTurn();
    const now = await before;
    if (stale(t)) return;
    prevLoss = seen?.[0] ? Math.max(0, winPct(seen[0]) + winPct(now[0]) - 100) : 0;
    if (prevLoss >= 15 && !hints) $('#status').insertAdjacentHTML('beforeend', T(`<p><b>Соперник ошибся ходом ${esc(sanRu(m.san))}.</b> Найди, как этим воспользоваться.</p>`, `<p><b>The opponent went wrong with ${esc(sanRu(m.san))}.</b> Find a way to punish it.</p>`));
  }

  const restart = fn => { run.abort(); app.innerHTML = ''; fn(); };
  actions(app, {
    flip: () => board.flip(),
    first: () => look(0), prev: () => look((view ?? chess.history().length) - 1),
    next: () => look((view ?? chess.history().length) + 1), live: () => live(),
    ply: b => look(Number(b.dataset.i)),
    hint: () => guard((async () => {
      if (over || chess.turn() !== me) return;
      live();
      const t = token, lines = await before;
      if (stale(t) || !lines[0]) return;
      hints++;
      if (hints === 1) {
        board.hint(lines[0].pv[0].slice(0, 2));
        say(T('Подсказка', 'Hint'), `${hintText(chess.fen(), lines[0])} ${T('Нажми ещё раз, чтобы увидеть ход.', 'Press again to see the move.')}`);
      } else {
        board.arrow(lines[0].pv[0]);
        say(T('Подсказка', 'Hint'), T('Сильнейший ход показан стрелкой.', 'The strongest move is shown with an arrow.'));
      }
    })()),
    undo: () => {
      const t = ++token;
      over = false;
      prevLoss = 0;
      view = null; waiting = false;
      board.cancelPremoves();
      board.lock();
      do { chess.undo(); grades.delete(chess.history().length); } while (chess.turn() !== me && chess.history().length > base);
      board.show(chess, { last: last() });
      drawMoves();
      drawEnd();
      say(T('Ход возвращён', 'Move taken back'), T('Попробуй найти что-то получше.', 'Try to find something better.'));
      if (chess.turn() === me) myTurn(); else guard(reply(t));
    },
    stop: () => { token++; over = true; persist(); board.cancelPremoves(); board.lock(); say(T('Партия остановлена', 'Game stopped'), T('Разбери её или начни новую.', 'Review it or start a new one.')); drawEnd(); },
    review: () => {
      chess.setHeader('White', me === 'w' ? T('Ты', 'You') : level.name);
      chess.setHeader('Black', me === 'b' ? T('Ты', 'You') : level.name);
      reviewGame({ pgn: chess.pgn(), me });
    },
    again: () => restart(() => play(app, outer, opts)),
    menu: () => { store.game = null; save(); restart(() => coach(app, outer)); },
  }, signal);
  document.addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const n = chess.history().length, at = view ?? n;
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: n }[e.key];
    if (to != null) { e.preventDefault(); look(to); }
  }, { signal });

  drawMoves();
  drawEnd();
  if (saved) board.show(chess, { last: last(), grade: grades.get(chess.history().length - 1), animated: false });
  if (finished()) return;
  if (saved && chess.history().length > base) {
    say(T('Партия продолжается', 'Game resumed'), chess.turn() === me ? T('Твой ход.', 'Your move.') : T('Соперник думает.', 'Opponent is thinking.'));
    if (chess.turn() === me) myTurn(); else guard(reply(token));
  } else if (chess.turn() === me) {
    say(T('Твой ход', 'Your move'), start.tip || (start.moves ? T(`${start.name}: продолжай развивать фигуры.`, `${start.name}: keep developing your pieces.`) : T('Займи центр и выводи фигуры.', 'Take the centre and develop your pieces.')));
    myTurn();
  } else {
    say(T('Соперник думает', 'Opponent is thinking'));
    guard(reply(token));
  }
}
