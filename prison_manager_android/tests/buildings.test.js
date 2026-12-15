'use strict';

const gameUrl = new URL('../app/src/main/assets/index.html', location.href);
const results = document.querySelector('#results');
const tests = [];
const test = (name, run) => tests.push({ name, run });

function equal(actual, expected, description) {
  if (actual !== expected) throw new Error(`${description}: atteso ${JSON.stringify(expected)}, ottenuto ${JSON.stringify(actual)}`);
}

function assert(value, description) {
  if (!value) throw new Error(description);
}

function save(overrides = {}) {
  return {
    grid: Array.from({ length: 9 }, () => Array(9).fill('empty')),
    cash: 10000, prisoners: 0, guards: 0, day: 1, dayTime: 0, reputation: 0,
    feed: [], inmates: [], staff: [], nextCharacterId: 1, ...overrides
  };
}

function progress(level, days = 0) {
  return { version: 3, poolSize: 20, level, xp: 0, lastDay: 0, days, progress: [0, 0] };
}

function person(type, overrides = {}) {
  return {
    id: `${type}-1`, type, name: 'Test', personality: 'Paziente',
    mood: 70, health: 90, hunger: 10, hygiene: 90, energy: 90,
    working: false, onDuty: true, activity: 'Passeggiata',
    x: 4, y: 4, targetX: 4, targetY: 4, routine: [], ...overrides
  };
}

async function fixture(initial) {
  const response = await fetch(gameUrl);
  if (!response.ok) throw new Error(`Caricamento gioco: HTTP ${response.status}`);
  const html = await response.text();
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;left:-2000px;top:0;width:1200px;height:800px';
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
        let pendingFrame = null, clock = 0;
        Math.random = () => 0.99;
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
        window.requestAnimationFrame = callback => { pendingFrame = callback; return 1; };
        window.cancelAnimationFrame = () => { pendingFrame = null; };
        window.advanceSimulation = seconds => {
          while (seconds > 0.000001 && pendingFrame) {
            const callback = pendingFrame;
            pendingFrame = null;
            clock += 250;
            callback(clock);
            seconds -= 0.25;
          }
        };
      })();
    <\/script>`;
  frame.srcdoc = html.replace('<head>', `<head>${bootstrap}`);
  await ready;
  const win = frame.contentWindow;
  const errors = () => { if (win.testErrors.length) throw new Error(win.testErrors.join('; ')); };
  errors();
  return {
    win,
    click: selector => {
      const element = win.document.querySelector(selector);
      if (!element) throw new Error(`Elemento non trovato: ${selector}`);
      element.click();
      errors();
    },
    build: (type, x, y) => {
      win.document.querySelector(`[data-build="${type}"]`).click();
      const canvas = win.document.querySelector('#game');
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / (9 * 62), rect.height / (9 * 36)) * 0.9;
      canvas.dispatchEvent(new win.PointerEvent('pointerdown', {
        clientX: rect.left + rect.width / 2 + (x - y) * 31 * scale,
        clientY: rect.top + rect.height * 0.19 + (x + y) * 17 * scale
      }));
      errors();
    },
    advance: seconds => { win.advanceSimulation(seconds); errors(); },
    saved: () => JSON.parse(win.testStorage.get('prisonManagerSave')),
    close: () => frame.remove()
  };
}

async function withGame(initial, run) {
  const game = await fixture(initial);
  try { await run(game); } finally { game.close(); }
}

test('sblocchi di livello, prezzi, costruzione e persistenza', async () => {
  await withGame(save(), game => {
    assert(game.win.document.querySelector('[data-build="library"]').disabled, 'biblioteca bloccata');
    assert(game.win.document.querySelector('[data-build="training"]').disabled, 'centro bloccato');
    assert(game.win.document.querySelector('[data-build="library"] small').textContent.includes('umore detenuti +2/giorno'), 'effetto biblioteca visibile');
    assert(game.win.document.querySelector('[data-build="training"] small').textContent.includes('lavoro +€5 per operaio'), 'effetto centro visibile');
    assert(game.win.document.querySelector('#progressHint').textContent.includes('Biblioteca al livello 3'), 'hint biblioteca');
  });
  for (const [level, type, price, locked] of [[3, 'library', 3500, true], [5, 'training', 5000, false]]) {
    await withGame(save({ progress: progress(level) }), game => {
      equal(game.win.document.querySelector('[data-build="library"]').disabled, false, 'biblioteca sbloccata');
      equal(game.win.document.querySelector('[data-build="training"]').disabled, locked, 'sblocco centro');
      assert(game.win.document.querySelector(`[data-build="${type}"] small`).textContent.includes(type === 'library' ? 'umore detenuti +2/giorno' : 'lavoro +€5 per operaio'), 'effetto visibile dopo lo sblocco');
      game.build(type, 4, 4);
      equal(game.saved().grid[4][4], type, 'edificio costruito');
      equal(game.saved().cash, 10000 - price, 'costo costruzione');
    });
  }
});

test('notifiche quando il livello attraversa le soglie', async () => {
  for (const [level, type, name] of [[2, 'library', 'Biblioteca'], [4, 'training', 'Centro formazione']]) {
    await withGame(save({ dayTime: 59.5, progress: progress(level, 4) }), game => {
      assert(game.win.document.querySelector(`[data-build="${type}"]`).disabled, 'prima della soglia');
      game.advance(0.5);
      equal(game.saved().progress.level, level + 1, 'nuovo livello');
      equal(game.win.document.querySelector(`[data-build="${type}"]`).disabled, false, 'sbloccato subito');
      assert(game.saved().feed.some(line => line.includes(`Nuovo edificio sbloccato: ${name}`)), 'notifica');
    });
  }
});

test('biblioteca migliora solo detenuti, limite 100 e upkeep per edificio', async () => {
  const state = save({ dayTime: 59.5, prisoners: 2, guards: 1,
    inmates: [person('prisoner'), person('prisoner', { id: 'prisoner-2', mood: 99 })],
    staff: [person('guard')] });
  state.grid[0][0] = 'library';
  state.grid[0][1] = 'library';
  await withGame(state, game => {
    game.advance(0.5);
    const saved = game.saved();
    equal(saved.inmates[0].mood, 72, 'bonus non cumulabile');
    equal(saved.inmates[1].mood, 100, 'umore limitato');
    equal(saved.staff[0].mood, 70, 'guardia invariata');
    equal(saved.cash, 10000 + 130 - 24 - 45 - 50, 'economia giornaliera');
  });
});

test('formazione richiede officina e un lavoratore idoneo', async () => {
  for (const [workshop, training, expectedWork, expenses] of [
    [true, false, 15, 35], [true, true, 20, 75], [false, true, 0, 40]
  ]) {
    const state = save({ dayTime: 59.5, prisoners: 2, inmates: [
      person('prisoner', { working: true }),
      person('prisoner', { id: 'prisoner-2', working: true, health: 20 })
    ] });
    if (workshop) state.grid[0][0] = 'workshop';
    if (training) state.grid[0][1] = 'training';
    await withGame(state, game => {
      game.click('#openSituation');
      equal(game.win.document.querySelector('#situationIncome').textContent, `€${130 + expectedWork}`, 'previsione entrate');
      equal(game.win.document.querySelector('#situationExpenses').textContent, `€${24 + expenses}`, 'previsione spese');
      game.click('#closeSituation');
      game.advance(0.5);
      equal(game.saved().cash, 10000 + 130 + expectedWork - 24 - expenses, 'bilancio effettivo');
    });
  }
});

test('obiettivi ricevono proprietà biblioteca e centro formazione', async () => {
  for (const [level, type, title] of [[15, 'library', 'Costruisci la biblioteca'], [16, 'training', 'Costruisci il centro formazione']]) {
    const state = save({ dayTime: 59.5, progress: progress(level) });
    state.grid[0][0] = type;
    await withGame(state, game => {
      game.advance(0.5);
      equal(game.saved().progress.progress[1], 1, 'obiettivo registrato');
      assert(game.saved().feed.some(line => line.includes(title)), 'premio obiettivo notificato');
      equal(game.saved().cash, 10000 - (type === 'library' ? 25 : 40) + 80, 'premio obiettivo accreditato');
    });
  }
});

(async () => {
  const lines = [];
  let failures = 0;
  for (const { name, run } of tests) {
    try { await run(); lines.push(`PASS  ${name}`); }
    catch (error) { failures++; lines.push(`FAIL  ${name}: ${error.stack || error}`); }
    results.textContent = lines.join('\n');
  }
  results.textContent += `\n\n${tests.length - failures}/${tests.length} test superati`;
  document.title = failures ? 'FAIL — test edifici v0.8' : 'PASS — test edifici v0.8';
  document.body.dataset.testResult = failures ? 'fail' : 'pass';
})();
