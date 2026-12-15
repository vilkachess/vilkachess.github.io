import '@fontsource-variable/golos-text/wght.css';
import './style.css';
import { $ } from './ui.js';
import { store, save } from './store.js';
import { T, setLang, guessLang } from './i18n.js';
import { puzzles } from './puzzles.js';
import { review } from './review.js';
import { coach } from './coach.js';

const pages = { puzzles, review, coach };

/** Шапка и подвал на текущем языке. */
function shell() {
  document.title = T('Вилка: шахматы без подписки', 'Vilka: free chess training');
  document.querySelector('meta[name=description]').content = T('Пазлы, разбор партий и тренер по шахматам. Бесплатно, без регистрации.', 'Chess puzzles, game review and a coach. Free, no sign-up.');
  $('#brand').textContent = T('Вилка', 'Vilka');
  $('.logo').setAttribute('aria-label', T('Вилка, на главную', 'Vilka, home'));
  const [p, r, c] = document.querySelectorAll('#nav a');
  p.textContent = T('Пазлы', 'Puzzles'); r.textContent = T('Разбор партий', 'Game review'); c.textContent = T('Тренер', 'Coach');
  const other = T('en', 'ru');
  $('#lang').textContent = other === 'en' ? 'English' : 'Русский';
  $('#lang').lang = other;
  $('#footer').innerHTML = T(
    'Движок <a href="https://github.com/nmrugg/stockfish.js">Stockfish</a> (GPL-3.0), пазлы и дебюты из <a href="https://database.lichess.org/">открытой базы Lichess</a> (CC0), доска <a href="https://github.com/shaack/cm-chessboard">cm-chessboard</a>, фигуры <a href="https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces/Standard">Cburnett</a> (CC BY-SA 3.0). <a href="https://github.com/vilkachess/vilkachess.github.io">Исходный код</a> (GPL-3.0). Прогресс хранится только в этом браузере.',
    'Engine <a href="https://github.com/nmrugg/stockfish.js">Stockfish</a> (GPL-3.0), puzzles and openings from the <a href="https://database.lichess.org/">open Lichess database</a> (CC0), board <a href="https://github.com/shaack/cm-chessboard">cm-chessboard</a>, pieces <a href="https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces/Standard">Cburnett</a> (CC BY-SA 3.0). <a href="https://github.com/vilkachess/vilkachess.github.io">Source code</a> (GPL-3.0). Your progress is stored only in this browser.');
}
store.lang ??= guessLang();
setLang(store.lang);
shell();
$('#lang').addEventListener('click', () => {
  store.lang = T('en', 'ru'); save();
  setLang(store.lang); shell(); route();
});
let current;

export function route() {
  const [name, query = ''] = location.hash.slice(1).split('?');
  const page = pages[name] ? name : 'puzzles';
  current?.abort();
  current = new AbortController();
  document.querySelectorAll('#nav a').forEach(a =>
    a.hash === '#' + page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const app = $('#app');
  app.className = page;
  app.innerHTML = '';
  pages[page](app, current.signal, new URLSearchParams(query));
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();
