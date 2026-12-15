const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "../app/src/main/assets/ambient-audio.js"),
  "utf8"
);

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function setup(options = {}) {
  const contexts = [];

  class AudioContext {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
      this.nodes = [];
      this.resumeCalls = 0;
      this.closeCalls = 0;
      contexts.push(this);
    }

    createGain() {
      if (options.createError) throw options.createError;
      return this.createNode(false);
    }

    createOscillator() {
      return this.createNode(true);
    }

    createNode(oscillator) {
      const node = {
        gain: {
          value: 0,
          setValueAtTime() {},
          linearRampToValueAtTime() {}
        },
        frequency: { value: 0 },
        connect() {},
        disconnect() { this.disconnected = true; }
      };
      if (oscillator) {
        node.start = function () { this.started = true; };
        node.stop = function () {
          this.stopped = true;
          if (options.stopError) throw options.stopError;
        };
      }
      this.nodes.push(node);
      return node;
    }

    async resume() {
      this.resumeCalls++;
      if (options.resumeError) throw options.resumeError;
      if (options.resumeGate) await options.resumeGate.promise;
      if (!options.remainSuspended && this.state !== "closed") this.state = "running";
    }

    async close() {
      this.closeCalls++;
      this.state = "closed";
      if (options.closeError) throw options.closeError;
    }
  }

  const window = {};
  if (!options.unavailable) {
    window[options.prefixed ? "webkitAudioContext" : "AudioContext"] = AudioContext;
  }
  vm.runInNewContext(source, { window });
  return { audio: window.PrisonAmbientAudio, contexts };
}

test("è inizialmente disattivato e stop senza avvio è innocuo", async () => {
  const { audio, contexts } = setup();
  assert.equal(audio.isPlaying(), false);
  await audio.stop();
  assert.equal(audio.isPlaying(), false);
  assert.equal(contexts.length, 0);
});

test("avvia e arresta l'audio, liberando le risorse", async () => {
  const { audio, contexts } = setup();
  await audio.start();
  assert.equal(audio.isPlaying(), true);
  assert.equal(contexts.length, 1);
  const context = contexts[0];
  const oscillators = context.nodes.filter((node) => node.started);
  assert.ok(oscillators.length > 0);

  await audio.stop();
  assert.equal(audio.isPlaying(), false);
  assert.equal(context.state, "closed");
  assert.ok(oscillators.every((node) => node.stopped));
  assert.ok(context.nodes.every((node) => node.disconnected));
});

test("avvii e stop ripetuti sono sicuri; un nuovo avvio ricrea la sessione", async () => {
  const gate = deferred();
  const { audio, contexts } = setup({ resumeGate: gate });
  const first = audio.start();
  const second = audio.start();
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].resumeCalls, 1);
  gate.resolve();
  await Promise.all([first, second]);
  await audio.start();
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].resumeCalls, 1);
  await audio.stop();
  await audio.stop();
  assert.equal(contexts[0].closeCalls, 1);
  await audio.start();
  assert.equal(contexts.length, 2);
  assert.equal(audio.isPlaying(), true);
  await audio.stop();
});

test("usa anche l'API Web Audio con prefisso WebKit", async () => {
  const { audio } = setup({ prefixed: true });
  await audio.start();
  assert.equal(audio.isPlaying(), true);
  await audio.stop();
});

test("se Web Audio non è disponibile segnala l'errore e resta disattivato", async () => {
  const { audio } = setup({ unavailable: true });
  await assert.rejects(audio.start(), /Web Audio API non disponibile/);
  assert.equal(audio.isPlaying(), false);
  await audio.stop();
});

test("propaga gli errori di creazione e ripulisce il contesto", async () => {
  const error = new Error("creazione fallita");
  const { audio, contexts } = setup({ createError: error });
  await assert.rejects(audio.start(), (actual) => actual === error);
  assert.equal(audio.isPlaying(), false);
  assert.equal(contexts[0].closeCalls, 1);
});

test("propaga il fallimento di avvio e libera le risorse", async () => {
  const error = new Error("ripresa fallita");
  const { audio, contexts } = setup({ resumeError: error });
  await assert.rejects(audio.start(), (actual) => actual === error);
  assert.equal(audio.isPlaying(), false);
  assert.equal(contexts[0].closeCalls, 1);
  assert.ok(contexts[0].nodes.every((node) => node.disconnected));
});

test("se la ripresa non attiva il contesto segnala il mancato avvio", async () => {
  const { audio, contexts } = setup({ remainSuspended: true });
  await assert.rejects(audio.start(), /Impossibile avviare l'audio/);
  assert.equal(audio.isPlaying(), false);
  assert.equal(contexts[0].closeCalls, 1);
});

test("propaga gli errori di pulizia insieme all'errore di avvio", async () => {
  const startError = new Error("ripresa fallita");
  const closeError = new Error("chiusura fallita");
  const { audio } = setup({ resumeError: startError, closeError });
  await assert.rejects(audio.start(), (error) =>
    error.errors && error.errors.includes(startError) && error.errors.includes(closeError)
  );
  assert.equal(audio.isPlaying(), false);
});

test("propaga gli errori di arresto senza impedire la pulizia", async () => {
  const error = new Error("arresto fallito");
  const { audio, contexts } = setup({ stopError: error });
  await audio.start();
  await assert.rejects(audio.stop(), (actual) =>
    actual === error || (actual.errors && actual.errors.includes(error))
  );
  assert.equal(audio.isPlaying(), false);
  assert.equal(contexts[0].closeCalls, 1);
  assert.ok(contexts[0].nodes.every((node) => node.disconnected));
});

test("stop annulla un avvio in attesa senza attendere la ripresa", async () => {
  const gate = deferred();
  const { audio, contexts } = setup({ resumeGate: gate });
  const starting = audio.start();
  const rejected = assert.rejects(starting, /Avvio audio annullato/);
  await audio.stop();
  await rejected;
  assert.equal(audio.isPlaying(), false);
  assert.equal(contexts[0].closeCalls, 1);

  const restarting = audio.start();
  gate.resolve();
  await restarting;
  assert.equal(audio.isPlaying(), true);
  assert.equal(contexts.length, 2);
  await audio.stop();
});
