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
      this.destination = { inputs: [] };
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
        inputs: [],
        gain: {
          value: 0,
          inputs: [],
          events: [],
          setValueAtTime(value, time) { this.events.push({ value, time }); },
          linearRampToValueAtTime(value, time) { this.events.push({ value, time }); },
          setTargetAtTime(value, time, timeConstant) {
            this.target = { value, time, timeConstant };
            this.value = value;
          }
        },
        frequency: { value: 0 },
        connect(target) { target.inputs.push(this); },
        disconnect() { this.disconnected = true; }
      };
      node.oscillator = oscillator;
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

function sample(node, time) {
  if (node.oscillator) {
    return node.started ? Math.sin(2 * Math.PI * node.frequency.value * time) : 0;
  }
  const input = node.inputs.reduce((sum, source) => sum + sample(source, time), 0);
  if (!node.gain) return input;
  const param = node.gain;
  let value = param.value;
  if (param.events.length) {
    const first = param.events[0];
    const last = param.events[param.events.length - 1];
    const position = Math.max(0, Math.min(1, (time - first.time) / (last.time - first.time)));
    value = first.value + (last.value - first.value) * position;
  }
  value += param.inputs.reduce((sum, source) => sum + sample(source, time), 0);
  return input * value;
}

test("emette effettivamente toni medi con ampiezza prudente e attacco graduale", async () => {
  const { audio, contexts } = setup();
  await audio.start();
  const destination = contexts[0].destination;
  const sampleRate = 12000;
  const count = sampleRate;
  const samples = Array.from({ length: count }, (_, i) =>
    sample(destination, 3 + i / sampleRate)
  );
  const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / count);
  const peak = Math.max(...samples.map(Math.abs));
  assert.ok(rms > 0.02 && rms < 0.08, `RMS ${rms}`);
  assert.ok(peak < 0.15, `picco ${peak}`);
  for (const frequency of [440, 554.37, 659.25]) {
    let real = 0;
    let imaginary = 0;
    samples.forEach((value, i) => {
      const phase = 2 * Math.PI * frequency * i / sampleRate;
      real += value * Math.cos(phase);
      imaginary += value * Math.sin(phase);
    });
    const amplitude = 2 * Math.hypot(real, imaginary) / count;
    assert.ok(amplitude > 0.01, `${frequency} Hz: ${amplitude}`);
  }
  assert.equal(sample(destination, 0), 0);
  const initialPeak = Math.max(...Array.from({ length: 1200 }, (_, i) =>
    Math.abs(sample(destination, i / sampleRate))
  ));
  assert.ok(initialPeak < peak * 0.1, `attacco ${initialPeak}`);
  await audio.stop();
});

test("è inizialmente disattivato e stop senza avvio è innocuo", async () => {
  const { audio, contexts } = setup();
  assert.equal(audio.isPlaying(), false);
  await audio.stop();
  assert.equal(audio.isPlaying(), false);
  assert.equal(contexts.length, 0);
});

test("il volume si applica subito, anche durante l'avvio, e persiste dopo stop", async () => {
  const gate = deferred();
  const { audio, contexts } = setup({ resumeGate: gate });
  assert.equal(audio.getVolume(), 0.8);
  audio.setVolume(0.5);
  const starting = audio.start();
  const context = contexts[0];
  const output = context.destination.inputs[0];
  assert.equal(output.gain.value, 0.5);
  context.currentTime = 1;
  audio.setVolume(0);
  assert.equal(audio.getVolume(), 0);
  assert.equal(output.gain.target.value, 0);
  assert.equal(output.gain.target.time, 1);
  assert.ok(output.gain.target.timeConstant > 0 && output.gain.target.timeConstant <= 0.05);
  gate.resolve();
  await starting;
  assert.equal(sample(context.destination, 3), 0);
  audio.setVolume(1);
  assert.equal(output.gain.target.value, 1);
  assert.notEqual(sample(context.destination, 3.001), 0);
  await audio.stop();
  assert.equal(audio.getVolume(), 1);
  await audio.start();
  assert.equal(contexts[1].destination.inputs[0].gain.value, 1);
  await audio.stop();
});

test("rifiuta volumi non validi senza modificare il volume corrente", async () => {
  const { audio, contexts } = setup();
  await audio.start();
  const output = contexts[0].destination.inputs[0];
  for (const value of [-0.01, 1.01, NaN, Infinity, -Infinity, "0.5", null, undefined]) {
    assert.throws(() => audio.setVolume(value), /Volume non valido/);
    assert.equal(audio.getVolume(), 0.8);
    assert.equal(output.gain.value, 0.8);
  }
  await audio.stop();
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
