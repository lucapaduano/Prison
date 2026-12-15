(function () {
  "use strict";

  var current = null;
  var volume = 0.8;

  function throwErrors(errors) {
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) {
      var error = new Error("Errori durante la gestione dell'audio");
      error.errors = errors;
      throw error;
    }
  }

  function dispose(session) {
    if (session.disposed) return session.disposal;
    session.disposed = true;
    session.cancel();
    var errors = [];
    session.nodes.forEach(function (node) {
      if (typeof node.stop === "function") {
        try { node.stop(); } catch (error) {
          if (!error || error.name !== "InvalidStateError" ||
              session.started.indexOf(node) !== -1) errors.push(error);
        }
      }
      try { node.disconnect(); } catch (error) { errors.push(error); }
    });
    session.nodes.length = 0;
    session.started.length = 0;
    var closing;
    if (session.context.state !== "closed") {
      try {
        closing = session.context.close();
      } catch (error) { errors.push(error); }
    }
    session.disposal = Promise.resolve(closing).catch(function (error) {
      errors.push(error);
    }).then(function () {
      throwErrors(errors);
    });
    return session.disposal;
  }

  async function failAfterCleanup(error, disposal) {
    try {
      await disposal;
    } catch (cleanupError) {
      throwErrors([error, cleanupError]);
    }
    throw error;
  }

  function createSession() {
    var AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) throw new Error("Web Audio API non disponibile");

    var context = new AudioContext();
    var session = {
      context: context,
      nodes: [],
      started: [],
      disposed: false,
      starting: null,
      cancel: null
    };
    session.cancelled = new Promise(function (resolve) {
      session.cancel = resolve;
    });

    function keep(node) {
      session.nodes.push(node);
      return node;
    }

    function startOscillator(node) {
      node.start();
      session.started.push(node);
    }

    try {
      var output = keep(context.createGain());
      output.gain.value = volume;
      output.connect(context.destination);
      session.output = output;

      var master = keep(context.createGain());
      master.gain.setValueAtTime(0, context.currentTime);
      master.gain.linearRampToValueAtTime(0.16, context.currentTime + 2);
      master.connect(output);

      var breath = keep(context.createGain());
      breath.gain.value = 0.65;
      breath.connect(master);

      var slow = keep(context.createOscillator());
      var depth = keep(context.createGain());
      slow.frequency.value = 0.07;
      depth.gain.value = 0.12;
      slow.connect(depth);
      depth.connect(breath.gain);
      startOscillator(slow);

      [440, 554.37, 659.25].forEach(function (frequency, index) {
        var oscillator = keep(context.createOscillator());
        var voice = keep(context.createGain());
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        voice.gain.value = [0.34, 0.20, 0.14][index];
        oscillator.connect(voice);
        voice.connect(breath);
        startOscillator(oscillator);
      });
      return session;
    } catch (error) {
      return { failed: true, error: error, disposal: dispose(session) };
    }
  }

  async function start() {
    if (current && current.starting) return current.starting;
    if (current && current.context.state === "running") return;

    var session = current;
    if (!session) {
      session = createSession();
      if (session.failed) return failAfterCleanup(session.error, session.disposal);
      current = session;
    }

    session.starting = (async function () {
      try {
        var resumed = await Promise.race([
          Promise.resolve(session.context.resume()).then(function () { return true; }),
          session.cancelled.then(function () { return false; })
        ]);
        if (!resumed || session.disposed) throw new Error("Avvio audio annullato");
        if (session.context.state !== "running") throw new Error("Impossibile avviare l'audio");
      } catch (error) {
        if (current === session) current = null;
        await failAfterCleanup(error, dispose(session));
      } finally {
        session.starting = null;
      }
    }());
    return session.starting;
  }

  function stop() {
    var session = current;
    current = null;
    return session ? dispose(session) : Promise.resolve();
  }

  function isPlaying() {
    return !!current && !current.disposed && current.context.state === "running";
  }

  function setVolume(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new RangeError("Volume non valido: usare un numero tra 0 e 1");
    }
    if (current && !current.disposed) {
      current.output.gain.setTargetAtTime(value, current.context.currentTime, 0.02);
    }
    volume = value;
  }

  function getVolume() {
    return volume;
  }

  window.PrisonAmbientAudio = {
    start: start, stop: stop, isPlaying: isPlaying,
    setVolume: setVolume, getVolume: getVolume
  };
}());
