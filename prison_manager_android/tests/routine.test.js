'use strict';

const gameUrl = new URL('../app/src/main/assets/index.html', location.href);
const results = document.querySelector('#results');
const tests = [];
const test = (name, run) => tests.push({ name, run });

function equal(actual, expected, description) {
  if (actual !== expected) {
    throw new Error(`${description}: atteso ${JSON.stringify(expected)}, ottenuto ${JSON.stringify(actual)}`);
  }
}

function save(overrides = {}) {
  return {
    grid: Array.from({ length: 9 }, () => Array(9).fill('empty')),
    cash: 1000, prisoners: 0, guards: 0, day: 1, dayTime: 0, reputation: 0,
    feed: [], inmates: [], staff: [], nextCharacterId: 1,
    dailyMeals: 0, dailyTreatments: 0, ...overrides
  };
}

async function fixture(initial) {
  const response = await fetch(gameUrl);
  if (!response.ok) throw new Error(`Caricamento gioco: HTTP ${response.status}`);
  const html = await response.text();
  const frame = document.createElement('iframe');
  frame.hidden = true;
  document.body.appendChild(frame);
  const ready = new Promise((resolve, reject) => {
    frame.onload = resolve;
    frame.onerror = () => reject(new Error('Caricamento iframe fallito'));
  });
  const seed = JSON.stringify(JSON.stringify(initial)).replace(/</g, '\\u003c');
  const bootstrap = `
    <base href="${new URL('.', gameUrl).href}">
    <script>
      (() => {
        const values = new Map([['prisonManagerSave', ${seed}]]);
        let nextFrame = 0;
        let pendingFrame = null;
        let clock = 0;
        window.testErrors = [];
        window.addEventListener('error', event => window.testErrors.push(event.message));
        Object.defineProperty(window, 'localStorage', { configurable: true, value: {
          getItem: key => values.has(String(key)) ? values.get(String(key)) : null,
          setItem: (key, value) => values.set(String(key), String(value)),
          removeItem: key => values.delete(String(key)),
          clear: () => values.clear()
        }});
        window.testStorage = values;
        Object.defineProperty(window.performance, 'now', { configurable: true, value: () => clock });
        window.requestAnimationFrame = callback => {
          pendingFrame = callback;
          return ++nextFrame;
        };
        window.cancelAnimationFrame = () => { pendingFrame = null; };
        window.advanceSimulation = seconds => {
          let remaining = seconds;
          while (remaining > 0.000001 && pendingFrame) {
            const callback = pendingFrame;
            pendingFrame = null;
            clock += 250;
            callback(clock);
            const speedText = document.querySelector('#speedLevel').textContent;
            const speed = Number(speedText.replace('×', '').replace(',', '.'));
            remaining -= 0.25 * speed;
          }
        };
      })();
    <\/script>`;
  frame.srcdoc = html.replace('<head>', `<head>${bootstrap}`);
  await ready;
  const win = frame.contentWindow;
  if (win.testErrors.length) throw new Error(win.testErrors.join('; '));
  return {
    win,
    click: selector => {
      const element = win.document.querySelector(selector);
      if (!element) throw new Error(`Elemento non trovato: ${selector}`);
      element.click();
    },
    advance: seconds => {
      win.advanceSimulation(seconds);
      if (win.testErrors.length) throw new Error(win.testErrors.join('; '));
    },
    saved: () => JSON.parse(win.testStorage.get('prisonManagerSave')),
    close: () => frame.remove()
  };
}

async function withGame(initial, run) {
  const game = await fixture(initial);
  try { await run(game); } finally { game.close(); }
}

test('il pasto viene addebitato solo all’arrivo e il contatore si salva', async () => {
  const state = save();
  state.grid[0][0] = 'cell';
  state.grid[1][1] = 'canteen';
  state.prisoners = 1;
  state.inmates = [{
    id: 'prisoner-1', type: 'prisoner', name: 'Test', personality: 'Paziente',
    mood: 70, health: 90, hunger: 70, hygiene: 90, energy: 80,
    working: false, onDuty: true, activity: 'In mensa (in viaggio)',
    x: 4, y: 4, targetX: 0.35, targetY: 1, routine: ['meal']
  }];
  await withGame(state, game => {
    equal(game.win.document.querySelector('#cash').textContent, '€ 1000', 'nessun addebito durante il viaggio');
    game.click('#speedUp');
    game.click('#speedUp');
    game.advance(4);
    equal(game.win.document.querySelector('#cash').textContent, '€ 1000', 'nessun addebito prima dell’arrivo');
    game.advance(12);
    equal(game.win.document.querySelector('#cash').textContent, '€ 965', 'addebito all’arrivo');
    equal(game.saved().dailyMeals, 1, 'pasto registrato nel salvataggio');
    equal(game.saved().inmates[0].hunger, 30, 'fame ridotta al pasto');
  });
});

test('una giornata dura 60 secondi simulati, la pausa ferma il tempo e il livello persiste', async () => {
  const initial = save({ dayTime: 59.5 });
  let saved;
  await withGame(initial, game => {
    game.click('#speedUp');
    game.click('#speedUp');
    game.advance(1);
    equal(game.saved().day, 2, 'giorno completato');
    game.click('#speed');
    game.advance(100);
    equal(game.saved().day, 2, 'giorno fermo durante la pausa');
    game.click('#resumeGame');
    game.advance(240);
    saved = game.saved();
    equal(saved.day, 6, 'cinque giornate completate');
    equal(saved.progress.level, 2, 'livello successivo raggiunto');
    equal(saved.cash, 1150, 'premio delle cinque giornate');
    game.click('#goalsButton');
    equal(game.win.document.querySelector('#goalsLevel').textContent, 'Livello 2', 'livello mostrato nell’interfaccia');
  });
  await withGame(saved, game => {
    equal(game.win.document.querySelector('#goalsButton').textContent, '★ Obiettivi · Livello 2', 'livello ripristinato');
  });
});

test('il volume regolato viene applicato e salvato separatamente', async () => {
  await withGame(save(), game => {
    game.click('#speed');
    const slider = game.win.document.querySelector('#audioVolume');
    slider.value = '35';
    slider.dispatchEvent(new game.win.Event('input', { bubbles: true }));
    slider.dispatchEvent(new game.win.Event('change', { bubbles: true }));
    equal(game.win.PrisonAmbientAudio.getVolume(), 0.35, 'volume applicato');
    equal(game.win.testStorage.get('prisonManagerAudioVolume'), '35', 'volume persistito');
  });
});

(async () => {
  const lines = [];
  let failures = 0;
  for (const { name, run } of tests) {
    try {
      await run();
      lines.push(`PASS  ${name}`);
    } catch (error) {
      failures++;
      lines.push(`FAIL  ${name}: ${error.stack || error}`);
    }
    results.textContent = lines.join('\n');
  }
  results.textContent += `\n\n${tests.length - failures}/${tests.length} test superati`;
  document.title = failures ? 'FAIL — test routine v0.8' : 'PASS — test routine v0.8';
  document.body.dataset.testResult = failures ? 'fail' : 'pass';
})();
