(function () {
  "use strict";

  class SoundEngine {
    constructor() {
      this.enabled = true;
      this.ctx = null;
      this.ambienceGain = null;
      this.ambienceStarted = false;
    }

    ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (!this.ambienceStarted) {
        this.startAmbience();
      }
      return this.ctx;
    }

    startAmbience() {
      if (!this.ctx || this.ambienceStarted) return;
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 340;
      filter.Q.value = 0.7;

      const gain = this.ctx.createGain();
      gain.gain.value = this.enabled ? 0.012 : 0;
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start();
      this.ambienceGain = gain;
      this.ambienceStarted = true;
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.ambienceGain && this.ctx) {
        this.ambienceGain.gain.setTargetAtTime(this.enabled ? 0.012 : 0, this.ctx.currentTime, 0.08);
      }
      return this.enabled;
    }

    click() {
      this.playTone(540, 0.045, "triangle", 0.035, 420);
    }

    rotorStep() {
      this.playTone(320, 0.04, "sine", 0.02, 390);
    }

    gaugeMatch() {
      this.playTone(660, 0.14, "sine", 0.05, 880);
      setTimeout(() => this.playTone(880, 0.18, "triangle", 0.04, 990), 65);
    }

    counterweightWarn() {
      this.playTone(210, 0.18, "sawtooth", 0.04, 150);
    }

    gameOver() {
      [293.66, 261.63, 220, 174.61].forEach((f, i) => {
        setTimeout(() => this.playTone(f, 0.28, "triangle", 0.055), i * 115);
      });
    }

    playTone(freq, duration = 0.14, type = "sine", volume = 0.06, slideTo = null) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    placeTower() {
      this.playTone(260, 0.11, "triangle", 0.07, 420);
      setTimeout(() => this.playTone(520, 0.18, "sine", 0.04, 580), 45);
    }

    upgradeTower() {
      this.playTone(440, 0.12, "sine", 0.06, 660);
      setTimeout(() => this.playTone(660, 0.22, "triangle", 0.05, 880), 70);
    }

    sellTower() {
      this.playTone(380, 0.14, "sine", 0.05, 220);
    }

    shoot(kind) {
      if (kind === "lantern") {
        this.playTone(680, 0.09, "triangle", 0.03, 300);
      } else if (kind === "chime") {
        this.playTone(880, 0.12, "sine", 0.025, 720);
      } else {
        this.playTone(520, 0.06, "sine", 0.02, 340);
      }
    }

    waveStart() {
      this.playTone(196, 0.45, "sine", 0.08, 185);
      setTimeout(() => this.playTone(293.66, 0.55, "triangle", 0.05, 288), 90);
    }

    leak() {
      this.playTone(165, 0.24, "sawtooth", 0.05, 90);
    }

    victory() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        setTimeout(() => this.playTone(f, 0.3, "triangle", 0.06), i * 110);
      });
    }
  }

  window.JadeSound = new SoundEngine();
})();
