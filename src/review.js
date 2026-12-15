import { Chess } from 'chess.js';
import { Board } from './board.js';
import { engine, analyseMany } from './engine.js';
import { store, save } from './store.js';
import { $, esc, actions } from './ui.js';
import { T } from './i18n.js';
import { GRADES, gradeMove, explainMove, gameAccuracy, winPct, epd, uciOf, sanRu, lineToSan, toChessCom } from './logic.js';
import { chesscom, lichess } from './games.js';
import { openingRu } from './openings.js';

const SPEED_RU = { bullet: 'пуля', ultraBullet: 'ультрапуля', blitz: 'блиц', rapid: 'рапид', daily: 'по переписке', correspondence: 'по переписке', classical: 'классика' };
const SPEED_EN = { bullet: 'bullet', ultraBullet: 'ultrabullet', blitz: 'blitz', rapid: 'rapid', daily: 'daily', correspondence: 'correspondence', classical: 'classical' };
// «Опера-партия», Париж, 1858
const sample = () => `[White "${T('Морфи', 'Morphy')}"]
[Black "${T('Герцог Брауншвейгский и граф Изуар', 'Duke of Brunswick and Count Isouard')}"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

let openings;
export const loadOpenings = async () =>
  openings ??= await fetch(`${import.meta.env.BASE_URL}data/openings.json`).then(r => r.json())
    .catch(() => ({}));

let handoff = null;
/** Передать партию из раздела тренера в разбор. */
export function reviewGame(game) { handoff = game; location.hash = '#review'; }

export function review(app, signal) {
  const game = handoff;
  handoff = null;
  if (game) analyse(app, signal, game); else chooser(app, signal);
}

function chooser(app, signal) {
  app.innerHTML = `
    <section class="choose">
      <h1>${T('Какую партию разберём?', 'Which game shall we review?')}</h1>
      <form id="nickForm" class="row">
        <label class="field">${T('Сайт', 'Site')}<select id="site"><option value="chesscom">chess.com</option><option value="lichess">Lichess</option></select></label>
        <label class="field grow">${T('Ник', 'Username')}<input id="nick" autocomplete="off" spellcheck="false" required></label>
        <button class="main">${T('Показать партии', 'Show games')}</button>
      </form>
      <p id="note" class="note" aria-live="polite"></p>
      <ul id="games" class="games"></ul>
      <form id="pgnForm">
        <label class="field">${T('Или вставь партию в формате PGN', 'Or paste a game in PGN format')}<textarea id="pgn" rows="6" spellcheck="false" placeholder="1. e4 e5 2. Nf3 ..."></textarea></label>
        <div class="row"><button>${T('Разобрать PGN', 'Review PGN')}</button><button type="button" data-do="sample">${T('Показать на примере партии Морфи', 'Try it on a Morphy game')}</button></div>
      </form>
    </section>`;
  const note = (t, bad) => { $('#note').textContent = t; $('#note').classList.toggle('bad', !!bad); };
  $('#nick').value = store.nick;
  $('#site').value = store.site;
  let games = [];

  const start = g => {
    const c = new Chess();
    try { c.loadPgn(g.pgn); } catch { return note(T('Не получилось прочитать партию. Проверь, что текст скопирован целиком.', 'Could not read the game. Make sure you copied all of it.'), true); }
    if (!c.history().length) return note(T('В этой партии нет ходов.', 'This game has no moves.'), true);
    if (!g.me && store.nick) {
      const h = c.getHeaders(), nick = store.nick.toLowerCase();
      if (h.White?.toLowerCase() === nick) g.me = 'w';
      if (h.Black?.toLowerCase() === nick) g.me = 'b';
    }
    app.innerHTML = '';
    analyse(app, signal, g);
  };

  $('#nickForm').addEventListener('submit', async e => {
    e.preventDefault();
    store.nick = $('#nick').value.trim();
    store.site = $('#site').value;
    save();
    if (!store.nick) return;
    note(T('Загружаю партии…', 'Loading games…'));
    $('#games').innerHTML = '';
    try {
      games = await (store.site === 'lichess' ? lichess : chesscom)(store.nick);
    } catch (err) {
      if (!signal.aborted && $('#note')) note(err.message, true);
      return;
    }
    if (signal.aborted || !$('#games')) return;
    note(games.length ? '' : T('За последнее время партий нет.', 'No recent games.'));
    $('#games').innerHTML = games.map((g, i) => {
      const res = !g.winner ? ['draw', T('Ничья', 'Draw')] : g.winner === g.me ? ['win', T('Победа', 'Win')] : ['loss', T('Поражение', 'Loss')];
      const opp = g.me === 'w' ? [g.black, g.br] : [g.white, g.wr];
      return `<li><button data-do="open" data-i="${i}">
        <b class="${res[0]}">${res[1]}</b>
        <span>${esc(opp[0])}${opp[1] ? ` (${store.site === 'lichess' ? `≈${toChessCom(Number(opp[1]))}` : Number(opp[1])})` : ''}</span>
        <span>${g.me === 'w' ? T('белыми', 'as White') : T('чёрными', 'as Black')}, ${esc(T(SPEED_RU, SPEED_EN)[g.speed] || g.speed)}</span>
        <time>${new Date(g.date).toLocaleDateString(T('ru', 'en'), { day: 'numeric', month: 'short' })}</time></button></li>`;
    }).join('');
  }, { signal });
  $('#pgnForm').addEventListener('submit', e => {
    e.preventDefault();
    const pgn = $('#pgn').value;
    if (pgn.trim()) start({ pgn }); else note(T('Сначала вставь текст партии.', 'Paste the game text first.'), true);
  }, { signal });
  actions($('.choose'), { open: b => start(games[b.dataset.i]), sample: () => start({ pgn: sample(), me: 'w', sample: true }) }, signal);
}

/** Разбирает все ходы партии движком. */
async function analyseGame(moves, { depth, signal, onProgress }) {
  const book = await loadOpenings();
  const fens = [moves[0].before, ...moves.map(m => m.after)];
  // Правило троекратного повторения здесь не видно, но мат, пат и недостаток материала отсекаем
  const evals = await analyseMany(
    fens.map(fen => new Chess(fen).isGameOver() ? null : fen),
    { depth, movetime: 1500, lines: 2, signal },
    n => onProgress(n, fens.length));
  // Сыгран лучший по мнению движка ход, а следующая оценка резко другая: значит, глубины не хватило.
  // Считаем такую позицию заново и глубже, с конца партии к началу.
  for (let i = moves.length - 1; i >= 0; i--) {
    const [best] = evals[i], [next] = evals[i + 1];
    if (next && best?.pv[0] === uciOf(moves[i]) && Math.abs(winPct(best) + winPct(next) - 100) > 8)
      evals[i] = await engine.analyse(fens[i], { depth: depth + 4, movetime: 3000, lines: 2, signal });
  }
  let inBook = true, prevLoss = 0, opening = null;
  const out = moves.map((m, i) => {
    const named = book[epd(m.after)];
    if (named) opening = openingRu(named[1]);
    inBook &&= !!named;
    const ctx = { fen: m.before, uci: uciOf(m), before: evals[i], after: evals[i + 1], book: inBook, opening: openingRu(named?.[1]), prevLoss, prevTo: moves[i - 1]?.to };
    const g = gradeMove(ctx);
    prevLoss = g.loss;
    return {
      ...g, san: m.san, color: m.color, fen: m.before, after: m.after,
      best: evals[i][0], next: evals[i + 1][0],
      white: m.color === 'w' ? g.wAfter : 100 - g.wAfter,
      text: explainMove(ctx, g),
    };
  });
  out.opening = opening;
  return out;
}

async function analyse(app, signal, game) {
  const chess = new Chess();
  chess.loadPgn(game.pgn);
  const h = chess.getHeaders(), moves = chess.history({ verbose: true });
  const name = {
    w: game.white || (h.White !== '?' && h.White) || T('Белые', 'White'),
    b: game.black || (h.Black !== '?' && h.Black) || T('Чёрные', 'Black'),
  };
  const acc = { w: null, b: null };
  let at = 0, data = null, showBest = false;

  app.innerHTML = `
    <div class="stage">
      <div class="player" id="pTop"></div>
      <div class="withbar"><div class="bar" id="bar" role="img" aria-label="${T('Оценка', 'Evaluation')}"><i></i><b></b></div><div id="board"></div></div>
      <div class="player" id="pBottom"></div>
    </div>
    <section class="panel">
      <div id="progress" class="status"><h1>${T('Разбираю партию', 'Reviewing the game')}</h1><p id="progressText">${T('Запускаю движок', 'Starting the engine')}</p><progress id="prog" max="${moves.length + 1}" value="0"></progress></div>
      <div id="report" hidden>
        <div id="comment" class="status" aria-live="polite"></div>
        <svg id="graph" viewBox="0 0 400 80" preserveAspectRatio="none" role="img" aria-label="${T('График оценки партии', 'Evaluation graph')}"></svg>
        <div class="row nav">
          <button data-do="first" aria-label="${T('В начало', 'To start')}">«</button>
          <button data-do="prev" aria-label="${T('Предыдущий ход', 'Previous move')}">‹</button>
          <button data-do="next" aria-label="${T('Следующий ход', 'Next move')}">›</button>
          <button data-do="last" aria-label="${T('В конец', 'To end')}">»</button>
          <button data-do="best">${T('Как лучше', 'Best line')}</button>
        </div>
        <ol id="moves" class="moves"></ol>
        <div class="row" id="after"></div>
        <table id="summary" class="summary"></table>
      </div>
      <div class="row"><button data-do="flip">${T('Перевернуть доску', 'Flip board')}</button><button data-do="other">${T('Другая партия', 'Another game')}</button></div>
    </section>`;
  const board = new Board($('#board'), { fen: moves[0].before, orientation: game.me || 'w' });
  signal.addEventListener('abort', () => board.destroy());

  const players = () => {
    const o = board.orientation;
    const line = c => `<i class="pc ${c}"></i>${esc(name[c])}${acc[c] == null ? '' : `<span>${T('точность', 'accuracy')} ${T(acc[c].toFixed(1).replace('.', ','), acc[c].toFixed(1))}%</span>`}`;
    $('#pTop').innerHTML = line(o === 'w' ? 'b' : 'w');
    $('#pBottom').innerHTML = line(o);
    $('#bar').classList.toggle('flipped', o === 'b');
  };
  players();

  function go(i) {
    at = Math.max(0, Math.min(moves.length, i));
    showBest = false;
    const cur = data?.[at - 1];
    board.show(new Chess(at ? moves[at - 1].after : moves[0].before), { last: at ? moves[at - 1] : null, grade: cur?.grade });
    if (!data) return;

    const score = cur ? cur.next : data[0].best;
    const sign = cur ? (cur.color === 'w' ? -1 : 1) : (moves[0].color === 'w' ? 1 : -1);
    const white = cur ? cur.white : sign > 0 ? winPct(score) : 100 - winPct(score);
    const label = !score ? (cur.mated ? T('мат', 'mate') : '½')
      : score.mate != null ? `${T('М', 'M')}${Math.abs(score.mate)}`
      : ((Math.round(score.cp * sign / 10) || 0) / 10).toFixed(1).replace('-', '−').replace('.', T(',', '.'));
    $('#bar i').style.height = `${white}%`;
    $('#bar b').textContent = label;
    $('#bar').setAttribute('aria-label', `${T('Оценка', 'Evaluation')}: ${label}`);
    $('#comment').innerHTML = cur
      ? `<h1><span class="chip g-${cur.grade}">${GRADES[cur.grade].sign}</span>${esc(sanRu(cur.san))}: ${GRADES[cur.grade].name.toLowerCase()}</h1><p>${esc(cur.text)}</p>`
      : `<h1>${esc(data.opening || T('Партия разобрана', 'Review ready'))}</h1><p>${T('Листай ходы кнопками или стрелками на клавиатуре.', 'Step through the moves with the buttons or the arrow keys.')}</p>`;

    $('#moves [aria-current]')?.removeAttribute('aria-current');
    const el = $(`#moves [data-i="${at}"]`), box = $('#moves');
    el?.setAttribute('aria-current', 'true');
    box.scrollTop = el ? el.offsetTop - box.clientHeight / 2 : 0;
    const x = at / moves.length * 400;
    $('#cursor').setAttribute('x1', x);
    $('#cursor').setAttribute('x2', x);
    $('[data-do=best]').disabled = !cur || cur.isBest;
  }

  actions(app, {
    first: () => go(0), prev: () => go(at - 1), next: () => go(at + 1), last: () => go(moves.length),
    move: b => go(Number(b.dataset.i)),
    flip: () => board.flip().then(players),
    other: () => dispatchEvent(new HashChangeEvent('hashchange')),
    mine: () => { location.hash = '#puzzles?mode=mine'; },
    best: () => {
      const cur = data?.[at - 1];
      if (!cur) return;
      if (showBest) return go(at);
      showBest = true;
      board.show(new Chess(cur.fen));
      board.arrow(cur.best.pv[0]);
      $('#comment').innerHTML = `<h1><span class="chip g-best">★</span>${T('Лучше было так', 'Better was')}</h1><p>${esc(lineToSan(cur.fen, cur.best.pv, 8))}</p>`;
    },
  }, signal);
  document.addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: moves.length }[e.key];
    if (to != null) { e.preventDefault(); go(to); }
  }, { signal });
  $('#graph').addEventListener('click', e => {
    const r = e.currentTarget.getBoundingClientRect();
    go(Math.round((e.clientX - r.left) / r.width * moves.length));
  }, { signal });

  try {
    data = await analyseGame(moves, {
      depth: 18, signal,
      onProgress: (n, all) => { $('#prog').value = n; $('#progressText').textContent = T(`Позиция ${n} из ${all}`, `Position ${n} of ${all}`); },
    });
  } catch (e) {
    if (e.name === 'AbortError') return;
    $('#progress').innerHTML = `<h1>${T('Разбор не получился', 'Review failed')}</h1><p>${esc(e.message)}. ${T('Обнови страницу и попробуй ещё раз.', 'Reload the page and try again.')}</p>`;
    return;
  }
  if (signal.aborted) return;

  for (const c of 'wb') acc[c] = gameAccuracy(data.filter(m => m.color === c).map(m => m.loss));
  players();
  $('#progress').remove();
  $('#report').hidden = false;
  drawGraph(data, moves);

  const rows = [];
  data.forEach((m, i) => {
    if (m.color === 'w' || !rows.length) rows.push({ no: new Chess(m.fen).moveNumber(), cells: m.color === 'b' ? ['<span>…</span>'] : [] });
    rows.at(-1).cells.push(`<button data-do="move" data-i="${i + 1}">${esc(sanRu(m.san))}<span class="chip g-${m.grade}" title="${GRADES[m.grade].name}">${GRADES[m.grade].sign}</span></button>`);
  });
  $('#moves').innerHTML = rows.map(r => `<li><span class="no">${r.no}.</span>${r.cells.join('')}</li>`).join('');

  const count = (c, g) => data.filter(m => m.color === c && m.grade === g).length;
  $('#summary').innerHTML = `<thead><tr><th scope="col">${T('Ходы', 'Moves')}</th><th scope="col">${T('Белые', 'White')}</th><th scope="col">${T('Чёрные', 'Black')}</th></tr></thead><tbody>${
    Object.entries(GRADES).filter(([g]) => count('w', g) + count('b', g)).map(([g, v]) =>
      `<tr><th scope="row"><span class="chip g-${g}">${v.sign}</span>${v.many}</th><td>${count('w', g)}</td><td>${count('b', g)}</td></tr>`).join('')}</tbody>`;

  if (game.me && !game.sample) saveMistakes(data, game.me, name);
  go(0);
}

function drawGraph(data, moves) {
  const first = moves[0].color === 'w' ? winPct(data[0].best) : 100 - winPct(data[0].best);
  const pts = [first, ...data.map(m => m.white)].map((v, i) => [(i / moves.length * 400).toFixed(1), (80 - v * 0.8).toFixed(1)]);
  const key = ['brilliant', 'great', 'mistake', 'miss', 'blunder'];
  $('#graph').innerHTML = `
    <rect class="g-dark" width="400" height="80"/>
    <path class="g-light" d="M0 80L${pts.map(p => p.join(' ')).join('L')}L400 80Z"/>
    <line class="g-mid" x1="0" x2="400" y1="40" y2="40"/>
    ${data.map((m, i) => key.includes(m.grade) ? `<path class="tick s-${m.grade}" d="M${pts[i + 1].join(' ')}h.01"/>` : '').join('')}
    <line id="cursor" x1="0" x2="0" y1="0" y2="80"/>`;
}

/** Промахи игрока становятся пазлами в разделе «Мои ошибки». */
function saveMistakes(data, me, name) {
  let added = 0;
  for (const m of data) {
    if (m.color !== me || !['mistake', 'miss', 'blunder'].includes(m.grade)) continue;
    if (store.mistakes.some(x => x.fen === m.fen)) continue;
    store.mistakes.push({ id: m.fen, fen: m.fen, line: [m.best.pv[0]], played: m.san, from: `${name.w} – ${name.b}`, no: new Chess(m.fen).moveNumber() });
    added++;
  }
  save();
  if (store.mistakes.length) $('#after').innerHTML = `<button class="main" data-do="mine">${T('Решить свои ошибки', 'Solve your mistakes')}${added ? ` (${T('новых', 'new')}: ${added})` : ''}</button>`;
}
