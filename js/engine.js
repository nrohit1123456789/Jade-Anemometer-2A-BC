(function () {
  "use strict";

  const C = window.JADE_CONFIG;
  const Sound = window.JadeSound;
  const GameState = window.GameState;
  const GameStateManager = window.GameStateManager;
  const Tower = window.Tower;

  function cellKey(c, r) {
    return `${c},${r}`;
  }

  class JadeAnemometerGame {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.cb = callbacks || {};

      this.pathSet = new Set(C.PATH_CELLS.map((p) => cellKey(p.c, p.r)));
      this.pondSet = new Set(C.POND_CELLS.map((p) => cellKey(p.c, p.r)));
      this.propSet = new Set(C.PROP_CELLS.map((p) => cellKey(p.c, p.r)));

      this.waypoints = C.PATH_CELLS.map((p) => ({
        x: p.c * C.TILE_SIZE + C.TILE_SIZE / 2,
        y: p.r * C.TILE_SIZE + C.TILE_SIZE / 2,
      }));

      this.bgCanvas = document.createElement("canvas");
      this.bgCanvas.width = C.CANVAS_WIDTH;
      this.bgCanvas.height = C.CANVAS_HEIGHT;
      this.renderStaticBackground();

      this.maskCanvas = document.createElement("canvas");
      this.maskCanvas.width = C.CANVAS_WIDTH;
      this.maskCanvas.height = C.CANVAS_HEIGHT;
      this.maskCtx = this.maskCanvas.getContext("2d");
      this.spotlightAngle = 0;

      this.petals = this.createPetals(28);
      this.windStreaks = Array.from({ length: 14 }, () => ({
        x: Math.random() * C.CANVAS_WIDTH,
        y: Math.random() * C.CANVAS_HEIGHT,
        len: 28 + Math.random() * 42,
        speed: 85 + Math.random() * 65,
        alpha: 0.08 + Math.random() * 0.14,
      }));
      this.ripples = [];
      this.time = 0;
      this.lastTs = 0;
      this.rafId = null;

      this.state = new GameStateManager(GameState.MENU);
      this.state.subscribe(() => this.emitState());
      this.speedMult = 1;
      this.hoverCell = null;
      this.buildTowerId = C.TOWER_DEFS[0].id;
      this.selectedTower = null;

      // Realistic centerpiece jade anemometer rotor state (0° - 90°)
      this.rotorTargetAngleDeg = 45;
      this.rotorAngleDeg = 45;
      this.rotorSpin = 0;
      this.draggingTower = null;
      this.dragMoved = false;

      // Level progression (persisted in localStorage)
      this.storageKey = "jade_anemometer_progress_v1";
      this.currentLevelIndex = 0;
      this.progress = this.loadProgress();

      this.resetState();
      this.bindEvents();
      this.startLoop();
    }

    loadProgress() {
      try {
        const raw = localStorage.getItem(this.storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            unlockedLevel: Math.max(1, Math.min(C.LEVELS.length, Number(parsed.unlockedLevel) || 1)),
            completed: Array.isArray(parsed.completed) ? parsed.completed : [],
            bestScores: parsed.bestScores && typeof parsed.bestScores === "object" ? parsed.bestScores : {},
            bestStars: parsed.bestStars && typeof parsed.bestStars === "object" ? parsed.bestStars : {},
          };
        }
      } catch (e) {}
      return { unlockedLevel: 1, completed: [], bestScores: {}, bestStars: {} };
    }

    saveProgress() {
      try {
        localStorage.setItem(this.storageKey, JSON.stringify(this.progress));
      } catch (e) {}
    }

    getTotalWaves() {
      const lvl = C.LEVELS[this.currentLevelIndex] || C.LEVELS[0];
      return Math.min(lvl.waves, C.WAVES.length);
    }

    resetState() {
      const lvl = C.LEVELS[this.currentLevelIndex] || C.LEVELS[0];
      this.jade = lvl.jade;
      this.lives = lvl.lives;
      this.wave = 0;
      this.windIndex = 0;
      this.wind = C.WIND_DIRS[0];
      this.enemies = [];
      this.projectiles = [];
      this.particles = [];
      this.popups = [];
      this.spawnQueue = [];
      this.spawnTimer = 0;

      // Pre-place starter towers for the current level
      this.towers = lvl.starters.map((s) => {
        const t = new Tower(C.TOWER_DEFS[s.defIndex], s.c, s.r, C.TILE_SIZE, this.wind);
        t.targetValue = s.target;
        t.ensureAchievableTarget(this.wind.speed);
        t.updateWindAndGauge(this.wind, 1, this.rotorAngleDeg);
        return t;
      });
      this.selectedTower = this.towers[0] || null;
      this.tutorialDismissed = false;
      this.tutorialMatchedT1 = false;
      this.tutorialSelectedT2 = false;
      this.tutorialMatchedT2 = false;
      this.spotlightAngle = 0;

      // Counterweight & stability mechanics (0..100)
      this.stability = 100;
      this.crackLevel = 0;
      this.stabilityWarningShown = false;

      // Scoring & reward tracking
      this.score = 0;
      this.windScoreAccum = 0;
      this.lastStars = 0;
      this.lastReward = 0;
      this.emitState();
    }

    startLevel(index) {
      if (index < 0 || index >= C.LEVELS.length) return false;
      if (index + 1 > this.progress.unlockedLevel) return false;
      this.currentLevelIndex = index;
      this.resetState();
      this.state.transition(GameState.PLAYING, "start_level");
      return true;
    }

    startGame() {
      this.resetState();
      this.state.transition(GameState.PLAYING, "start");
    }

    startNextLevel() {
      const nextIdx = this.currentLevelIndex + 1;
      if (nextIdx < C.LEVELS.length) {
        return this.startLevel(nextIdx);
      }
      return this.goToMenu();
    }

    goToMenu() {
      this.selectedTower = null;
      this.state.transition(GameState.MENU, "menu");
    }

    togglePause() {
      if (this.state.is(GameState.PLAYING)) {
        this.state.transition(GameState.PAUSED, "user_pause");
      } else if (this.state.is(GameState.PAUSED)) {
        this.state.transition(GameState.PLAYING, "user_resume");
      }
    }

    toggleSpeed() {
      this.speedMult = this.speedMult === 1 ? 2 : 1;
      this.emitState();
    }

    selectBuildTower(id) {
      this.buildTowerId = this.buildTowerId === id ? null : id;
      this.selectedTower = null;
      this.emitState();
    }

    clearSelection() {
      this.buildTowerId = null;
      this.selectedTower = null;
      this.emitState();
    }

    setRotorAngle(deg) {
      const clamped = Math.max(0, Math.min(90, Number(deg) || 0));
      if (Math.round(clamped) !== Math.round(this.rotorTargetAngleDeg)) {
        Sound.rotorStep();
      }
      this.rotorTargetAngleDeg = clamped;
      this.emitState();
    }

    adjustRotorAngle(deltaDeg) {
      this.setRotorAngle(this.rotorTargetAngleDeg + deltaDeg);
    }

    cycleTower(dir) {
      if (this.towers.length === 0) return;
      const idx = this.selectedTower ? this.towers.indexOf(this.selectedTower) : -1;
      const next = (idx + dir + this.towers.length) % this.towers.length;
      this.selectedTower = this.towers[next];
      this.emitState();
    }

    confirmAction() {
      if (!this.state.is(GameState.PLAYING)) return;
      if (this.selectedTower) {
        const stats = this.getTowerStats(this.selectedTower);
        if (this.selectedTower.level < this.selectedTower.maxLevel && this.jade >= stats.upgradeCost) {
          this.upgradeSelected();
          return;
        }
      }
      this.sendNextWave();
    }

    sendNextWave() {
      if (!this.state.is(GameState.PLAYING)) return;
      if (this.spawnQueue.length > 0) return;
      if (this.wave >= this.getTotalWaves()) return;

      const waveGroups = C.WAVES[this.wave];
      this.wave += 1;
      this.windIndex = (this.windIndex + 1 + Math.floor(Math.random() * 2)) % C.WIND_DIRS.length;
      this.wind = C.WIND_DIRS[this.windIndex];

      for (const g of waveGroups) {
        for (let i = 0; i < g.count; i++) {
          this.spawnQueue.push({ type: g.type, delay: g.interval });
        }
      }
      this.spawnTimer = 0.05;
      Sound.waveStart();
      this.addPopup(C.CANVAS_WIDTH / 2, 72, `Wave ${this.wave} · Wind ${this.wind.label}`, "#e4c678");
      this.emitState();
    }

    canBuildAt(c, r) {
      if (c < 0 || r < 0 || c >= C.GRID_COLS || r >= C.GRID_ROWS) return false;
      const k = cellKey(c, r);
      if (this.pathSet.has(k) || this.pondSet.has(k) || this.propSet.has(k)) return false;
      return !this.towers.some((t) => t.c === c && t.r === r);
    }

    getTowerStats(t) {
      return t.getEffectiveStats();
    }

    upgradeSelected() {
      const t = this.selectedTower;
      if (!t || t.level >= t.maxLevel) return;
      const stats = this.getTowerStats(t);
      if (this.jade < stats.upgradeCost) return;
      this.jade -= stats.upgradeCost;
      t.upgrade(stats.upgradeCost);
      Sound.upgradeTower();
      this.spawnBurst(t.x, t.y, "#e4c678", 12);
      this.addPopup(t.x, t.y - 24, `Lv ${t.level}!`, "#e4c678");
      this.emitState();
    }

    sellSelected() {
      const t = this.selectedTower;
      if (!t) return;
      const stats = this.getTowerStats(t);
      this.jade += stats.sellValue;
      this.towers = this.towers.filter((item) => item !== t);
      this.selectedTower = null;
      Sound.sellTower();
      this.addPopup(t.x, t.y - 14, `+${stats.sellValue}`, "#5ed4a8");
      this.emitState();
    }

    bindEvents() {
      this.canvas.addEventListener("mousedown", (e) => {
        if (!this.state.is(GameState.PLAYING)) return;
        const { c, r } = this.pointerToCell(e);
        const existing = this.towers.find((t) => t.c === c && t.r === r);
        if (existing) {
          this.selectedTower = existing;
          this.draggingTower = existing;
          this.dragMoved = false;
          this.emitState();
        }
      });
      this.canvas.addEventListener("mousemove", (e) => {
        const { c, r } = this.pointerToCell(e);
        this.hoverCell = { c, r };
        if (this.draggingTower && (c !== this.draggingTower.c || r !== this.draggingTower.r)) {
          this.dragMoved = true;
        }
      });
      this.canvas.addEventListener("mouseup", (e) => {
        if (!this.draggingTower) return;
        const t = this.draggingTower;
        const { c, r } = this.pointerToCell(e);
        if (this.dragMoved && this.canBuildAt(c, r)) {
          t.c = c;
          t.r = r;
          t.x = c * C.TILE_SIZE + C.TILE_SIZE / 2;
          t.y = r * C.TILE_SIZE + C.TILE_SIZE / 2;
          Sound.placeTower();
          this.spawnBurst(t.x, t.y, t.def.color, 8);
        }
        this.draggingTower = null;
        this.dragMoved = false;
        this.emitState();
      });
      this.canvas.addEventListener("mouseleave", () => {
        this.hoverCell = null;
        this.draggingTower = null;
        this.dragMoved = false;
      });
      this.canvas.addEventListener("click", (e) => {
        if (!this.state.is(GameState.PLAYING)) return;
        const { c, r } = this.pointerToCell(e);
        const existing = this.towers.find((t) => t.c === c && t.r === r);
        if (existing) {
          this.selectedTower = existing;
          this.emitState();
          return;
        }
        if (!this.buildTowerId) {
          this.selectedTower = null;
          this.emitState();
          return;
        }
        const def = C.TOWER_DEFS.find((d) => d.id === this.buildTowerId);
        if (!def) return;
        if (!this.canBuildAt(c, r) || this.jade < def.cost) {
          this.addPopup(c * C.TILE_SIZE + 30, r * C.TILE_SIZE + 20, this.jade < def.cost ? "Need Jade" : "Blocked", "#e2786c");
          return;
        }
        this.jade -= def.cost;
        const tower = new Tower(def, c, r, C.TILE_SIZE, this.wind);
        this.towers.push(tower);
        this.selectedTower = tower;
        Sound.placeTower();
        this.spawnBurst(tower.x, tower.y, def.color, 10);
        this.emitState();
      });
    }

    pointerToCell(e) {
      const rect = this.canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * C.CANVAS_WIDTH;
      const y = ((e.clientY - rect.top) / rect.height) * C.CANVAS_HEIGHT;
      return {
        c: Math.floor(x / C.TILE_SIZE),
        r: Math.floor(y / C.TILE_SIZE),
      };
    }

    createPetals(count) {
      return Array.from({ length: count }, () => ({
        x: Math.random() * C.CANVAS_WIDTH,
        y: Math.random() * C.CANVAS_HEIGHT,
        size: 3 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
        speed: 18 + Math.random() * 28,
        drift: Math.random() * 14,
        alpha: 0.35 + Math.random() * 0.45,
      }));
    }

    addPopup(x, y, text, color) {
      this.popups.push({ x, y, text, color, life: 1.0, maxLife: 1.0 });
    }

    spawnBurst(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 28 + Math.random() * 72;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: 2 + Math.random() * 2.5,
          color,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
        });
      }
    }

    renderStaticBackground() {
      const g = this.bgCanvas.getContext("2d");
      const ts = C.TILE_SIZE;

      // Base mossy garden gradient
      const bgGrad = g.createLinearGradient(0, 0, C.CANVAS_WIDTH, C.CANVAS_HEIGHT);
      bgGrad.addColorStop(0, "#244734");
      bgGrad.addColorStop(0.5, "#1f3e2e");
      bgGrad.addColorStop(1, "#183326");
      g.fillStyle = bgGrad;
      g.fillRect(0, 0, C.CANVAS_WIDTH, C.CANVAS_HEIGHT);

      // Subtle checkerboard moss tiles
      for (let r = 0; r < C.GRID_ROWS; r++) {
        for (let c = 0; c < C.GRID_COLS; c++) {
          g.fillStyle = (c + r) % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.04)";
          g.fillRect(c * ts, r * ts, ts, ts);
          // Tiny grass tuft accents
          if (!this.pathSet.has(cellKey(c, r)) && !this.pondSet.has(cellKey(c, r))) {
            g.strokeStyle = "rgba(124, 194, 142, 0.14)";
            g.lineWidth = 1.2;
            const gx = c * ts + ((c * 19 + r * 11) % 34) + 12;
            const gy = r * ts + ((r * 23 + c * 7) % 34) + 14;
            g.beginPath();
            g.moveTo(gx, gy);
            g.lineTo(gx - 3, gy - 7);
            g.moveTo(gx, gy);
            g.lineTo(gx + 3, gy - 6);
            g.stroke();
          }
        }
      }

      // Koi ponds
      const drawPond = (x, y, w, h) => {
        g.save();
        g.fillStyle = "#163b42";
        g.strokeStyle = "#5b7d6b";
        g.lineWidth = 5;
        g.beginPath();
        g.roundRect(x + 4, y + 4, w - 8, h - 8, 28);
        g.fill();
        g.stroke();

        const pGrad = g.createRadialGradient(x + w * 0.4, y + h * 0.4, 8, x + w * 0.5, y + h * 0.5, w * 0.55);
        pGrad.addColorStop(0, "#2f7d86");
        pGrad.addColorStop(1, "#12323a");
        g.fillStyle = pGrad;
        g.beginPath();
        g.roundRect(x + 8, y + 8, w - 16, h - 16, 24);
        g.fill();

        // Lily pads
        g.fillStyle = "#3f8c5c";
        g.beginPath();
        g.arc(x + 36, y + 36, 12, 0.25, Math.PI * 1.9);
        g.lineTo(x + 36, y + 36);
        g.fill();

        g.fillStyle = "#f29f8f";
        g.beginPath();
        g.arc(x + 36, y + 36, 4.5, 0, Math.PI * 2);
        g.fill();
        g.restore();
      };
      drawPond(1 * ts, 7 * ts, 2 * ts, 2 * ts);
      drawPond(13 * ts, 1 * ts, 2 * ts, 2 * ts);

      // Winding stone garden path
      g.save();
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      this.waypoints.forEach((wp, i) => (i === 0 ? g.moveTo(wp.x, wp.y) : g.lineTo(wp.x, wp.y)));
      g.strokeStyle = "#3c4b3f";
      g.lineWidth = 48;
      g.stroke();
      g.strokeStyle = "#8a8572";
      g.lineWidth = 40;
      g.stroke();
      g.strokeStyle = "#a39d88";
      g.lineWidth = 30;
      g.setLineDash([12, 16]);
      g.stroke();
      g.setLineDash([]);
      g.restore();

      // Stepping stones along path
      this.waypoints.forEach((wp, i) => {
        if (i % 2 === 0) {
          g.fillStyle = "rgba(235, 228, 206, 0.26)";
          g.beginPath();
          g.ellipse(wp.x + ((i % 3) - 1) * 4, wp.y, 9, 6, 0.2, 0, Math.PI * 2);
          g.fill();
        }
      });

      // Decorative props (bamboo, stone lanterns, blossom bushes)
      for (const p of C.PROP_CELLS) {
        const px = p.c * ts + ts / 2;
        const py = p.r * ts + ts / 2;
        if (p.kind === "bamboo") {
          g.fillStyle = "rgba(0,0,0,0.22)";
          g.beginPath();
          g.ellipse(px, py + 12, 18, 9, 0, 0, Math.PI * 2);
          g.fill();
          [-8, 0, 9].forEach((ox, idx) => {
            g.fillStyle = idx === 1 ? "#67b875" : "#4b965a";
            g.beginPath();
            g.arc(px + ox, py - 4 + (idx % 2) * 5, 11, 0, Math.PI * 2);
            g.fill();
          });
        } else if (p.kind === "lantern") {
          g.fillStyle = "rgba(0,0,0,0.28)";
          g.beginPath();
          g.ellipse(px, py + 12, 14, 7, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "#7c847d";
          g.fillRect(px - 6, py - 6, 12, 18);
          g.fillStyle = "#ffd98a";
          g.fillRect(px - 4, py - 12, 8, 7);
          g.fillStyle = "#5f6861";
          g.beginPath();
          g.moveTo(px - 13, py - 12);
          g.lineTo(px, py - 22);
          g.lineTo(px + 13, py - 12);
          g.closePath();
          g.fill();
        } else {
          g.fillStyle = "rgba(0,0,0,0.2)";
          g.beginPath();
          g.ellipse(px, py + 10, 17, 9, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "#2d6b4a";
          g.beginPath();
          g.arc(px, py, 16, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "#f4b9c5";
          [[-7, -5], [6, -6], [-2, 6], [8, 4]].forEach(([ox, oy]) => {
            g.beginPath();
            g.arc(px + ox, py + oy, 4.5, 0, Math.PI * 2);
            g.fill();
          });
        }
      }

      // Entry gate marker (left)
      const start = this.waypoints[0];
      g.fillStyle = "#3f5f4e";
      g.fillRect(start.x - 30, start.y - 26, 16, 52);
      g.fillStyle = "#e4c678";
      g.beginPath();
      g.arc(start.x - 18, start.y, 4, 0, Math.PI * 2);
      g.fill();

      // Subtle courtyard vignette for depth and focus across all levels
      const vig = g.createRadialGradient(
        C.CANVAS_WIDTH * 0.5,
        C.CANVAS_HEIGHT * 0.5,
        C.CANVAS_WIDTH * 0.28,
        C.CANVAS_WIDTH * 0.5,
        C.CANVAS_HEIGHT * 0.5,
        C.CANVAS_WIDTH * 0.68
      );
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(5, 14, 11, 0.42)");
      g.fillStyle = vig;
      g.fillRect(0, 0, C.CANVAS_WIDTH, C.CANVAS_HEIGHT);

      // Jade Shrine (end)
      const end = this.waypoints[this.waypoints.length - 1];
      g.fillStyle = "rgba(94, 212, 168, 0.22)";
      g.beginPath();
      g.arc(end.x + 2, end.y, 26, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#2f9b78";
      g.strokeStyle = "#e4c678";
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(end.x + 2, end.y - 20);
      g.lineTo(end.x + 18, end.y);
      g.lineTo(end.x + 2, end.y + 20);
      g.lineTo(end.x - 14, end.y);
      g.closePath();
      g.fill();
      g.stroke();
    }

    startLoop() {
      const tick = (ts) => {
        if (!this.lastTs) this.lastTs = ts;
        const rawDt = Math.min(0.05, (ts - this.lastTs) / 1000);
        this.lastTs = ts;

        if (!this.state.is(GameState.PAUSED)) {
          this.updateVisuals(rawDt);
        }
        if (this.state.is(GameState.PLAYING)) {
          this.updateGame(rawDt * this.speedMult);
        }
        this.render();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    updateVisuals(dt) {
      this.time += dt;
      // Rotate courtyard spotlight gently on Levels 2, 4 and 5
      if ((this.currentLevelIndex === 1 || this.currentLevelIndex >= 3) && this.state.is(GameState.PLAYING)) {
        const spotSpeed = this.currentLevelIndex === 4 ? 0.6 : this.currentLevelIndex === 3 ? 0.52 : 0.42;
        this.spotlightAngle = (this.spotlightAngle + dt * spotSpeed) % (Math.PI * 2);
      }
      // Smoothly interpolate rotor angle toward target (0° - 90°)
      this.rotorAngleDeg += (this.rotorTargetAngleDeg - this.rotorAngleDeg) * Math.min(1, dt * 8);
      const efficiency = 0.55 + Math.sin((this.rotorAngleDeg * Math.PI) / 180) * 0.75;
      this.rotorSpin += dt * (2.4 + this.wind.speed * 0.22 * efficiency);

      const wx = Math.cos(this.wind.angle) * (this.wind.speed / 12);
      const wy = Math.sin(this.wind.angle) * (this.wind.speed / 12);
      for (const p of this.petals) {
        p.x += (wx * p.speed + Math.sin(this.time + p.drift) * 6) * dt;
        p.y += (wy * p.speed + 8) * dt;
        p.rot += dt * 1.4;
        if (p.x > C.CANVAS_WIDTH + 12) p.x = -12;
        if (p.x < -12) p.x = C.CANVAS_WIDTH + 12;
        if (p.y > C.CANVAS_HEIGHT + 12) p.y = -12;
        if (p.y < -12) p.y = C.CANVAS_HEIGHT + 12;
      }
      for (const s of this.windStreaks) {
        s.x += wx * s.speed * dt;
        s.y += wy * s.speed * dt;
        if (s.x > C.CANVAS_WIDTH + 60) s.x = -60;
        if (s.x < -60) s.x = C.CANVAS_WIDTH + 60;
        if (s.y > C.CANVAS_HEIGHT + 60) s.y = -60;
        if (s.y < -60) s.y = C.CANVAS_HEIGHT + 60;
      }
      if (Math.random() < dt * 1.2) {
        const isFirst = Math.random() < 0.5;
        this.ripples.push({
          x: (isFirst ? 1.9 : 13.9) * C.TILE_SIZE + (Math.random() - 0.5) * 32,
          y: (isFirst ? 7.9 : 1.9) * C.TILE_SIZE + (Math.random() - 0.5) * 32,
          r: 4,
          life: 1.5,
        });
      }
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        this.ripples[i].r += dt * 16;
        this.ripples[i].life -= dt;
        if (this.ripples[i].life <= 0) this.ripples.splice(i, 1);
      }
    }

    updateGame(dt) {
      // Spawn queue
      if (this.spawnQueue.length > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          const next = this.spawnQueue.shift();
          this.spawnEnemy(next.type);
          this.spawnTimer = next.delay;
        }
      }

      // Enemies
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        const speed = e.type.speed * (e.slowTimer > 0 ? 1 - e.slowFactor : 1);
        const target = this.waypoints[e.wpIndex];
        if (!target) {
          this.enemies.splice(i, 1);
          continue;
        }
        const dx = target.x - e.x;
        const dy = target.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= speed * dt) {
          e.x = target.x;
          e.y = target.y;
          e.wpIndex += 1;
          if (e.wpIndex >= this.waypoints.length) {
            this.enemies.splice(i, 1);
            this.lives = Math.max(0, this.lives - 1);
            Sound.leak();
            this.addPopup(e.x - 10, e.y - 20, "-1 Harmony", "#e2786c");
            this.emitState();
            if (this.lives <= 0) {
              Sound.gameOver();
              this.state.transition(GameState.GAME_OVER, "shrine_overrun");
              return;
            }
          }
        } else {
          e.x += (dx / dist) * speed * dt;
          e.y += (dy / dist) * speed * dt;
        }
      }

      // Towers
      for (const t of this.towers) {
        const wasAligned = t.windAligned;
        t.updateWindAndGauge(this.wind, dt, this.rotorAngleDeg);
        if (!wasAligned && t.windAligned) {
          Sound.gaugeMatch();
        }
        t.cooldown = Math.max(0, t.cooldown - dt);
        if (this.towers[0] === t && t.windAligned) this.tutorialMatchedT1 = true;
        if (this.towers[1] === t && t.windAligned) this.tutorialMatchedT2 = true;
        const stats = this.getTowerStats(t);
        let target = null;
        let bestProgress = -1;
        for (const e of this.enemies) {
          const d = Math.hypot(e.x - t.x, e.y - t.y);
          if (d <= stats.range && e.wpIndex > bestProgress) {
            bestProgress = e.wpIndex;
            target = e;
          }
        }
        if (target) {
          t.aimAngle = Math.atan2(target.y - t.y, target.x - t.x);
          if (t.cooldown <= 0) {
            t.cooldown = 1 / stats.fireRate;
            this.projectiles.push({
              x: t.x,
              y: t.y,
              target,
              tx: target.x,
              ty: target.y,
              speed: t.def.projectileSpeed,
              damage: stats.damage,
              splash: t.def.splash,
              slow: t.def.slow,
              color: t.def.color,
              id: t.def.id,
            });
            Sound.shoot(t.def.id);
          }
        }
      }

      // Projectiles
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        if (p.target && this.enemies.includes(p.target)) {
          p.tx = p.target.x;
          p.ty = p.target.y;
        }
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= p.speed * dt + 4) {
          this.hitProjectile(p);
          this.projectiles.splice(i, 1);
        } else {
          p.x += (dx / dist) * p.speed * dt;
          p.y += (dy / dist) * p.speed * dt;
        }
      }

      // Particles & Popups
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pp = this.popups[i];
        pp.y -= 28 * dt;
        pp.life -= dt;
        if (pp.life <= 0) this.popups.splice(i, 1);
      }

      // Counterweight stability update (smooth easy-to-medium progression)
      const lvlIdx = this.currentLevelIndex;
      const tightZone = lvlIdx >= 2;
      const extremeAngle = tightZone
        ? (this.rotorAngleDeg < 15 || this.rotorAngleDeg > 75)
        : (this.rotorAngleDeg < 12 || this.rotorAngleDeg > 78);
      const drainRate = lvlIdx === 4 ? 6.4 : lvlIdx === 3 ? 5.6 : lvlIdx === 2 ? 4.8 : 3.8;
      const anyAligned = this.towers.some((t) => t.windAligned);
      if (this.spawnQueue.length > 0 || this.enemies.length > 0) {
        if (anyAligned) {
          this.windScoreAccum += dt * this.towers.filter((t) => t.windAligned).length * 4;
          if (this.windScoreAccum >= 1) {
            const pts = Math.floor(this.windScoreAccum);
            this.score += pts;
            this.windScoreAccum -= pts;
          }
        }
        if (extremeAngle) {
          this.stability = Math.max(0, this.stability - dt * drainRate);
        } else if (anyAligned) {
          this.stability = Math.min(100, this.stability + dt * 5.0);
        } else {
          this.stability = Math.min(100, this.stability + dt * 2.8);
        }
      } else {
        this.stability = Math.min(100, this.stability + dt * 7.0);
      }

      const nextCrack = this.stability <= 25 ? 3 : this.stability <= 50 ? 2 : this.stability <= 75 ? 1 : 0;
      if (nextCrack > this.crackLevel) {
        this.crackLevel = nextCrack;
        if (nextCrack === 2) {
          Sound.counterweightWarn();
          this.addPopup(638, 198, "Counterweight Cracking!", "#e4c678");
        } else if (nextCrack === 3) {
          Sound.counterweightWarn();
          this.addPopup(638, 198, "Critical Stability!", "#e2786c");
        }
        this.emitState();
      } else if (nextCrack < this.crackLevel) {
        this.crackLevel = nextCrack;
        this.emitState();
      }

      if (this.stability <= 0) {
        Sound.gameOver();
        this.state.transition(GameState.GAME_OVER, "counterweight_collapsed");
        return;
      }

      // Check victory, calculate stars & rewards, and unlock next level
      if (this.wave === this.getTotalWaves() && this.spawnQueue.length === 0 && this.enemies.length === 0) {
        const lvl = C.LEVELS[this.currentLevelIndex] || C.LEVELS[0];
        const lvlId = lvl.id;
        const harmonyRatio = this.lives / Math.max(1, lvl.lives);
        const stars = (harmonyRatio >= 0.85 && this.stability >= 60) ? 3 : harmonyRatio >= 0.6 ? 2 : 1;
        const bonus = this.lives * 25 + Math.round(this.stability * 3);
        this.score += bonus;
        this.lastStars = stars;
        this.lastReward = stars * 50;

        if (!this.progress.completed.includes(lvlId)) {
          this.progress.completed.push(lvlId);
        }
        this.progress.bestScores[lvlId] = Math.max(this.progress.bestScores[lvlId] || 0, this.score);
        this.progress.bestStars[lvlId] = Math.max(this.progress.bestStars[lvlId] || 0, stars);
        if (this.progress.unlockedLevel < Math.min(C.LEVELS.length, lvlId + 1)) {
          this.progress.unlockedLevel = Math.min(C.LEVELS.length, lvlId + 1);
        }
        this.saveProgress();
        Sound.victory();
        this.state.transition(GameState.WIN, "waves_cleared");
      }
    }

    spawnEnemy(typeKey) {
      const def = C.ENEMY_TYPES[typeKey];
      const waveScale = 1 + (this.wave - 1) * 0.14;
      const start = this.waypoints[0];
      this.enemies.push({
        type: def,
        x: start.x,
        y: start.y,
        wpIndex: 1,
        hp: Math.round(def.hp * waveScale),
        maxHp: Math.round(def.hp * waveScale),
        slowTimer: 0,
        slowFactor: 0,
      });
    }

    hitProjectile(p) {
      const targets = p.splash > 0
        ? this.enemies.filter((e) => Math.hypot(e.x - p.tx, e.y - p.ty) <= p.splash)
        : (p.target && this.enemies.includes(p.target) ? [p.target] : []);

      this.spawnBurst(p.tx, p.ty, p.color, p.splash > 0 ? 10 : 5);
      for (const e of targets) {
        e.hp -= p.damage;
        if (p.slow > 0) {
          e.slowTimer = 1.6;
          e.slowFactor = p.slow;
        }
        if (e.hp <= 0) {
          const idx = this.enemies.indexOf(e);
          if (idx >= 0) {
            this.enemies.splice(idx, 1);
            this.jade += e.type.reward;
            this.score += e.type.reward * 10;
            this.addPopup(e.x, e.y - 12, `+${e.type.reward}`, "#5ed4a8");
            this.emitState();
          }
        }
      }
    }

    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, C.CANVAS_WIDTH, C.CANVAS_HEIGHT);
      ctx.drawImage(this.bgCanvas, 0, 0);

      // Pond ripples
      for (const r of this.ripples) {
        ctx.strokeStyle = `rgba(176, 232, 235, ${Math.max(0, r.life / 1.5) * 0.35})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Build preview
      if (this.state.is(GameState.PLAYING) && this.hoverCell && this.buildTowerId) {
        const def = C.TOWER_DEFS.find((d) => d.id === this.buildTowerId);
        const { c, r } = this.hoverCell;
        const ok = this.canBuildAt(c, r) && this.jade >= def.cost;
        const cx = c * C.TILE_SIZE + C.TILE_SIZE / 2;
        const cy = r * C.TILE_SIZE + C.TILE_SIZE / 2;

        ctx.save();
        ctx.fillStyle = ok ? "rgba(94, 212, 168, 0.16)" : "rgba(226, 120, 108, 0.18)";
        ctx.strokeStyle = ok ? "rgba(94, 212, 168, 0.65)" : "rgba(226, 120, 108, 0.7)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, def.range, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeRect(c * C.TILE_SIZE + 4, r * C.TILE_SIZE + 4, C.TILE_SIZE - 8, C.TILE_SIZE - 8);
        ctx.restore();
      }

      // Selected tower range with subtle pulse animation
      if (this.selectedTower) {
        const stats = this.getTowerStats(this.selectedTower);
        const pulse = Math.sin(this.time * 4) * 3;
        ctx.save();
        ctx.strokeStyle = stats.windAligned ? "rgba(228, 198, 120, 0.85)" : "rgba(94, 212, 168, 0.7)";
        ctx.fillStyle = "rgba(94, 212, 168, 0.12)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(this.selectedTower.x, this.selectedTower.y, stats.range, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = "rgba(228, 198, 120, 0.6)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(this.selectedTower.x, this.selectedTower.y, 26 + pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Towers
      for (const t of this.towers) {
        this.drawTower(ctx, t);
      }

      // Centerpiece realistic jade anemometer rotor
      this.drawJadeAnemometerRotor(ctx, 570, 232);
      this.drawCounterweight(ctx, 640, 232);

      // Enemies
      for (const e of this.enemies) {
        this.drawEnemy(ctx, e);
      }

      // Projectiles
      for (const p of this.projectiles) {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.splash > 0 ? 5.5 : 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Particles
      for (const pt of this.particles) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Lightweight animated wind streaks
      const wdx = Math.cos(this.wind.angle);
      const wdy = Math.sin(this.wind.angle);
      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.lineCap = "round";
      for (const s of this.windStreaks) {
        ctx.strokeStyle = `rgba(218, 245, 232, ${s.alpha})`;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - wdx * s.len, s.y - wdy * s.len);
        ctx.stroke();
      }
      ctx.restore();

      // Drifting blossom petals
      for (const p of this.petals) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = `rgba(248, 212, 222, ${p.alpha})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Floating popups
      ctx.font = "700 13px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      for (const pp of this.popups) {
        ctx.globalAlpha = Math.max(0, pp.life / pp.maxLife);
        ctx.fillStyle = pp.color;
        ctx.fillText(pp.text, pp.x, pp.y);
      }
      ctx.globalAlpha = 1;

      // Rotating spotlight visibility mask on Levels 2, 4, and 5
      if ((this.currentLevelIndex === 1 || this.currentLevelIndex >= 3) && this.state.is(GameState.PLAYING)) {
        this.drawSpotlightMask(ctx);
      }
    }

    drawSpotlightMask(ctx) {
      const mctx = this.maskCtx;
      const w = C.CANVAS_WIDTH;
      const h = C.CANVAS_HEIGHT;
      const sx = w * 0.5 + Math.cos(this.spotlightAngle) * 230;
      const sy = h * 0.5 + Math.sin(this.spotlightAngle) * 145;
      const r = 195;

      mctx.globalCompositeOperation = "source-over";
      mctx.clearRect(0, 0, w, h);
      mctx.fillStyle = "rgba(6, 16, 13, 0.48)";
      mctx.fillRect(0, 0, w, h);

      // Cut out bright spotlight circle smoothly
      mctx.globalCompositeOperation = "destination-out";
      const grad = mctx.createRadialGradient(sx, sy, r * 0.35, sx, sy, r);
      grad.addColorStop(0, "rgba(0,0,0,1)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      mctx.fillStyle = grad;
      mctx.beginPath();
      mctx.arc(sx, sy, r, 0, Math.PI * 2);
      mctx.fill();

      // Always keep selected tower gently visible for fair play
      if (this.selectedTower) {
        const tg = mctx.createRadialGradient(this.selectedTower.x, this.selectedTower.y, 20, this.selectedTower.x, this.selectedTower.y, 82);
        tg.addColorStop(0, "rgba(0,0,0,0.9)");
        tg.addColorStop(1, "rgba(0,0,0,0)");
        mctx.fillStyle = tg;
        mctx.beginPath();
        mctx.arc(this.selectedTower.x, this.selectedTower.y, 82, 0, Math.PI * 2);
        mctx.fill();
      }

      ctx.drawImage(this.maskCanvas, 0, 0);

      // Subtle warm golden spotlight rim
      ctx.save();
      ctx.strokeStyle = "rgba(228, 198, 120, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawTower(ctx, t) {
      const { x, y, def, level } = t;
      ctx.save();
      ctx.translate(x, y);

      // Pedestal shadow
      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.beginPath();
      ctx.ellipse(0, 12, 18, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Carved stone base
      ctx.fillStyle = "#263a33";
      ctx.strokeStyle = "#8a8572";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Wind resonance gauge arc around tower base
      const gaugeStart = -Math.PI * 0.5;
      const gaugeEnd = gaugeStart + Math.PI * 2 * Math.max(0, Math.min(1, t.gauge));
      ctx.strokeStyle = t.windAligned ? "#e4c678" : "#5ed4a8";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 21.5, gaugeStart, gaugeEnd);
      ctx.stroke();

      // Rotating anemometer cups / blades
      ctx.save();
      ctx.rotate(t.spin);
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = 2;
      const blades = def.id === "anemometer" ? 3 : 4;
      for (let i = 0; i < blades; i++) {
        const a = (i * Math.PI * 2) / blades;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 15);
        ctx.stroke();
        ctx.fillStyle = def.color;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 15, Math.sin(a) * 15, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Core gem
      ctx.fillStyle = def.color;
      ctx.strokeStyle = "#f4efe2";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Level pips
      for (let i = 0; i < level; i++) {
        ctx.fillStyle = "#e4c678";
        ctx.beginPath();
        ctx.arc(-6 + i * 6, 17, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clear wind-speed gauge bar showing current vs target (0-100)
      const gw = 38;
      const gh = 5;
      const gx = -gw / 2;
      const gy = 22;
      ctx.fillStyle = "rgba(11, 25, 21, 0.85)";
      ctx.fillRect(gx, gy, gw, gh);
      ctx.fillStyle = t.windAligned ? "#e4c678" : "#5ed4a8";
      ctx.fillRect(gx, gy, gw * Math.max(0, Math.min(1, t.gauge)), gh);
      const tx = gx + gw * Math.max(0, Math.min(1, t.targetValue / 100));
      ctx.fillStyle = "#f4efe2";
      ctx.fillRect(tx - 1, gy - 1.5, 2, gh + 3);

      ctx.restore();
    }

    drawJadeAnemometerRotor(ctx, x, y) {
      const angleRad = (-this.rotorAngleDeg * Math.PI) / 180;
      ctx.save();
      ctx.translate(x, y);

      // Soft ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
      ctx.beginPath();
      ctx.ellipse(0, 18, 30, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiered carved stone plinth
      ctx.fillStyle = "#2b3e36";
      ctx.strokeStyle = "#8a8572";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Engraved brass 0°–90° protractor arc
      ctx.strokeStyle = "rgba(228, 198, 120, 0.45)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 34, -Math.PI / 2, 0);
      ctx.stroke();

      // Active angle sweep arc
      ctx.strokeStyle = "#e4c678";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 34, angleRad, 0);
      ctx.stroke();

      // Angle indicator needle (0° = East, 90° = North)
      ctx.save();
      ctx.rotate(angleRad);
      ctx.strokeStyle = "#e4c678";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(36, 0);
      ctx.stroke();
      ctx.fillStyle = "#e4c678";
      ctx.beginPath();
      ctx.moveTo(39, 0);
      ctx.lineTo(32, -4);
      ctx.lineTo(32, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Spinning 3-cup jade & brass anemometer rotor
      ctx.save();
      ctx.rotate(this.rotorSpin);
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.save();
        ctx.rotate(a);

        // Brass spoke arm
        ctx.strokeStyle = "#c9ab62";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(22, 0);
        ctx.stroke();

        // Realistic hemispherical jade cup with shading
        const cupGrad = ctx.createRadialGradient(20, -2, 1, 22, 0, 8);
        cupGrad.addColorStop(0, "#b8f7dc");
        cupGrad.addColorStop(0.55, "#3ea882");
        cupGrad.addColorStop(1, "#124233");
        ctx.fillStyle = cupGrad;
        ctx.strokeStyle = "#e4c678";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(22, 0, 7.2, -Math.PI * 0.65, Math.PI * 0.65, false);
        ctx.quadraticCurveTo(18, 0, 22 + Math.cos(-Math.PI * 0.65) * 7.2, Math.sin(-Math.PI * 0.65) * 7.2);
        ctx.fill();
        ctx.stroke();

        // Specular highlight
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath();
        ctx.arc(23.5, -2.5, 1.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
      ctx.restore();

      // Central carved jade hub jewel
      const hubGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 10);
      hubGrad.addColorStop(0, "#d9fff0");
      hubGrad.addColorStop(0.5, "#46be93");
      hubGrad.addColorStop(1, "#144939");
      ctx.fillStyle = hubGrad;
      ctx.strokeStyle = "#e4c678";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Crisp live angle readout pill on canvas
      ctx.fillStyle = "rgba(11, 25, 21, 0.85)";
      ctx.strokeStyle = "rgba(228, 198, 120, 0.65)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-22, 32, 44, 18, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e4c678";
      ctx.font = "700 11px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round(this.rotorAngleDeg)}°`, 0, 41);

      ctx.restore();
    }

    drawCounterweight(ctx, x, y) {
      const shake = this.crackLevel >= 2 ? Math.sin(this.time * (this.crackLevel === 3 ? 38 : 18)) * this.crackLevel : 0;
      const pct = Math.max(0, Math.min(1, this.stability / 100));

      ctx.save();
      ctx.translate(x + shake, y);

      // Suspension beam from rotor plinth
      ctx.strokeStyle = "#8a8572";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-40, -14);
      ctx.lineTo(0, -14);
      ctx.lineTo(0, -4);
      ctx.stroke();

      // Carved stone counterweight block
      ctx.fillStyle = this.crackLevel >= 3 ? "#5a3d3b" : "#3a4942";
      ctx.strokeStyle = this.crackLevel >= 3 ? "#e2786c" : this.crackLevel >= 2 ? "#e4c678" : "#8a8572";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-16, -4, 32, 34, 6);
      ctx.fill();
      ctx.stroke();

      // Progressive crack lines
      if (this.crackLevel >= 1) {
        ctx.strokeStyle = this.crackLevel >= 3 ? "#ffb0a6" : "#e4c678";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-4, -3);
        ctx.lineTo(2, 7);
        ctx.lineTo(-2, 14);
        ctx.stroke();
      }
      if (this.crackLevel >= 2) {
        ctx.beginPath();
        ctx.moveTo(2, 7);
        ctx.lineTo(10, 13);
        ctx.moveTo(-2, 14);
        ctx.lineTo(-8, 22);
        ctx.stroke();
      }
      if (this.crackLevel >= 3) {
        ctx.beginPath();
        ctx.moveTo(-11, 4);
        ctx.lineTo(-2, 14);
        ctx.lineTo(8, 26);
        ctx.stroke();
      }

      // Stability gauge bar below block
      ctx.fillStyle = "rgba(11, 25, 21, 0.85)";
      ctx.fillRect(-18, 35, 36, 5);
      ctx.fillStyle = pct > 0.5 ? "#5ed4a8" : pct > 0.25 ? "#e4c678" : "#e2786c";
      ctx.fillRect(-18, 35, 36 * pct, 5);

      ctx.restore();
    }

    drawEnemy(ctx, e) {
      const { x, y, type } = e;
      ctx.save();
      ctx.translate(x, y);

      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.ellipse(0, 9, type.radius, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = e.slowTimer > 0 ? "#6fb2c4" : type.color;
      ctx.strokeStyle = type.trim;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, type.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // HP bar
      const pct = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(-14, -type.radius - 9, 28, 4);
      ctx.fillStyle = pct > 0.5 ? "#5ed4a8" : pct > 0.25 ? "#e4c678" : "#e2786c";
      ctx.fillRect(-14, -type.radius - 9, 28 * pct, 4);

      ctx.restore();
    }

    getTutorialHint() {
      if (this.tutorialDismissed || !this.state.is(GameState.PLAYING) || this.wave > 1) return null;
      if (this.currentLevelIndex === 1) {
        return {
          step: "Level 2 · Spotlight",
          html: `A rotating spotlight sweeps <strong>Koi Terrace</strong>. You can still select all 3 towers anytime with click or <code>W</code>/<code>S</code>.`,
        };
      }
      if (this.currentLevelIndex === 2) {
        return {
          step: "Level 3 · Counterweight",
          html: `Balance all 4 towers while keeping the rotor between <code>15°</code>–<code>75°</code> so the counterweight stays intact.`,
        };
      }
      if (this.currentLevelIndex === 3) {
        return {
          step: "Level 4 · Lantern Basin",
          html: `5 towers, spotlight &amp; counterweight active! Tune wind targets carefully and stay inside <code>15°</code>–<code>75°</code>.`,
        };
      }
      if (this.currentLevelIndex === 4) {
        return {
          step: "Level 5 · Imperial Gale",
          html: `Final defense with 6 towers, faster spotlight &amp; strict counterweight. Cycle with <code>W</code>/<code>S</code> and balance every breeze!`,
        };
      }
      if (this.currentLevelIndex !== 0) return null;
      const t1 = this.towers[0];
      const t2 = this.towers[1];
      if (!t1 || !t2) return null;
      if (this.selectedTower === t2) this.tutorialSelectedT2 = true;

      if (!this.tutorialMatchedT1) {
        return {
          step: "Level 1 · Step 1/3",
          html: `Use <code>A</code>/<code>D</code> or the slider to match <strong>${t1.def.name}</strong> to target <strong>${t1.targetValue}</strong>.`,
        };
      }
      if (!this.tutorialSelectedT2) {
        return {
          step: "Level 1 · Step 2/3",
          html: `Great! Press <code>W</code>/<code>S</code> or click <strong>${t2.def.name}</strong> to select the second tower.`,
        };
      }
      if (!this.tutorialMatchedT2) {
        return {
          step: "Level 1 · Step 3/3",
          html: `Match <strong>${t2.def.name}</strong> to target <strong>${t2.targetValue}</strong>, then press <code>Space</code> to send Wave 1.`,
        };
      }
      return {
        step: "Level 1 · Ready!",
        html: `Both towers are tuned! Press <code>Space</code> or click <strong>Send Wave</strong> to begin.`,
      };
    }

    emitState() {
      if (this.cb.onState) {
        this.cb.onState({
          mode: this.state.current,
          jade: this.jade,
          lives: this.lives,
          wave: this.wave,
          totalWaves: this.getTotalWaves(),
          score: this.score,
          lastStars: this.lastStars,
          lastReward: this.lastReward,
          hasNextLevel: this.currentLevelIndex + 1 < C.LEVELS.length,
          levelIndex: this.currentLevelIndex,
          levelName: (C.LEVELS[this.currentLevelIndex] || C.LEVELS[0]).name,
          progress: this.progress,
          wind: this.wind,
          rotorAngleDeg: Math.round(this.rotorTargetAngleDeg),
          stability: Math.round(this.stability),
          crackLevel: this.crackLevel,
          speedMult: this.speedMult,
          waveActive: this.spawnQueue.length > 0,
          buildTowerId: this.buildTowerId,
          selectedTower: this.selectedTower,
          selectedStats: this.selectedTower ? this.getTowerStats(this.selectedTower) : null,
          tutorial: this.getTutorialHint(),
        });
      }
    }
  }

  window.JadeAnemometerGame = JadeAnemometerGame;
})();
