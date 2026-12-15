const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../app/src/main/assets/progression.js"), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context);
const create = context.window.PrisonProgress.create;
const plain = value => JSON.parse(JSON.stringify(value));

test("i giorni soli superano 200 livelli e mostrano tutte le varianti", () => {
  const progress = create();
  const choices = new Set();
  let totalReward = 0;
  for (let day = 1; day <= 1005; day++) {
    const status = progress.getStatus();
    assert.equal(status.objectives.length, 3);
    for (const objective of status.objectives.slice(1)) choices.add(objective.text);
    const result = progress.completeDay({ day });
    assert.ok(Number.isInteger(result.reward) && result.reward >= 0);
    totalReward += result.reward;
  }
  assert.equal(progress.getStatus().level, 202);
  assert.equal(progress.getStatus().xp, 0);
  assert.equal(progress.getStatus().nextLevelXp, 100);
  assert.equal(totalReward, 30150);
  assert.deepEqual([...choices].sort(), [
    "Distribuisci 4 pasti", "Effettua una cura", "Guadagna €60 con il lavoro",
    "Disponi di 3 guardie", "Raggiungi €15.000 in cassa", "Raggiungi 12 di fama",
    "Ospita 4 detenuti", "Ospita 8 detenuti", "Disponi di 4 guardie",
    "Distribuisci 8 pasti", "Effettua 2 cure", "Guadagna €120 con il lavoro",
    "Raggiungi €20.000 in cassa", "Raggiungi 25 di fama",
    "Ospita 12 detenuti", "Distribuisci 12 pasti",
    "Costruisci la biblioteca", "Costruisci il centro formazione",
    "Guadagna €300 con il lavoro", "Raggiungi 40 di fama"
  ].sort());
});

test("le nuove varianti si completano con soglie raggiungibili", () => {
  const cases = [
    ["prisoners", 4, false], ["prisoners", 8, false], ["guards", 4, false],
    ["meals", 8, true], ["treatments", 2, true], ["workIncome", 120, true],
    ["cash", 20000, false], ["reputation", 25, false],
    ["prisoners", 12, false], ["meals", 12, true],
    ["library", 1, false], ["training", 1, false],
    ["workIncome", 300, true], ["reputation", 40, false]
  ];
  cases.forEach(([metric, target, cumulative], index) => {
    const progress = create({
      version: index >= 10 ? 3 : 2,
      poolSize: index >= 10 ? 20 : 16,
      level: index + 7, xp: 0, lastDay: 0, days: 0, progress: [0, 0]
    });
    const objective = progress.getStatus().objectives[1];
    assert.equal(objective.target, target);
    assert.equal(progress.completeDay({ day: 1, [metric]: target - 1 }).reward, 0);
    const result = progress.completeDay({ day: 2, [metric]: cumulative ? 1 : target });
    assert.equal(result.reward, 80);
    assert.deepEqual(plain(result.completed), [objective.text]);
    assert.equal(progress.completeDay({ day: 3, [metric]: target }).reward, 0);
  });
});

test("obiettivi cumulativi e istantanei si completano una volta per livello", () => {
  const progress = create();
  let result = progress.completeDay({ day: 1, meals: 2, workIncome: 15 });
  assert.equal(result.reward, 0);
  assert.deepEqual(plain(progress.getStatus().objectives.map(o => o.progress)), [1, 2, 15]);
  result = progress.completeDay({ day: 2, meals: 2, workIncome: 45 });
  assert.equal(result.reward, 160);
  assert.equal(result.completed.length, 2);
  assert.equal(progress.getStatus().xp, 50);
  assert.equal(progress.completeDay({ day: 3, meals: 20, workIncome: 100 }).reward, 0);
  progress.completeDay({ day: 4 });
  result = progress.completeDay({ day: 5 });
  assert.equal(result.reward, 150);
  assert.equal(progress.getStatus().level, 2);
  assert.equal(progress.getStatus().xp, 50);

  result = progress.completeDay({ day: 6, treatments: 1, guards: 3 });
  assert.equal(result.reward, 160);
  assert.equal(progress.getStatus().level, 3);
  assert.equal(progress.getStatus().xp, 0);
});

test("ripristino conserva progressi e impedisce ricompense duplicate o giorni precedenti", () => {
  const first = create();
  first.completeDay({ day: 10, meals: 4, workIncome: 20 });
  const saved = plain(first.toJSON());
  const restored = create(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(plain(restored.getStatus()), plain(first.getStatus()));
  assert.deepEqual(plain(restored.completeDay({ day: 10, meals: 4, workIncome: 100 })), {
    reward: 0, completed: []
  });
  assert.equal(restored.completeDay({ day: 9, workIncome: 100 }).reward, 0);
  assert.equal(restored.completeDay({ day: 11, meals: 4, workIncome: 40 }).reward, 80);
  assert.equal(restored.completeDay({ day: 12, meals: 4, workIncome: 40 }).reward, 0);
  saved.progress[0] = 0;
  const exposed = restored.toJSON();
  exposed.progress[0] = 0;
  assert.equal(restored.getStatus().objectives[1].progress, 4);
});

test("bonus simultanei preservano tutti gli XP anche oltre due soglie", () => {
  const progress = create({ version: 1, level: 1, xp: 75, lastDay: 4, days: 4, progress: [0, 0] });
  const result = progress.completeDay({ day: 5, meals: 4, workIncome: 60 });
  assert.equal(result.reward, 310);
  assert.equal(result.completed.length, 3);
  assert.equal(progress.getStatus().level, 3);
  assert.equal(progress.getStatus().xp, 25);
});

test("i valori istantanei conservano il massimo e non si sommano tra giorni", () => {
  const progress = create({ version: 1, level: 4, xp: 0, lastDay: 0, days: 0, progress: [0, 0] });
  assert.equal(progress.completeDay({ day: 1, guards: 2, reputation: 7 }).reward, 0);
  assert.equal(progress.completeDay({ day: 2, guards: 1, reputation: 6 }).reward, 0);
  assert.deepEqual(plain(progress.getStatus().objectives.map(o => o.progress)), [2, 2, 7]);
  const result = progress.completeDay({ day: 3, guards: 3, reputation: 12 });
  assert.equal(result.reward, 160);
  assert.equal(result.completed.length, 2);
});

test("migra gli obiettivi v1 in corso senza duplicare ricompense", () => {
  const old = {
    version: 1, level: 5, xp: 25, lastDay: 19, days: 3, progress: [15000, 2]
  };
  let progress = create(old);
  assert.deepEqual(plain(progress.getStatus().objectives.slice(1)), [
    { text: "Raggiungi €15.000 in cassa", progress: 15000, target: 15000 },
    { text: "Distribuisci 4 pasti", progress: 2, target: 4 }
  ]);
  progress = create(plain(progress.toJSON()));
  assert.equal(progress.completeDay({ day: 19, cash: 20000, meals: 4 }).reward, 0);
  assert.equal(progress.completeDay({ day: 20, cash: 20000, meals: 2 }).reward, 80);
  assert.equal(progress.completeDay({ day: 21, cash: 20000, meals: 4 }).reward, 150);
  assert.equal(progress.getStatus().level, 6);
  assert.equal(progress.getStatus().objectives[2].text, "Ospita 8 detenuti");
  assert.deepEqual(plain(create(plain(progress.toJSON())).getStatus()), plain(progress.getStatus()));
});

test("mantiene gli obiettivi dei salvataggi v0.7 fino al livello successivo", () => {
  const progress = create({
    version: 2, level: 17, xp: 75, lastDay: 1, days: 0, progress: [2, 0]
  });
  assert.equal(progress.getStatus().objectives[1].text, "Distribuisci 4 pasti");
  assert.equal(progress.getStatus().objectives[1].progress, 2);
  assert.equal(progress.completeDay({ day: 2, meals: 2 }).reward, 80);
  assert.equal(progress.getStatus().level, 18);
  assert.equal(progress.getStatus().objectives[1].text, "Costruisci il centro formazione");
  assert.equal(progress.toJSON().poolSize, 20);
});

test("salvataggi vecchi, valori non finiti e giorni invalidi non alterano lo stato", () => {
  const progress = create({ cash: 100, day: 100 });
  const initial = plain(progress.toJSON());
  for (const day of [undefined, NaN, Infinity, -1, 0, 1.5, "1"]) {
    assert.equal(progress.completeDay({ day, meals: 100 }).reward, 0);
  }
  assert.deepEqual(plain(progress.toJSON()), initial);
  progress.completeDay({ day: 1, meals: NaN, workIncome: Infinity });
  assert.deepEqual(plain(progress.getStatus().objectives.map(o => o.progress)), [1, 0, 0]);
  const restored = create({
    version: 1, level: NaN, xp: Infinity, lastDay: -1,
    days: NaN, progress: [Infinity, NaN]
  });
  assert.deepEqual(plain(restored.getStatus()), plain(create().getStatus()));
  assert.equal(restored.toJSON().lastDay, 0);
});
