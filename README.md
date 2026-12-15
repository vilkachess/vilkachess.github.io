# Вилка

Шахматный сайт без подписки: пазлы, разбор партий и тренер. Всё считается в браузере, сервер и регистрация не нужны.

## Запуск

    npm install
    npm run dev        # http://localhost:5173
    npm run build      # готовый сайт в папке dist
    npm test           # проверка оценки ходов на настоящем Stockfish
    npm run data       # заново собрать базу пазлов и дебютов

Сайт: https://vilka.wasmer.app (копия: https://vilkachess.github.io/)

Каждый push в ветку `main` сам проверяет, собирает и публикует сайт (`.github/workflows/deploy.yml`).

## Что где

- `src/logic.js` – оценка ходов (бриллиант, бландер и остальные) и объяснения
- `src/engine.js` – Stockfish в Web Worker
- `src/puzzles.js`, `src/review.js`, `src/coach.js` – три раздела
- `src/games.js` – загрузка партий с chess.com и Lichess
- `scripts/fetch-data.mjs` – сборка `public/data`

## Лицензии

Код сайта – GPL-3.0 (файл `LICENSE`), потому что в него входит [Stockfish.js 19.0.2](https://github.com/nmrugg/stockfish.js/tree/v19.0.2), тоже GPL-3.0.
Фигуры – Cburnett и Rfc1394, CC BY-SA 3.0.
Пазлы и дебюты Lichess – CC0. cm-chessboard – MIT. chess.js – BSD-2-Clause. Шрифт Golos Text – OFL.
