import { Chessboard, INPUT_EVENT_TYPE, BORDER_TYPE } from 'cm-chessboard/src/Chessboard.js';
import { Markers } from 'cm-chessboard/src/extensions/markers/Markers.js';
import { Arrows } from 'cm-chessboard/src/extensions/arrows/Arrows.js';
import { PromotionDialog, PROMOTION_DIALOG_RESULT_TYPE } from 'cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js';
import { GRADES } from './logic.js';

const LAST = { class: 'mark-last', slice: 'markerSquare' };
const HINT = { class: 'mark-hint', slice: 'markerSquare' };
const CHECK = { class: 'mark-check', slice: 'markerSquare' };
const PICK = { class: 'mark-pick', slice: 'markerSquare' };
const ARROW = { class: 'arrow-best' };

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
  }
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
    const done = animated && !fast && !document.hidden ? this.cb.setPosition(chess.fen(), true) : this.#jump(chess.fen());
    if (last) { this.cb.addMarker(LAST, last.from); this.cb.addMarker(LAST, last.to); }
    if (chess.inCheck()) this.cb.addMarker(CHECK, chess.findPiece({ type: 'k', color: chess.turn() })[0]);
    if (last && grade) this.setBadge(last.to, grade);
    // Если браузер приостановил отрисовку, игра всё равно идёт дальше
    return Promise.race([done, new Promise(r => setTimeout(r, 600))]);
  }
  /** Мгновенная смена позиции: библиотека даже без анимации ждёт кадров отрисовки, а в скрытой вкладке их нет. */
  #jump(fen) {
    const { state, view, positionAnimationsQueue: queue } = this.cb;
    state.position.setFen(fen);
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
  /** Разрешить ход цветом color; onMove получает {from,to,promotion}. */
  input(chess, color, onMove) {
    this.lock();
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
  lock() { if (this.cb.isMoveInputEnabled()) this.cb.disableMoveInput(); }
  destroy() { this.cb.destroy(); }
}
