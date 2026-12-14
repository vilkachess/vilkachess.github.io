const KEY = 'vilka';
const DEFAULTS = {
  rating: 1200, solved: 0, streak: 0, bestStreak: 0, bestRush: 0,
  seen: [], themes: {}, mistakes: [], nick: '', site: 'chesscom',
  coach: { level: 2, color: 'w', start: 'normal', talk: 'all' },
};
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* повреждённые данные: начинаем заново */ }
export const store = { ...structuredClone(DEFAULTS), ...saved };
export function save() {
  store.seen = store.seen.slice(-3000);
  store.mistakes = store.mistakes.slice(-200);
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* хранилище недоступно: играем без сохранения */ }
}
