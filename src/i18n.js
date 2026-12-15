// Язык интерфейса: русский или английский. T(ru, en) возвращает строку на текущем языке.
export let lang = 'ru';
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'ru';
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}
export const T = (ru, en) => lang === 'en' ? en : ru;
/** Язык по умолчанию: русский для русскоязычных браузеров, иначе английский. */
export const guessLang = () => /^(ru|uk|be|kk)\b/i.test(globalThis.navigator?.language || 'ru') ? 'ru' : 'en';
