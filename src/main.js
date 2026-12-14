import '@fontsource-variable/golos-text/wght.css';
import './style.css';
import { $ } from './ui.js';
import { puzzles } from './puzzles.js';
import { review } from './review.js';
import { coach } from './coach.js';

const pages = { puzzles, review, coach };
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
