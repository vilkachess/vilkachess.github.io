import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Chess } from 'chess.js';
import * as L from '../src/logic.js';
import { parseInfo } from '../src/engine.js';
import { setLang } from '../src/i18n.js';

const require = createRequire(import.meta.url);
let waiter = () => {};
const sf = require('stockfish')('lite-single', line => waiter(line));
const analyse = (fen, lines = 2, depth = 12) => new Promise(resolve => {
  const found = [];
  waiter = line => {
    const i = parseInfo(line); if (i) found[i.n - 1] = i;
    if (line.startsWith('bestmove')) resolve(found.filter(Boolean));
  };
  sf.processCommand(`setoption name MultiPV value ${lines}`);
  sf.processCommand(`position fen ${fen}`);
  sf.processCommand(`go depth ${depth}`);
});
async function judge(fen, uci, extra = {}) {
  const c = new Chess(fen); L.playUci(c, uci);
  const ctx = { fen, uci, before: await analyse(fen), after: c.isGameOver() ? [] : await analyse(c.fen(), 1), ...extra };
  const g = L.gradeMove(ctx);
  return { ...g, text: L.explainMove(ctx, g) };
}
test.before(async () => { await new Promise(r => setTimeout(r, 1500)); sf.processCommand('uci'); });
test.after(() => sf.terminate?.());

test('шансы на победу симметричны', () => {
  assert.equal(L.winPct({ cp: 0 }), 50);
  assert.ok(Math.abs(L.winPct({ cp: 150 }) + L.winPct({ cp: -150 }) - 100) < 1e-9);
  assert.equal(L.winPct({ mate: -3 }), 0);
});
test('размен: защищённую пешку ферзём не взять, висящую фигуру можно', () => {
  assert.equal(L.bestCapture(new Chess('4k3/2p5/3p4/8/8/8/3Q4/4K3 w - - 0 1')).gain, 0);
  assert.equal(L.bestCapture(new Chess('4k3/8/3n4/8/8/8/3Q4/4K3 w - - 0 1')).gain, 3);
});
test('подставленный ферзь - бландер с объяснением', async () => {
  const r = await judge('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'd1g4');
  assert.equal(r.grade, 'blunder'); assert.match(r.text, /ферзя на g4/); console.log(r.text);
});
test('пропущенный мат в один ход', async () => {
  const r = await judge('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'g1f1');
  assert.ok(L.BAD.has(r.grade)); assert.match(r.text, /мат в 1 ход: Лa8#/); console.log(r.text);
});
test('мат на доске - лучший ход', async () => {
  const r = await judge('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'a1a8');
  assert.equal(r.grade, 'best'); assert.equal(r.loss, 0);
});
test('жертва ферзя в Опера-партии (16. Фb8+) - бриллиант', async () => {
  const r = await judge('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16', 'b3b8');
  assert.equal(r.grade, 'brilliant'); console.log(r.text);
});
test('простое взятие висящей фигуры - не бриллиант', async () => {
  const r = await judge('4k3/8/3n4/8/8/8/3Q4/4K3 w - - 0 1', 'd2d6');
  assert.ok(['best', 'excellent'].includes(r.grade)); console.log(r.text);
});
test('вилка конём замечена', async () => {
  const r = await judge('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7');
  assert.match(r.text, /сразу на короля e8 и ладью a8/); console.log(r.grade, r.text);
});
test('нотация по-русски', () => assert.equal(L.sanRu('Nbxd7+'), 'Кbxd7+'));

test('рейтинг Lichess в шкале chess.com', () => {
  assert.equal(L.toChessCom(1500), 1180);
  assert.ok(L.toChessCom(1850) > 1550 && L.toChessCom(1850) < 1650);
  assert.equal(L.toChessCom(200), 100);
  assert.ok(L.toChessCom(3300) > 3100);
  for (let r = 300; r < 3300; r += 50) assert.ok(L.toChessCom(r + 50) >= L.toChessCom(r));
});

test('премувы: куда фигура может пойти', () => {
  assert.ok(L.canReach('wn', 'g1', 'f3') && !L.canReach('wn', 'g1', 'g3'));
  assert.ok(L.canReach('wp', 'e2', 'e4') && L.canReach('wp', 'e2', 'd3') && !L.canReach('wp', 'e3', 'e5'));
  assert.ok(L.canReach('bp', 'e7', 'e5') && !L.canReach('bp', 'e7', 'e8'));
  assert.ok(L.canReach('wk', 'e1', 'g1') && !L.canReach('wk', 'e2', 'g2'));
  assert.ok(L.canReach('bq', 'd8', 'h4') && !L.canReach('bq', 'd8', 'e6'));
});

test('объяснения на английском', async () => {
  setLang('en');
  try {
    const a = await judge('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'd1g4');
    assert.match(a.text, /queen on g4/); assert.doesNotMatch(a.text, /[А-Яа-я]/); console.log(a.text);
    const b = await judge('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'g1f1');
    assert.match(b.text, /mate in 1 here: Ra8#/); console.log(b.text);
    const c = await judge('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16', 'b3b8');
    assert.doesNotMatch(c.text, /[А-Яа-я]/); console.log(c.text);
    const d = await judge('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7');
    assert.match(d.text, /attacks .* at once/); console.log(d.text);
    assert.equal(L.GRADES.blunder.name, 'Blunder'); assert.equal(L.sanRu('Nf3'), 'Nf3');
  } finally { setLang('ru'); }
});
