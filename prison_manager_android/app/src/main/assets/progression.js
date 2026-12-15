(function () {
  "use strict";

  // Persist toJSON() atomically with the game and restore it with create(saved).
  // day identifies the completed day; repeated or older days are ignored.
  // Meals, treatments and workIncome are daily deltas; other metrics are snapshots.
  var XP_PER_LEVEL = 100;
  var DAYS_TARGET = 5;
  var PREVIOUS_POOL_SIZE = 16;
  var extras = [
    { text: "Distribuisci 4 pasti", metric: "meals", target: 4, cumulative: true },
    { text: "Effettua una cura", metric: "treatments", target: 1, cumulative: true },
    { text: "Guadagna €60 con il lavoro", metric: "workIncome", target: 60, cumulative: true },
    { text: "Disponi di 3 guardie", metric: "guards", target: 3 },
    { text: "Raggiungi €15.000 in cassa", metric: "cash", target: 15000 },
    { text: "Raggiungi 12 di fama", metric: "reputation", target: 12 },
    { text: "Ospita 4 detenuti", metric: "prisoners", target: 4 },
    { text: "Ospita 8 detenuti", metric: "prisoners", target: 8 },
    { text: "Disponi di 4 guardie", metric: "guards", target: 4 },
    { text: "Distribuisci 8 pasti", metric: "meals", target: 8, cumulative: true },
    { text: "Effettua 2 cure", metric: "treatments", target: 2, cumulative: true },
    { text: "Guadagna €120 con il lavoro", metric: "workIncome", target: 120, cumulative: true },
    { text: "Raggiungi €20.000 in cassa", metric: "cash", target: 20000 },
    { text: "Raggiungi 25 di fama", metric: "reputation", target: 25 },
    { text: "Ospita 12 detenuti", metric: "prisoners", target: 12 },
    { text: "Distribuisci 12 pasti", metric: "meals", target: 12, cumulative: true },
    { text: "Costruisci la biblioteca", metric: "library", target: 1 },
    { text: "Costruisci il centro formazione", metric: "training", target: 1 },
    { text: "Guadagna €300 con il lavoro", metric: "workIncome", target: 300, cumulative: true },
    { text: "Raggiungi 40 di fama", metric: "reputation", target: 40 }
  ];

  function bounded(value, max) {
    return typeof value === "number" && Number.isFinite(value)
      ? Math.min(max, Math.max(0, Math.floor(value))) : 0;
  }

  function selected(level, legacy, poolSize) {
    var count = legacy ? 6 : poolSize;
    var index = (level - 1) % count;
    return [extras[index], extras[(index + 2) % count]];
  }

  function create(saved) {
    var valid = saved && typeof saved === "object" &&
      (saved.version === 1 || saved.version === 2 || saved.version === 3);
    // Keep an old save's current objectives until the next level.
    var legacy = !!valid && (saved.version === 1 || saved.legacy === true);
    var poolSize = valid && saved.version === 2 ? PREVIOUS_POOL_SIZE :
      valid && saved.version === 3 && (saved.poolSize === PREVIOUS_POOL_SIZE || saved.poolSize === extras.length)
        ? saved.poolSize : extras.length;
    var level = valid ? bounded(saved.level, Number.MAX_SAFE_INTEGER - 1) || 1 : 1;
    var xp = valid ? bounded(saved.xp, XP_PER_LEVEL - 1) : 0;
    var lastDay = valid ? bounded(saved.lastDay, Number.MAX_SAFE_INTEGER) : 0;
    var days = valid ? bounded(saved.days, DAYS_TARGET - 1) : 0;
    var objectives = selected(level, legacy, poolSize);
    var progress = objectives.map(function (objective, index) {
      return valid && Array.isArray(saved.progress)
        ? bounded(saved.progress[index], objective.target) : 0;
    });

    function getStatus() {
      var current = selected(level, legacy, poolSize);
      return {
        level: level,
        xp: xp,
        nextLevelXp: XP_PER_LEVEL,
        objectives: [{ text: "Completa 5 giornate", progress: days, target: DAYS_TARGET }]
          .concat(current.map(function (objective, index) {
            return { text: objective.text, progress: progress[index], target: objective.target };
          }))
      };
    }

    function completeDay(metrics) {
      var result = { reward: 0, completed: [] };
      if (!metrics || !Number.isSafeInteger(metrics.day) ||
          metrics.day <= lastDay || metrics.day <= 0) return result;
      lastDay = metrics.day;
      var gainedXp = 0;
      days++;
      if (days === DAYS_TARGET) {
        result.completed.push("Completa 5 giornate");
        result.reward += 150;
        gainedXp += XP_PER_LEVEL;
      }

      selected(level, legacy, poolSize).forEach(function (objective, index) {
        if (progress[index] >= objective.target) return;
        var amount = bounded(metrics[objective.metric], objective.target);
        progress[index] = objective.cumulative
          ? Math.min(objective.target, progress[index] + amount)
          : Math.max(progress[index], amount);
        if (progress[index] === objective.target) {
          result.completed.push(objective.text);
          result.reward += 80;
          gainedXp += 25;
        }
      });

      xp += gainedXp;
      if (xp >= XP_PER_LEVEL) {
        level += Math.floor(xp / XP_PER_LEVEL);
        xp %= XP_PER_LEVEL;
        days = 0;
        legacy = false;
        poolSize = extras.length;
        progress = [0, 0];
      }
      return result;
    }

    function toJSON() {
      return {
        version: 3, level: level, xp: xp, lastDay: lastDay,
        days: days, progress: progress.slice(), legacy: legacy, poolSize: poolSize
      };
    }

    return { completeDay: completeDay, getStatus: getStatus, toJSON: toJSON };
  }

  window.PrisonProgress = { create: create };
}());
