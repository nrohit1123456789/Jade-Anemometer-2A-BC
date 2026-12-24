(function () {
  "use strict";

  class SoundEngine {
    constructor() {
      this.enabled = true;
      this.ctx = null;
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
      return this.ctx;
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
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
