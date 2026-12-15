import { Chessboard, INPUT_EVENT_TYPE, BORDER_TYPE } from 'cm-chessboard/src/Chessboard.js';
import { Markers } from 'cm-chessboard/src/extensions/markers/Markers.js';
import { Arrows } from 'cm-chessboard/src/extensions/arrows/Arrows.js';
import { PromotionDialog, PROMOTION_DIALOG_RESULT_TYPE } from 'cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js';
import { GRADES, canReach } from './logic.js';

const LAST = { class: 'mark-last', slice: 'markerSquare' };
const HINT = { class: 'mark-hint', slice: 'markerSquare' };
const CHECK = { class: 'mark-check', slice: 'markerSquare' };
const PICK = { class: 'mark-pick', slice: 'markerSquare' };
const ARROW = { class: 'arrow-best' };
const PRE = { class: 'mark-pre', slice: 'markerSquare' };
// Пометки игрока правой кнопкой, цвета как на chess.com: без клавиш оранжевая стрелка и красная клетка,
// Shift - зелёный, Ctrl - красный, Alt - синий.
const PAINT = ['orange', 'green', 'red', 'blue'].map(c => ({
  arrow: { class: `arrow-user u-${c}` }, preview: { class: `arrow-user u-${c} u-preview` }, square: { class: `mark-user u-${c}`, slice: 'markerSquare' } }));
const paintOf = e => PAINT[e.shiftKey ? 1 : e.ctrlKey ? 2 : e.altKey || e.metaKey ? 3 : 0];
const squareOf = e => e.target.closest?.('[data-square]')?.getAttribute('data-square');

export class Board {
  constructor(el, { fen, orientation = 'w' }) {
    this.el = el;
    el.classList.add('board');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.cb = new Chessboard(el, {
      position: fen, orientation,
      assetsUrl: `${import.meta.env.BASE_URL}board/`,
      style: { cssClass: 'vilka', borderType: BORDER_TYPE.none, animationDuration: still ? 0 : 200 },
      extensions: [{ class: Markers, props: { autoMarkers: PICK } }, { class: Arrows }, { class: PromotionDialog }],
    });
    this.badge = document.createElement('div');
    this.badge.className = 'badge'; this.badge.hidden = true;
    el.append(this.badge);
    this.pre = []; // очередь премувов {from,to}
    this.#annotate();
  }
  /** Стрелки и выделение клеток правой кнопкой мыши, левый клик всё стирает. */
  #annotate() {
    let start = null;
    const unpreview = () => PAINT.forEach(p => this.cb.removeArrows(p.preview));
    this.el.addEventListener('contextmenu', e => e.preventDefault());
    this.el.addEventListener('mousedown', e => {
      if (e.button === 0) return this.unpaint();
      if (e.button !== 2) return;
      if (this.pre.length) return this.cancelPremoves(); // правый клик отменяет премувы, как на chess.com
      const sq = squareOf(e);
      start = sq ? { sq, paint: paintOf(e) } : null;
    });
    this.el.addEventListener('mousemove', e => {
      if (!start) return;
      const sq = squareOf(e);
      if (sq === start.over) return;
      start.over = sq;
      unpreview();
      if (sq && sq !== start.sq) this.cb.addArrow(start.paint.preview, start.sq, sq);
    });
    const end = e => {
      if (!start) return;
      const s = start; start = null;
      unpreview();
      if (e.type !== 'mouseup' || e.button !== 2) return;
      const to = squareOf(e) || s.sq;
      if (to === s.sq) {
        const had = this.cb.getMarkers(s.paint.square, to).length;
        PAINT.forEach(p => this.cb.removeMarkers(p.square, to));
        if (!had) this.cb.addMarker(s.paint.square, to);
      } else {
        const had = this.cb.getArrows(s.paint.arrow, s.sq, to).length;
        PAINT.forEach(p => this.cb.removeArrows(p.arrow, s.sq, to));
        if (!had) this.cb.addArrow(s.paint.arrow, s.sq, to);
      }
    };
    this.el.addEventListener('mouseup', end);
    this.el.addEventListener('mouseleave', end);
  }
  unpaint() { PAINT.forEach(p => { this.cb.removeArrows(p.arrow); this.cb.removeMarkers(p.square); }); }
  get orientation() { return this.cb.getOrientation(); }
  async flip(color = this.orientation === 'w' ? 'b' : 'w') {
    if (color === this.orientation) return;
    await this.cb.setOrientation(color);
    this.#placeBadge();
  }
  /** Показать позицию. last - последний ход {from,to}, grade - значок оценки. */
  show(chess, { last, grade, animated = true } = {}) {
    this.clear();
    // При быстром листании анимация выключается, иначе доска отстаёт от ходов
    const now = performance.now(), fast = now - (this.shownAt ?? -1e9) < 250;
    this.shownAt = now;
    this.fen = chess.fen(); this.preShown = false;
    const done = animated && !fast && !document.hidden ? this.cb.setPosition(chess.fen(), true) : this.#jump(chess.fen());
    if (last) { this.cb.addMarker(LAST, last.from); this.cb.addMarker(LAST, last.to); }
    if (chess.inCheck()) this.cb.addMarker(CHECK, chess.findPiece({ type: 'k', color: chess.turn() })[0]);
    if (last && grade) this.setBadge(last.to, grade);
    // Если браузер приостановил отрисовку, игра всё равно идёт дальше
    return Promise.race([done, new Promise(r => setTimeout(r, 600))]);
  }
  /** Мгновенная смена позиции: библиотека даже без анимации ждёт кадров отрисовки, а в скрытой вкладке их нет. */
  #jump(fen) {
    this.cb.state.position.setFen(fen);
    return this.#redraw();
  }
  #redraw() {
    const { state, view, positionAnimationsQueue: queue } = this.cb;
    view.visualMoveInput.positionChanged();
    const squares = [...state.position.squares];
    return queue.enqueue(async () => { if (this.cb.view) view.redrawPieces(squares); });
  }
  clear() { this.cb.removeMarkers(); this.cb.removeArrows(); this.badge.hidden = true; }
  hint(square) { this.cb.removeMarkers(HINT); this.cb.addMarker(HINT, square); }
  arrow(uci) { this.cb.removeArrows(); if (uci) this.cb.addArrow(ARROW, uci.slice(0, 2), uci.slice(2, 4)); }
  setBadge(square, grade) {
    this.badgeSquare = square;
    this.badge.className = `badge g-${grade}`;
    this.badge.textContent = GRADES[grade]?.sign ?? { ok: '✓', no: '✕' }[grade];
    this.badge.hidden = false;
    this.#placeBadge();
  }
  #placeBadge() {
    if (!this.badgeSquare) return;
    let x = 'abcdefgh'.indexOf(this.badgeSquare[0]), y = 8 - Number(this.badgeSquare[1]);
    if (this.orientation === 'b') { x = 7 - x; y = 7 - y; }
    this.badge.style.left = `${Math.min((x + 1) * 12.5, 98)}%`;
    this.badge.style.top = `${Math.max(y * 12.5, 2)}%`;
  }
  /** Разрешить ход цветом color; onMove получает {from,to,promotion}. Если есть премув, он делается сразу. */
  input(chess, color, onMove) {
    this.lock();
    const want = this.pre.shift();
    if (want) {
      const m = chess.moves({ verbose: true }).find(x => x.from === want.from && x.to === want.to && (!x.promotion || x.promotion === 'q'));
      if (m) return setTimeout(() => { if (this.cb.view) onMove({ from: m.from, to: m.to, promotion: m.promotion }); });
      this.pre = []; // премув стал невозможен: отменяем всю очередь
    }
    let pending = null;
    this.cb.enableMoveInput(ev => {
      if (ev.type === INPUT_EVENT_TYPE.moveInputStarted) {
        const moves = chess.moves({ square: ev.squareFrom, verbose: true });
        this.cb.addLegalMovesMarkers(moves);
        return moves.length > 0;
      }
      if (ev.type === INPUT_EVENT_TYPE.validateMoveInput) {
        pending = chess.moves({ square: ev.squareFrom, verbose: true }).find(m => m.to === ev.squareTo) || null;
        return !!pending;
      }
      if (ev.type === INPUT_EVENT_TYPE.moveInputCanceled) this.cb.removeLegalMovesMarkers();
      if (ev.type === INPUT_EVENT_TYPE.moveInputFinished) {
        this.cb.removeLegalMovesMarkers();
        const m = pending; pending = null;
        if (!m || !ev.legalMove) return;
        setTimeout(() => {
          if (!this.cb.view) return;
          this.lock();
          if (!m.promotion) return onMove({ from: m.from, to: m.to });
          this.cb.showPromotionDialog(m.to, color, r => {
            if (r.type === PROMOTION_DIALOG_RESULT_TYPE.pieceSelected) return onMove({ from: m.from, to: m.to, promotion: r.piece[1] });
            this.cb.setPosition(chess.fen(), false);
            this.input(chess, color, onMove);
          });
        });
      }
    }, color);
  }
  /** Пока соперник думает, можно ставить премувы цветом color. Фигуры сразу встают туда, куда пойдут. */
  premove(color) {
    this.lock();
    if (!this.preShown) { this.pre.forEach(m => this.#preVisual(m, color, true)); this.preShown = true; }
    this.#preMarks();
    this.cb.enableMoveInput(ev => {
      if (ev.type === INPUT_EVENT_TYPE.moveInputStarted) return this.cb.getPiece(ev.squareFrom)?.[0] === color;
      if (ev.type === INPUT_EVENT_TYPE.validateMoveInput) return canReach(this.cb.getPiece(ev.squareFrom) ?? '', ev.squareFrom, ev.squareTo);
      if (ev.type === INPUT_EVENT_TYPE.moveInputFinished && ev.legalMove) {
        const m = { from: ev.squareFrom, to: ev.squareTo };
        this.pre.push(m);
        this.#preVisual(m, color, false);
        this.#preMarks();
      }
    }, color);
  }
  #preVisual({ from, to }, color, move) {
    const pos = this.cb.state.position, piece = pos.getPiece(move ? from : to);
    if (!piece) return;
    if (move) pos.movePiece(from, to);
    if (piece[1] === 'p' && to[1] === (color === 'w' ? '8' : '1')) pos.setPiece(to, color + 'q');
    if (piece[1] === 'k' && from[0] === 'e' && 'cg'.includes(to[0]) && from[1] === to[1]) {
      const r = to[1], [rf, rt] = to[0] === 'g' ? ['h' + r, 'f' + r] : ['a' + r, 'd' + r];
      if (pos.getPiece(rf) === color + 'r') pos.movePiece(rf, rt);
    }
    this.#redraw();
  }
  #preMarks() { this.cb.removeMarkers(PRE); this.pre.forEach(m => { this.cb.addMarker(PRE, m.from); this.cb.addMarker(PRE, m.to); }); }
  cancelPremoves() {
    if (!this.pre.length) return;
    this.pre = [];
    this.cb.removeMarkers(PRE);
    if (this.fen) this.#jump(this.fen);
  }
  lock() { if (this.cb.isMoveInputEnabled()) this.cb.disableMoveInput(); }
  destroy() { this.cb.destroy(); }
}
