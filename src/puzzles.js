import { Chess } from 'chess.js';
import { Board } from './board.js';
import { store, save } from './store.js';
import { $, esc, wait, actions } from './ui.js';
import { T } from './i18n.js';
import { playUci, uciOf, sanRu, lineToSan, toChessCom } from './logic.js';

const THEMES_RU = {
  mateIn1: 'Мат в 1 ход', mateIn2: 'Мат в 2 хода', mateIn3: 'Мат в 3 хода', mateIn4: 'Мат в 4 хода',
  fork: 'Вилка', pin: 'Связка', skewer: 'Линейный удар', discoveredAttack: 'Вскрытое нападение', doubleCheck: 'Двойной шах',
  hangingPiece: 'Незащищённая фигура', trappedPiece: 'Пойманная фигура', sacrifice: 'Жертва', deflection: 'Отвлечение',
  attraction: 'Завлечение', clearance: 'Освобождение линии', interference: 'Перекрытие', intermezzo: 'Промежуточный ход',
  quietMove: 'Тихий ход', defensiveMove: 'Защита', zugzwang: 'Цугцванг', xRayAttack: 'Рентген',
  backRankMate: 'Мат по последней горизонтали', smotheredMate: 'Спёртый мат', kingsideAttack: 'Атака на королевском фланге',
  queensideAttack: 'Атака на ферзевом фланге', attackingF2F7: 'Удар по f2/f7', exposedKing: 'Открытый король',
  promotion: 'Превращение', advancedPawn: 'Проходная пешка', opening: 'Дебют', middlegame: 'Миттельшпиль', endgame: 'Эндшпиль',
  pawnEndgame: 'Пешечный эндшпиль', rookEndgame: 'Ладейный эндшпиль', knightEndgame: 'Коневой эндшпиль',
  bishopEndgame: 'Слоновый эндшпиль', queenEndgame: 'Ферзевый эндшпиль',
};
const THEMES_EN = {
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  mateIn4: 'Mate in 4',
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  discoveredAttack: 'Discovered attack',
  doubleCheck: 'Double check',
  hangingPiece: 'Hanging piece',
  trappedPiece: 'Trapped piece',
  sacrifice: 'Sacrifice',
  deflection: 'Deflection',
  attraction: 'Attraction',
  clearance: 'Clearance',
  interference: 'Interference',
  intermezzo: 'Intermezzo',
  quietMove: 'Quiet move',
  defensiveMove: 'Defensive move',
  zugzwang: 'Zugzwang',
  xRayAttack: 'X-ray attack',
  backRankMate: 'Back rank mate',
  smotheredMate: 'Smothered mate',
  kingsideAttack: 'Kingside attack',
  queensideAttack: 'Queenside attack',
  attackingF2F7: 'Attacking f2 or f7',
  exposedKing: 'Exposed king',
  promotion: 'Promotion',
  advancedPawn: 'Advanced pawn',
  opening: 'Opening',
  middlegame: 'Middlegame',
  endgame: 'Endgame',
  pawnEndgame: 'Pawn endgame',
  rookEndgame: 'Rook endgame',
  knightEndgame: 'Knight endgame',
  bishopEndgame: 'Bishop endgame',
  queenEndgame: 'Queen endgame',
};
/** Темы пазлов на языке интерфейса. */
export const THEMES = {};
for (const k of Object.keys(THEMES_RU)) Object.defineProperty(THEMES, k, { enumerable: true, get: () => T(THEMES_RU[k], THEMES_EN[k]) });
const RUSH_SECONDS = 180;

let pool = null;
const fromRow = (id, fen, moves, rating, themes) => {
  const line = moves.split(' ');
  return { id, fen, setup: line[0], line: line.slice(1), rating, themes };
};

async function loadPool() {
  if (pool) return pool;
  const res = await fetch(`${import.meta.env.BASE_URL}data/puzzles.json`);
  if (!res.ok) throw new Error(T('нет файла с пазлами', 'puzzle file is missing'));
  const d = await res.json();
  pool = d.rows.map(r => fromRow(r[0], r[1], r[2], r[3], r[4].map(i => d.themes[i])));
  pool.total = d.total;
  return pool;
}

const found = new Map(); // сколько пазлов в базе для каждого диапазона рейтинга
let loading = null;
/** Догружает 100 пазлов подходящего рейтинга из полной базы Lichess. Одновременно идёт один запрос. */
function fetchMore(rating) {
  return loading ??= (async () => {
    const mid = Math.round(Math.min(2600, Math.max(700, rating)) / 50) * 50;
    const offset = Math.floor(Math.random() * Math.max(1, (found.get(mid) ?? 5000) - 100));
    const where = `"Rating">=${mid - 100} AND "Rating"<=${mid + 100}`;
    const query = new URLSearchParams({ dataset: 'Lichess/chess-puzzles', config: 'default', split: 'train', where, offset, length: 100 });
    const res = await fetch(`https://datasets-server.huggingface.co/filter?${query}`);
    if (!res.ok) throw new Error(T('база не ответила', 'the database did not respond'));
    const data = await res.json();
    found.set(mid, data.num_rows_total);
    const known = new Set(pool.map(p => p.id));
    for (const { row } of data.rows)
      if (row.Popularity >= 80 && !known.has(row.PuzzleId)) pool.push(fromRow(row.PuzzleId, row.FEN, row.Moves, row.Rating, row.Themes));
  })().finally(() => { loading = null; });
}

function pick(rating, theme) {
  const seen = new Set(store.seen);
  const fits = pool.filter(p => !seen.has(p.id) && (!theme || p.themes.includes(theme)));
  if (fits.length < 40) fetchMore(rating).catch(() => {});
  if (!fits.length) return null;
  for (const span of [75, 150, 300, 600, 4000]) {
    const near = fits.filter(p => Math.abs(p.rating - rating) <= span);
    if (near.length >= 5 || span === 4000) return near[Math.floor(Math.random() * near.length)];
  }
}

export async function puzzles(app, signal, params) {
  let mode = params.get('mode') === 'mine' ? 'mine' : 'train';
  let theme = THEMES[params.get('theme')] ? params.get('theme') : '';
  let puzzle, chess, step, failed, finished, hints, rush = null, turnToken = 0, delta = 0;
  // Нерешённый пазл сохраняется и после перезагрузки страницы открывается с того же хода
  const saved = store.puzzle;
  let resume = saved?.puzzle && (!params.get('mode') || params.get('mode') === saved.mode) && (!params.get('theme') || params.get('theme') === saved.theme) ? saved : null;
  if (resume) { mode = resume.mode; theme = THEMES[resume.theme] ? resume.theme : ''; }
  const keep = () => {
    store.puzzle = rush || finished || !puzzle ? null : { mode, theme, puzzle, step, failed, hints };
    save();
  };

  app.innerHTML = `
    <div class="stage"><div id="board"></div></div>
    <section class="panel">
      <div class="seg" role="group" aria-label="${T('Режим', 'Mode')}">
        <button data-do="mode" data-mode="train">${T('Тренировка', 'Training')}</button>
        <button data-do="mode" data-mode="rush">${T('На время', 'Rush')}</button>
        <button data-do="mode" data-mode="mine">${T('Мои ошибки', 'My mistakes')}</button>
      </div>
      <label class="field" id="themeField">${T('Тема', 'Theme')}
        <select id="theme"><option value="">${T('Любая', 'Any')}</option>${Object.entries(THEMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      </label>
      <div id="status" class="status" aria-live="polite"></div>
      <div id="buttons" class="row"></div>
      <dl id="stats" class="stats"></dl>
    </section>`;
  const board = new Board($('#board'), { fen: '8/8/8/8/8/8/8/8 w - - 0 1' });
  let timer;
  signal.addEventListener('abort', () => { clearInterval(timer); board.destroy(); });
  $('#theme').value = theme;

  const say = (title, text = '', tone = '') => { $('#status').className = `status ${tone}`; $('#status').innerHTML = `<h1>${title}</h1>${text ? `<p>${text}</p>` : ''}`; };
  const buttons = html => { $('#buttons').innerHTML = html; };
  const toMove = () => chess.turn() === 'w' ? T('Ход белых', 'White to move') : T('Ход чёрных', 'Black to move');

  function stats() {
    const items = mode === 'rush'
      ? [[T('Решено', 'Solved'), rush?.score ?? 0], [T('Ошибки', 'Mistakes'), `${rush?.errors ?? 0} ${T('из', 'of')} 3`], [T('Время', 'Time'), clock(rush?.left ?? RUSH_SECONDS)], [T('Рекорд', 'Best'), store.bestRush]]
      : mode === 'mine' ? [[T('Осталось', 'Left'), store.mistakes.length], [T('Решено всего', 'Solved in total'), store.solved]]
      : [[T('Твой рейтинг', 'Your rating'), `${toChessCom(store.rating)}${delta ? ` <small class="${delta > 0 ? 'up' : 'down'}">${delta > 0 ? '+' : '−'}${Math.abs(delta)}</small>` : ''}`], [T('Серия', 'Streak'), store.streak], [T('Решено', 'Solved'), store.solved], [T('В базе', 'In database'), pool.total.toLocaleString(T('ru', 'en'))]];
    $('#stats').innerHTML = items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  }
  const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  function setMode(next) {
    mode = next; rush = null; clearInterval(timer); turnToken++;
    if (!resume) { puzzle = null; keep(); }
    app.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    $('#themeField').hidden = mode !== 'train';
    if (mode === 'rush') {
      board.lock(); board.show(new Chess(), { animated: false }); stats();
      say(T('Пазлы на время', 'Puzzle rush'), T('Три минуты, три ошибки. Каждый следующий пазл сложнее предыдущего.', 'Three minutes, three mistakes. Each puzzle is harder than the last.'));
      return buttons(`<button class="main" data-do="rush">${T('Начать', 'Start')}</button>`);
    }
    next_();
  }

  async function next_() {
    const token = ++turnToken;
    board.lock();
    const r = resume; resume = null;
    if (r) puzzle = r.puzzle;
    else if (mode === 'mine') {
      const m = store.mistakes[0];
      if (!m) {
        board.show(new Chess(), { animated: false }); stats(); buttons(`<a class="button main" href="#review">${T('Разобрать партию', 'Review a game')}</a>`);
        return say(T('Ошибок пока нет', 'No mistakes yet'), T('Разбери свою партию, и твои промахи появятся здесь как пазлы.', 'Review one of your games and your mistakes will show up here as puzzles.'));
      }
      puzzle = { ...m, setup: null, themes: [] };
    } else puzzle = pick(rush ? 600 + rush.score * 60 : store.rating, mode === 'train' ? theme : '');
    if (!puzzle) {
      say(T('Догружаю пазлы', 'Loading more puzzles'), T('Новые по этой теме закончились, ищу ещё в полной базе.', 'No new puzzles left on this theme, searching the full database.')); buttons('');
      for (let i = 0; i < 8 && !puzzle; i++) {
        try { await fetchMore(store.rating); } catch { break; }
        if (signal.aborted || token !== turnToken) return;
        puzzle = pick(store.rating, theme);
      }
      if (signal.aborted || token !== turnToken) return;
      if (!puzzle) {
        say(T('Новых пазлов не нашлось', 'No new puzzles found'), T('Выбери другую тему или попробуй ещё раз. Для поиска в полной базе нужен интернет.', 'Pick another theme or try again. Searching the full database needs an internet connection.'));
        return buttons(`<button class="main" data-do="next">${T('Искать ещё', 'Search again')}</button>`);
      }
    }
    chess = new Chess(puzzle.fen); step = 0; failed = false; finished = false; hints = 0;
    const solver = puzzle.setup ? (chess.turn() === 'w' ? 'b' : 'w') : chess.turn();
    await board.flip(solver);
    if (signal.aborted || token !== turnToken) return;
    board.show(chess, { animated: false });
    if (puzzle.setup) {
      say(T('Соперник делает ход', 'Opponent is moving')); buttons(''); stats();
      await wait(rush ? 200 : 450, signal).catch(() => {});
      if (signal.aborted || token !== turnToken) return;
      const m = playUci(chess, puzzle.setup);
      await board.show(chess, { last: m });
      if (signal.aborted || token !== turnToken) return;
    }
    if (r) {
      let m;
      try { for (; step < r.step; step++) m = playUci(chess, puzzle.line[step]); } catch { return next_(); }
      failed = r.failed; hints = r.hints;
      if (m) board.show(chess, { last: m, animated: false });
    }
    const where = esc(puzzle.from) + (puzzle.no ? `, ${T('ход', 'move')} ${puzzle.no}` : '');
    say(toMove(), mode === 'mine' ? T(`Твоя ошибка: ${where}. Найди ход сильнее, чем ${esc(sanRu(puzzle.played))}.`, `Your mistake: ${where}. Find a stronger move than ${esc(sanRu(puzzle.played))}.`) : T('Найди лучший ход.', 'Find the best move.'));
    buttons(rush ? '' : `<button data-do="hint">${T('Подсказка', 'Hint')}</button><button data-do="solve">${T('Показать решение', 'Show solution')}</button>`);
    stats(); ask();
  }

  function ask() { keep(); board.input(chess, chess.turn(), onMove); }

  async function onMove(mv) {
    const token = turnToken;
    const fenBefore = chess.fen();
    const m = chess.move(mv);
    const ok = uciOf(m) === puzzle.line[step] || chess.isCheckmate();
    board.show(chess, { last: m, grade: ok ? 'ok' : 'no', animated: false });
    if (!ok) {
      if (!failed) result(false);
      failed = true;
      if (rush) return rushAnswer(false);
      say(T('Не тот ход', 'Wrong move'), T(`${esc(sanRu(m.san))} не решает задачу. Попробуй ещё раз.`, `${esc(sanRu(m.san))} does not solve it. Try again.`), 'bad');
      await wait(700, signal).catch(() => {});
      if (signal.aborted || token !== turnToken) return;
      chess = new Chess(fenBefore);
      board.show(chess); return ask();
    }
    step++;
    if (step >= puzzle.line.length || chess.isCheckmate()) return done();
    say(T('Верно', 'Correct'), T('Продолжай.', 'Keep going.'), 'good');
    await wait(350, signal).catch(() => {});
    if (signal.aborted || token !== turnToken) return;
    const r = playUci(chess, puzzle.line[step++]);
    await board.show(chess, { last: r });
    if (signal.aborted || token !== turnToken) return;
    ask();
  }

  function done() {
    finished = true;
    keep();
    if (!failed && !hints) result(true);
    if (rush) return rushAnswer(true);
    if (mode === 'mine' && !failed && !hints) { store.mistakes.shift(); store.solved++; save(); }
    else if (mode === 'mine') { store.mistakes.push(store.mistakes.shift()); save(); }
    const tags = puzzle.themes.filter(t => THEMES[t]).map(t => THEMES[t]).join(', ');
    say(failed ? T('Решено, но не с первого раза', 'Solved, but not on the first try') : hints ? T('Решено с подсказкой', 'Solved with a hint') : T('Решено', 'Solved'),
      mode === 'mine' ? (failed ? T('Вернём эту позицию в конец очереди.', 'This position goes back to the end of the queue.') : T('Эта ошибка исправлена.', 'Mistake fixed.'))
        : `${T('Сложность', 'Difficulty')} ${toChessCom(puzzle.rating)}. ${tags ? `${T('Темы', 'Themes')}: ${tags}.` : ''}`, failed ? '' : 'good');
    buttons(`<button class="main" data-do="next">${T('Следующий', 'Next')}</button>`); stats();
  }

  /** Рейтинг меняется один раз за пазл, по первой попытке. */
  function result(win) {
    if (mode === 'mine' || puzzle.counted) return;
    puzzle.counted = true;
    store.seen.push(puzzle.id);
    for (const t of puzzle.themes) if (THEMES[t]) { const s = store.themes[t] ??= [0, 0]; s[0] += win; s[1]++; }
    if (win) store.solved++;
    if (!rush) {
      const expected = 1 / (1 + 10 ** ((puzzle.rating - store.rating) / 400));
      const k = store.seen.length < 20 ? 60 : 24, was = toChessCom(store.rating);
      store.rating = Math.max(300, store.rating + k * (win - expected));
      delta = toChessCom(store.rating) - was;
      store.streak = win ? store.streak + 1 : 0;
      store.bestStreak = Math.max(store.bestStreak, store.streak);
    }
    save(); stats();
  }

  function rushAnswer(ok) {
    const token = turnToken;
    if (ok) rush.score++; else rush.errors++;
    stats();
    if (rush.errors >= 3) return rushEnd();
    setTimeout(() => { if (!signal.aborted && rush && token === turnToken) next_(); }, ok ? 250 : 700);
  }
  function rushStart() {
    rush = { score: 0, errors: 0, left: RUSH_SECONDS };
    const end = Date.now() + RUSH_SECONDS * 1000;
    timer = setInterval(() => { rush.left = Math.max(0, Math.ceil((end - Date.now()) / 1000)); stats(); if (!rush.left) rushEnd(); }, 250);
    next_();
  }
  function rushEnd() {
    clearInterval(timer); turnToken++; board.lock();
    const { score } = rush, record = score > store.bestRush;
    if (record) { store.bestRush = score; save(); }
    stats(); rush = null;
    say(`${T('Решено', 'Solved')}: ${score}`, record ? T('Это твой новый рекорд.', 'A new personal best.') : `${T('Рекорд', 'Best')}: ${store.bestRush}.`, record ? 'good' : '');
    buttons(`<button class="main" data-do="rush">${T('Ещё раз', 'Again')}</button>`);
  }

  actions(app, {
    mode: b => setMode(b.dataset.mode),
    next: () => next_(),
    rush: rushStart,
    hint: () => {
      if (finished || !board.cb.isMoveInputEnabled()) return;
      if (!failed && !hints) result(false);
      hints++;
      keep();
      const u = puzzle.line[step];
      if (hints === 1) { board.hint(u.slice(0, 2)); say(toMove(), T(`Ходи фигурой с ${u.slice(0, 2)}. Ещё одна подсказка покажет весь ход.`, `Move the piece on ${u.slice(0, 2)}. Another hint shows the whole move.`)); }
      else board.arrow(u);
    },
    solve: async () => {
      if (finished) return;
      if (!failed) result(false);
      failed = finished = true; board.lock(); keep();
      const token = ++turnToken;
      const fen = chess.fen();
      say(T('Решение', 'Solution'), esc(lineToSan(fen, puzzle.line.slice(step), 12)));
      buttons(`<button class="main" data-do="next">${T('Следующий', 'Next')}</button>`);
      if (mode === 'mine') { store.mistakes.push(store.mistakes.shift()); save(); }
      for (const u of puzzle.line.slice(step)) {
        const m = playUci(chess, u);
        await board.show(chess, { last: m });
        await wait(650, signal).catch(() => {});
        if (signal.aborted || token !== turnToken) return;
      }
    },
  }, signal);
  $('#theme').addEventListener('change', e => { theme = e.target.value; next_(); }, { signal });

  say(T('Загружаю пазлы', 'Loading puzzles'));
  try { await loadPool(); } catch (e) { return say(T('Пазлы не загрузились', 'Puzzles failed to load'), `${esc(e.message)}. ${T('Обнови страницу.', 'Reload the page.')}`, 'bad'); }
  if (!signal.aborted) setMode(mode);
}
