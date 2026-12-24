(function () {
  "use strict";

  let nextTowerId = 1;

  function clampWind(val) {
    return Math.max(0, Math.min(100, val));
  }

  function computeWindSpeed(baseWind, rotorAngleDeg) {
    return clampWind(baseWind + (rotorAngleDeg - 45) * 0.8);
  }

  function getAchievableRange(baseWind) {
    return {
      min: Math.round(computeWindSpeed(baseWind, 0)),
      max: Math.round(computeWindSpeed(baseWind, 90)),
    };
  }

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

      // Reusable wind & gauge properties (0..100 scale)
      const baseWind = initialWind ? initialWind.speed : 50;
      const offset = ((this.id * 13) % 37) - 18; // deterministic variety per tower
      this.targetValue = Math.round(clampWind(baseWind + offset));
      this.ensureAchievableTarget(baseWind);
      this.windValue = Math.round(computeWindSpeed(baseWind, 45));
      this.gauge = this.windValue / 100; // Normalized 0..1 gauge
      this.windAligned = false;
    }

    ensureAchievableTarget(baseWind) {
      const range = getAchievableRange(baseWind);
      this.targetValue = Math.max(range.min, Math.min(range.max, this.targetValue));
    }

    updateWindAndGauge(wind, dt, rotorAngleDeg = 45) {
      const baseWind = wind.speed;
      this.ensureAchievableTarget(baseWind);

      // Planned formula: baseWind + (rotorAngle - 45) * 0.8, clamped to [0, 100]
      const computed = computeWindSpeed(baseWind, rotorAngleDeg);
      this.windValue = +computed.toFixed(1);

      const diff = Math.abs(this.windValue - this.targetValue);
      this.windAligned = diff <= 6;

      // Rotate anemometer proportional to current wind value
      this.spin += dt * (1.6 + this.windValue * 0.08);

      // Smoothly update normalized gauge (0..1)
      const targetGauge = this.windValue / 100;
      this.gauge += (targetGauge - this.gauge) * Math.min(1, dt * 6);
    }

    getEffectiveStats() {
      const lvlMult = 1 + (this.level - 1) * 0.42;
      const gaugeBonus = 1 + (this.windAligned ? 0.25 : this.gauge * 0.15);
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

  window.computeWindSpeed = computeWindSpeed;
  window.Tower = Tower;
})();
