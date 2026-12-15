import { T } from './i18n.js';
// Обёртка над Stockfish в Web Worker. Задания выполняются по очереди.
export function parseInfo(line) {
  if (!line.startsWith('info ') || !line.includes(' pv ') || / (lower|upper)bound /.test(line)) return null;
  const s = line.match(/ score (cp|mate) (-?\d+)/);
  if (!s) return null;
  return {
    depth: Number(line.match(/ depth (\d+)/)[1]),
    n: Number(line.match(/ multipv (\d+)/)?.[1] || 1),
    [s[1]]: Number(s[2]),
    pv: line.split(' pv ')[1].trim().split(' '),
  };
}

class Engine {
  #worker; #ready; #chain = Promise.resolve(); #onLine = () => {}; #options = {};

  #start() {
    return this.#ready ??= new Promise((resolve, reject) => {
      this.#worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`);
      this.#worker.onerror = e => reject(new Error(T('Движок не загрузился: ', 'The engine failed to load: ') + (e.message || T('неизвестная ошибка', 'unknown error'))));
      this.#worker.onmessage = ({ data }) => {
        const line = String(data);
        if (line === 'uciok') { this.#send('setoption name Hash value 32'); this.#send('isready'); }
        if (line === 'readyok') resolve();
        this.#onLine(line);
      };
      this.#send('uci');
    });
  }
  #send(cmd) { this.#worker.postMessage(cmd); }
  #set(name, value) {
    if (this.#options[name] === value) return;
    this.#options[name] = value;
    this.#send(`setoption name ${name} value ${value}`);
  }

  /** Возвращает варианты [{cp|mate, pv, depth}], лучший первым. Отменяется через signal. */
  analyse(fen, { depth = 12, lines = 1, movetime, elo, signal } = {}) {
    const job = this.#chain.then(async () => {
      if (signal?.aborted) throw new DOMException('Отменено', 'AbortError');
      await this.#start();
      this.#set('MultiPV', lines);
      this.#set('UCI_LimitStrength', elo ? 'true' : 'false');
      if (elo) this.#set('UCI_Elo', elo);
      return new Promise((resolve, reject) => {
        const found = [];
        const stop = () => this.#send('stop');
        signal?.addEventListener('abort', stop, { once: true });
        this.#onLine = line => {
          const info = parseInfo(line);
          if (info) found[info.n - 1] = info;
          if (!line.startsWith('bestmove')) return;
          this.#onLine = () => {};
          signal?.removeEventListener('abort', stop);
          if (signal?.aborted) return reject(new DOMException('Отменено', 'AbortError'));
          const result = found.filter(Boolean);
          const move = line.split(' ')[1];
          result.bestmove = move === '(none)' ? null : move;
          resolve(result);
        };
        this.#send(`position fen ${fen}`);
        this.#send(movetime ? `go movetime ${movetime} depth ${depth}` : `go depth ${depth}`);
      });
    });
    this.#chain = job.catch(() => {});
    return job;
  }
}

export const engine = new Engine();

const crew = [engine];
/** Считает много позиций сразу на нескольких движках. Результаты в том же порядке. */
export async function analyseMany(fens, options, onEach) {
  const size = Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  while (crew.length < size) crew.push(new Engine());
  const out = [];
  let next = 0, done = 0;
  await Promise.all(crew.map(async e => {
    while (next < fens.length) {
      const i = next++;
      out[i] = fens[i] ? await e.analyse(fens[i], options) : [];
      onEach(++done);
    }
  }));
  return out;
}
