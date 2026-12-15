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
  frame.srcdoc = html.replace('<head>', `<head>${bootstrap}`).replace(
    '      startAnimation();\n    })();',
    '      window.testMovement = { inmates, staff, queueService, grid };\n      startAnimation();\n    })();'
  );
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

function person(type, overrides = {}) {
  return {
    id: `${type}-1`, type, name: 'Test', personality: 'Paziente',
    mood: 70, health: 90, hunger: 70, hygiene: 90, energy: 80,
    working: false, onDuty: true, x: 2, y: 4, targetX: 8, targetY: 8, routine: [],
    ...overrides
  };
}

test('passeggiata locale e pattuglia seguono tappe ripetibili anche da vecchi salvataggi', async () => {
  const state = save({ prisoners: 1, guards: 1 });
  state.grid[4][4] = 'yard';
  state.grid[0][0] = 'cell';
  state.inmates = [person('prisoner')];
  state.staff = [person('guard', { x: 1, y: 1 })];
  const sequence = async () => {
    const seen = [[], []];
    await withGame(state, game => {
      const characters = [game.win.testMovement.inmates[0], game.win.testMovement.staff[0]];
      for (let i = 0; i < 160; i++) {
        characters.forEach((character, index) => {
          const target = `${character.targetX},${character.targetY}`;
          if (seen[index].at(-1) !== target) seen[index].push(target);
        });
        game.advance(0.25);
      }
    });
    return seen;
  };
  const first = await sequence();
  equal(JSON.stringify(await sequence()), JSON.stringify(first), 'sequenze identiche');
  if (first[0].length < 3 || first[1].length < 3) throw new Error('mancano tappe successive');
  first[0].forEach(target => {
    const [x, y] = target.split(',').map(Number);
    equal(Math.abs(x - 4) + Math.abs(y - 4), 1, 'tappa adiacente al cortile');
  });
  equal(first[1].slice(0, 3).join(';'), '1,1;7,1;7,7', 'sequenza di pattuglia');
});

test('i nuovi personaggi si dispongono in celle libere e su tappe diverse', async () => {
  const state = save({ prisoners: 4, guards: 3 });
  state.grid[4][4] = 'cell';
  state.grid[4][5] = 'cell';
  state.grid[3][4] = 'guard';
  await withGame(state, game => {
    const inmates = game.win.testMovement.inmates;
    const staff = game.win.testMovement.staff;
    const actors = [...inmates, ...staff];
    const positions = actors.map(character => `${Math.round(character.x)},${Math.round(character.y)}`);
    const targets = inmates.map(character => `${character.targetX},${character.targetY}`);
    if (new Set(positions).size !== actors.length) throw new Error('personaggi sovrapposti alla nascita');
    if (new Set(targets).size < 2) throw new Error('detenuti diretti tutti alla stessa tappa');
    actors.forEach(character => {
      equal(state.grid[Math.round(character.y)][Math.round(character.x)], 'empty', 'spawn fuori dagli edifici');
    });
  });
});

test('un percorso aggira edifici e il pasto si completa solo dopo il viaggio', async () => {
  const state = save({ prisoners: 1 });
  state.grid[4][4] = 'cell';
  state.grid[4][6] = 'canteen';
  state.inmates = [person('prisoner', { routine: ['meal'] })];
  await withGame(state, game => {
    const walker = game.win.testMovement.inmates[0];
    let detour = false;
    for (let i = 0; i < 120 && walker.routine.length; i++) {
      game.advance(0.25);
      const x = Math.round(walker.x), y = Math.round(walker.y);
      equal(state.grid[y][x], 'empty', 'nessun attraversamento di edifici');
      if (y !== 4) detour = true;
      if (walker.routine.length) equal(game.win.document.querySelector('#cash').textContent, '€ 1000', 'nessun costo anticipato');
    }
    equal(detour, true, 'deviazione attorno all’ostacolo');
    equal(walker.routine.length, 0, 'servizio completato');
    equal(game.saved().dailyMeals, 1, 'pasto registrato');
    equal(game.win.document.querySelector('#cash').textContent, '€ 965', 'costo all’arrivo');
  });
});

test('destinazioni di lavoro e fuori turno e recupero dei salvataggi in un edificio', async () => {
  const state = save({ prisoners: 1, guards: 1 });
  state.grid[3][3] = 'workshop';
  state.grid[6][6] = 'guard';
  state.inmates = [person('prisoner', { x: 3, y: 3, working: true })];
  state.staff = [person('guard', { onDuty: false })];
  await withGame(state, game => {
    const worker = game.win.testMovement.inmates[0];
    const guard = game.win.testMovement.staff[0];
    equal(state.grid[Math.round(worker.y)][Math.round(worker.x)], 'empty', 'posizione legacy recuperata');
    equal(worker.activity, 'Manutenzione', 'attività lavoratore');
    equal(Math.abs(worker.targetX - 3) + Math.abs(worker.targetY - 3), 1, 'destinazione officina');
    equal(guard.activity, 'Fuori turno', 'guardia fuori turno');
    equal(Math.abs(guard.targetX - 6) + Math.abs(guard.targetY - 6), 1, 'destinazione blocco guardie');
  });
});

test('una costruzione durante il viaggio provoca un nuovo percorso', async () => {
  const state = save({ prisoners: 1 });
  state.grid[4][6] = 'canteen';
  state.inmates = [person('prisoner', { routine: ['meal'] })];
  await withGame(state, game => {
    const walker = game.win.testMovement.inmates[0];
    game.advance(1);
    game.win.testMovement.grid[4][4] = 'cell';
    let detour = false;
    for (let i = 0; i < 120 && walker.routine.length; i++) {
      game.advance(0.25);
      const x = Math.round(walker.x), y = Math.round(walker.y);
      equal(game.win.testMovement.grid[y][x], 'empty', 'nuovo ostacolo evitato');
      if (y !== 4) detour = true;
    }
    equal(detour, true, 'deviazione ricalcolata');
    equal(walker.routine.length, 0, 'pasto completato');
  });
});

test('cure, doccia e riposo restano in coda con effetti e costi invariati', async () => {
  const state = save({ prisoners: 1 });
  state.grid[1][0] = 'infirmary';
  state.grid[1][2] = 'showers';
  state.grid[2][1] = 'cell';
  state.inmates = [person('prisoner', {
    x: 1, y: 1, health: 50, hygiene: 40, energy: 40,
    routine: ['medical', 'shower', 'rest']
  })];
  await withGame(state, game => {
    const walker = game.win.testMovement.inmates[0];
    game.advance(25);
    equal(walker.routine.length, 0, 'servizi completati');
    equal(walker.health, 80, 'cure');
    equal(walker.hygiene, 80, 'doccia');
    equal(walker.energy, 65, 'riposo');
    equal(game.win.document.querySelector('#cash').textContent, '€ 900', 'costo cure');
    equal(game.saved().dailyTreatments, 1, 'cura registrata');
  });
});

test('nascita presso le celle e servizio isolato non raggiungibile', async () => {
  const state = save({ prisoners: 1 });
  state.grid[3][2] = 'cell';
  state.grid[4][7] = 'canteen';
  for (let y = 0; y < 9; y++) state.grid[y][4] = 'guard';
  await withGame(state, game => {
    const walker = game.win.testMovement.inmates[0];
    equal(Math.abs(walker.x - 2) + Math.abs(walker.y - 3), 1, 'nascita presso la cella');
    equal(Math.abs(walker.targetX - 2) + Math.abs(walker.targetY - 3), 1, 'passeggiata presso la cella');
    equal(game.win.testMovement.queueService(walker, 'meal'), false, 'mensa isolata non disponibile');
    game.advance(20);
    equal(walker.x < 4, true, 'il detenuto resta nella zona raggiungibile');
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
