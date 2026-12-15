(function () {
  "use strict";

  var current = null;
  var volume = 0.8;
  var melodyNotes = [523.25, 587.33, 659.25, 783.99, 698.46, 659.25, 587.33, 523.25,
    392, 523.25, 659.25, 587.33, 523.25, 493.88, 392, 523.25];
  var bassNotes = [130.81, 174.61, 196, 146.83];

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
    if (session.interval !== null) {
      try { window.clearInterval(session.interval); } catch (error) { errors.push(error); }
      session.interval = null;
    }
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
      cancel: null,
      interval: null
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
      master.gain.linearRampToValueAtTime(0.28, context.currentTime + 2);
      master.connect(output);

      var melodyGain = keep(context.createGain());
      melodyGain.gain.value = 0;
      melodyGain.connect(master);
      var melody = keep(context.createOscillator());
      melody.type = "sine";
      melody.frequency.value = melodyNotes[0];
      melody.connect(melodyGain);
      startOscillator(melody);

      var bassGain = keep(context.createGain());
      bassGain.gain.value = 0;
      bassGain.connect(master);
      var bass = keep(context.createOscillator());
      bass.type = "sine";
      bass.frequency.value = bassNotes[0];
      bass.connect(bassGain);
      startOscillator(bass);
      session.melody = melody;
      session.melodyGain = melodyGain;
      session.bass = bass;
      session.bassGain = bassGain;
      return session;
    } catch (error) {
      return { failed: true, error: error, disposal: dispose(session) };
    }
  }

  function startMelody(session) {
    if (session.interval !== null) return;
    var step = 0;
    function playNote() {
      if (session.disposed || session.context.state !== "running") return;
      var now = session.context.currentTime;
      session.melody.frequency.cancelScheduledValues(now);
      session.melody.frequency.setTargetAtTime(melodyNotes[step % melodyNotes.length], now, 0.015);
      session.melodyGain.gain.cancelScheduledValues(now);
      session.melodyGain.gain.setValueAtTime(0, now);
      session.melodyGain.gain.linearRampToValueAtTime(0.42, now + 0.035);
      session.melodyGain.gain.setValueAtTime(0.42, now + 0.26);
      session.melodyGain.gain.linearRampToValueAtTime(0, now + 0.39);
      if (step % 4 === 0) {
        session.bass.frequency.cancelScheduledValues(now);
        session.bass.frequency.setTargetAtTime(bassNotes[(step / 4) % bassNotes.length], now, 0.04);
        session.bassGain.gain.cancelScheduledValues(now);
        session.bassGain.gain.setValueAtTime(0, now);
        session.bassGain.gain.linearRampToValueAtTime(0.16, now + 0.08);
        session.bassGain.gain.linearRampToValueAtTime(0, now + 1.65);
      }
      step++;
    }
    playNote();
    session.interval = window.setInterval(playNote, 480);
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
        startMelody(session);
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
