export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const wait = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Отменено', 'AbortError')); }, { once: true });
});
/** Обработчик кликов по элементам с data-do */
export function actions(root, map, signal) {
  root.addEventListener('click', e => {
    const el = e.target.closest('[data-do]');
    if (el && !el.disabled && root.contains(el)) map[el.dataset.do]?.(el);
  }, { signal });
}
