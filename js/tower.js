(function () {
  "use strict";

  let nextTowerId = 1;

  class Tower {
    constructor(def, c, r, tileSize, initialWind) {
      this.id = nextTowerId++;
      this.def = def;
      this.c = c;
      this.r = r;
      this.x = c * tileSize + tileSize / 2;
      this.y = r * tileSize + tileSize / 2;

      this.level = 1;
      this.maxLevel = 3;
      this.invested = def.cost;

      // Combat & animation properties
      this.cooldown = 0;
      this.aimAngle = initialWind ? initialWind.angle : 0;
      this.spin = 0;

      // Reusable wind & gauge properties
      this.targetValue = Math.round(10 + (def.cost / 20)); // Desired wind resonance threshold (kt)
      this.windValue = initialWind ? initialWind.speed : 12;
      this.gauge = 0.25; // Normalized 0..1 gauge
      this.windAligned = false;
    }

    updateWindAndGauge(wind, dt) {
      const alignment = Math.cos(wind.angle - this.aimAngle);
      this.windAligned = alignment > 0.35;

      // Effective local wind value at this tower
      const directionalFactor = 0.65 + Math.max(0, alignment) * 0.55;
      this.windValue = +(wind.speed * directionalFactor).toFixed(1);

      // Rotate anemometer proportional to local wind value
      this.spin += dt * (1.8 + this.windValue * 0.16);

      // Update resonance gauge (0..1) relative to targetValue
      const ratio = this.windValue / Math.max(1, this.targetValue);
      const targetGauge = Math.max(0.08, Math.min(1, ratio));
      this.gauge += (targetGauge - this.gauge) * Math.min(1, dt * 2.2);
    }

    getEffectiveStats() {
      const lvlMult = 1 + (this.level - 1) * 0.42;
      const gaugeBonus = 1 + this.gauge * 0.2;
      return {
        damage: Math.round(this.def.damage * lvlMult),
        range: Math.round(this.def.range + (this.level - 1) * 16 + (this.windAligned ? 14 : 0)),
        fireRate: +(this.def.fireRate * (1 + (this.level - 1) * 0.14) * gaugeBonus).toFixed(2),
        upgradeCost: Math.round(this.def.cost * 0.85 * this.level),
        sellValue: Math.round(this.invested * 0.7),
        windAligned: this.windAligned,
        windValue: this.windValue,
        targetValue: this.targetValue,
        gauge: +this.gauge.toFixed(2),
        gaugePercent: Math.round(this.gauge * 100),
      };
    }

    upgrade(cost) {
      if (this.level >= this.maxLevel) return false;
      this.invested += cost;
      this.level += 1;
      this.targetValue = Math.round(this.targetValue + 2);
      return true;
    }

    getSnapshot() {
      return {
        id: this.id,
        name: this.def.name,
        c: this.c,
        r: this.r,
        x: this.x,
        y: this.y,
        level: this.level,
        maxLevel: this.maxLevel,
        ...this.getEffectiveStats(),
      };
    }
  }

  window.Tower = Tower;
})();
