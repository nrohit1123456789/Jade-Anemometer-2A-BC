(function () {
  "use strict";

  const C = window.JADE_CONFIG;
  const Sound = window.JadeSound;
  const GameState = window.GameState;
  const canvas = document.getElementById("game-canvas");

  const el = {
    hudTop: document.getElementById("hud-top"),
    hudBottom: document.getElementById("hud-bottom"),
    menuOverlay: document.getElementById("menu-overlay"),
    levelSelectOverlay: document.getElementById("level-select-overlay"),
    levelGrid: document.getElementById("level-grid"),
    howtoOverlay: document.getElementById("howto-overlay"),
    pauseOverlay: document.getElementById("pause-overlay"),
    endOverlay: document.getElementById("end-overlay"),
    endEyebrow: document.getElementById("end-eyebrow"),
    endTitle: document.getElementById("end-title"),
    endStars: document.getElementById("end-stars"),
    endSummary: document.getElementById("end-summary"),
    endStats: document.getElementById("end-stats"),
    btnNextLevel: document.getElementById("btn-next-level"),
    btnPlayAgain: document.getElementById("btn-play-again"),
    hudJade: document.getElementById("hud-jade"),
    hudLives: document.getElementById("hud-lives"),
    hudWave: document.getElementById("hud-wave"),
    hudScore: document.getElementById("hud-score"),
    hudStability: document.getElementById("hud-stability"),
    hudStabilityPill: document.getElementById("hud-stability-pill"),
    hudWindText: document.getElementById("hud-wind-text"),
    windArrow: document.getElementById("wind-arrow"),
    rotorSlider: document.getElementById("rotor-angle-slider"),
    hudRotorAngle: document.getElementById("hud-rotor-angle"),
    tutorialBanner: document.getElementById("tutorial-banner"),
    tutorialStep: document.getElementById("tutorial-step"),
    tutorialText: document.getElementById("tutorial-text"),
    btnTutorialDismiss: document.getElementById("btn-tutorial-dismiss"),
    btnWave: document.getElementById("btn-wave"),
    btnSpeed: document.getElementById("btn-speed"),
    btnSound: document.getElementById("btn-sound"),
    btnMenuSound: document.getElementById("btn-menu-sound"),
    btnSoundPause: document.getElementById("btn-sound-pause"),
    btnPause: document.getElementById("btn-pause"),
    towerBar: document.getElementById("tower-bar"),
    inspector: document.getElementById("tower-inspector"),
    inspName: document.getElementById("insp-name"),
    inspLevel: document.getElementById("insp-level"),
    inspStats: document.getElementById("insp-stats"),
    btnUpgrade: document.getElementById("btn-upgrade"),
    btnSell: document.getElementById("btn-sell"),
  };

  function buildTowerBar(game) {
    el.towerBar.innerHTML = "";
    C.TOWER_DEFS.forEach((def) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tower-card";
      btn.dataset.id = def.id;
      btn.innerHTML = `
        <div class="tower-swatch" style="background:${def.color}">${def.symbol}</div>
        <div class="tower-info">
          <span class="tower-name">${def.name} <small style="color:var(--muted)">[${def.key}]</small></span>
          <span class="tower-role">${def.role}</span>
          <span class="tower-cost">◈ ${def.cost}</span>
        </div>
      `;
      btn.addEventListener("click", () => game.selectBuildTower(def.id));
      el.towerBar.appendChild(btn);
    });
  }

  function renderLevelGrid(game, progress) {
    if (!el.levelGrid) return;
    el.levelGrid.innerHTML = "";
    C.LEVELS.forEach((lvl, idx) => {
      const unlocked = lvl.id <= progress.unlockedLevel;
      const completed = progress.completed.includes(lvl.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className = `level-card${unlocked ? "" : " locked"}${completed ? " completed" : ""}`;
      card.disabled = !unlocked;
      const badgeText = completed ? "Completed" : unlocked ? "Unlocked" : "Locked";
      const starsCount = (progress.bestStars && progress.bestStars[lvl.id]) || 0;
      const starsHtml = completed ? `${"★".repeat(starsCount)}${"☆".repeat(3 - starsCount)}` : "";
      const bestScore = (progress.bestScores && progress.bestScores[lvl.id]) || 0;
      card.innerHTML = `
        <span class="level-badge">Level ${lvl.id} · ${badgeText}</span>
        <h3>${lvl.name}</h3>
        <p>${lvl.description}</p>
        <p style="color:var(--gold);font-weight:700">${lvl.waves} Waves${starsHtml ? ` · ${starsHtml}` : ""}${bestScore ? ` · ${bestScore}` : ""}</p>
      `;
      if (unlocked) {
        card.addEventListener("click", () => {
          el.levelSelectOverlay.classList.add("hidden");
          game.startLevel(idx);
        });
      }
      el.levelGrid.appendChild(card);
    });
  }

  function updateSoundLabels() {
    el.btnSound.textContent = Sound.enabled ? "Sound On" : "Sound Off";
    el.btnMenuSound.textContent = Sound.enabled ? "Sound: On" : "Sound: Off";
    if (el.btnSoundPause) el.btnSoundPause.textContent = Sound.enabled ? "Sound: On" : "Sound: Off";
  }

  const game = new window.JadeAnemometerGame(canvas, {
    onState(s) {
      const inGame = s.mode === GameState.PLAYING || s.mode === GameState.PAUSED;
      el.hudTop.classList.toggle("hidden", !inGame);
      el.hudBottom.classList.toggle("hidden", !inGame);
      el.menuOverlay.classList.toggle("hidden", s.mode !== GameState.MENU);
      el.pauseOverlay.classList.toggle("hidden", s.mode !== GameState.PAUSED);
      el.endOverlay.classList.toggle("hidden", s.mode !== GameState.GAME_OVER && s.mode !== GameState.WIN);

      if (s.mode === GameState.WIN) {
        el.endEyebrow.textContent = "Courtyard Restored";
        el.endTitle.textContent = `Level ${s.levelIndex + 1} Complete!`;
        if (el.endStars) el.endStars.textContent = `${"★".repeat(s.lastStars)}${"☆".repeat(3 - s.lastStars)}`;
        if (el.btnNextLevel) el.btnNextLevel.classList.toggle("hidden", !s.hasNextLevel);
        if (el.btnPlayAgain) el.btnPlayAgain.className = s.hasNextLevel ? "btn btn-secondary" : "btn btn-primary";
        el.endSummary.textContent = `Earned +${s.lastReward} Jade reward. ${s.progress.completed.length} / ${C.LEVELS.length} levels cleared.`;
        if (el.endStats) {
          const best = (s.progress.bestScores && s.progress.bestScores[s.levelIndex + 1]) || s.score;
          el.endStats.innerHTML = `
            <div class="end-stat-box"><span>Score</span><strong>${s.score}</strong></div>
            <div class="end-stat-box"><span>Best</span><strong>${best}</strong></div>
            <div class="end-stat-box"><span>Unlocked</span><strong>${s.progress.unlockedLevel} / ${C.LEVELS.length}</strong></div>
          `;
        }
      } else if (s.mode === GameState.GAME_OVER) {
        el.endEyebrow.textContent = "Shrine Overrun";
        el.endTitle.textContent = "Game Over";
        if (el.endStars) el.endStars.textContent = "";
        if (el.btnNextLevel) el.btnNextLevel.classList.add("hidden");
        if (el.btnPlayAgain) el.btnPlayAgain.className = "btn btn-primary";
        el.endSummary.textContent = `Reached Wave ${s.wave} of ${s.totalWaves}. Your unlocked levels are saved.`;
        if (el.endStats) {
          el.endStats.innerHTML = `
            <div class="end-stat-box"><span>Score</span><strong>${s.score}</strong></div>
            <div class="end-stat-box"><span>Stability</span><strong>${s.stability}%</strong></div>
            <div class="end-stat-box"><span>Unlocked</span><strong>${s.progress.unlockedLevel} / ${C.LEVELS.length}</strong></div>
          `;
        }
      }

      el.hudJade.textContent = s.jade;
      el.hudLives.textContent = s.lives;
      el.hudWave.textContent = `${s.wave} / ${s.totalWaves}`;
      if (el.hudScore) el.hudScore.textContent = s.score;
      if (el.hudStability && el.hudStabilityPill) {
        el.hudStability.textContent = `${s.stability}%`;
        el.hudStabilityPill.classList.toggle("warning", s.crackLevel === 2);
        el.hudStabilityPill.classList.toggle("critical", s.crackLevel >= 3);
      }
      el.hudWindText.textContent = `${s.wind.label} · ${s.wind.speed} kt`;
      el.windArrow.style.transform = `translate(-50%, -50%) rotate(${(s.wind.angle * 180) / Math.PI}deg)`;
      if (el.hudRotorAngle) el.hudRotorAngle.textContent = `${s.rotorAngleDeg}°`;
      if (el.rotorSlider && document.activeElement !== el.rotorSlider) {
        el.rotorSlider.value = s.rotorAngleDeg;
      }
      el.btnSpeed.textContent = `${s.speedMult}×`;
      el.btnWave.disabled = s.waveActive || s.wave >= s.totalWaves;
      el.btnWave.textContent = s.wave >= s.totalWaves ? "Final Wave" : s.waveActive ? "Wave Active" : `Send Wave ${s.wave + 1}`;

      Array.from(el.towerBar.children).forEach((card) => {
        const def = C.TOWER_DEFS.find((d) => d.id === card.dataset.id);
        card.classList.toggle("selected", s.buildTowerId === def.id);
        card.classList.toggle("unaffordable", s.jade < def.cost);
      });

      if (s.tutorial && el.tutorialBanner) {
        el.tutorialBanner.classList.remove("hidden");
        el.tutorialStep.textContent = s.tutorial.step;
        el.tutorialText.innerHTML = s.tutorial.html;
      } else if (el.tutorialBanner) {
        el.tutorialBanner.classList.add("hidden");
      }

      renderLevelGrid(game, s.progress);

      if (s.selectedTower && s.selectedStats) {
        const t = s.selectedTower;
        const st = s.selectedStats;
        el.inspector.classList.remove("hidden");
        el.inspName.textContent = t.def.name;
        el.inspLevel.textContent = `Lv ${t.level}${st.windAligned ? " · Wind+" : ""}`;
        el.inspStats.textContent = `DMG ${st.damage} · RNG ${st.range} · Wind ${st.windValue}/${st.targetValue} · Gauge ${st.gaugePercent}%`;
        el.btnUpgrade.disabled = t.level >= t.maxLevel || s.jade < st.upgradeCost;
        el.btnUpgrade.textContent = t.level >= t.maxLevel ? "Max Level" : `Upgrade (${st.upgradeCost})`;
        el.btnSell.textContent = `Sell (+${st.sellValue})`;
      } else {
        el.inspector.classList.add("hidden");
      }
    },
  });

  buildTowerBar(game);
  updateSoundLabels();

  // Global subtle button click sound (starts Web Audio only after user interaction)
  document.addEventListener("click", (e) => {
    if (e.target.closest("button")) {
      Sound.click();
    }
  });

  // Button bindings
  document.getElementById("btn-play").addEventListener("click", () => game.startGame());
  document.getElementById("btn-levels").addEventListener("click", () => {
    renderLevelGrid(game, game.progress);
    el.levelSelectOverlay.classList.remove("hidden");
  });
  document.getElementById("btn-levels-close").addEventListener("click", () => el.levelSelectOverlay.classList.add("hidden"));
  document.getElementById("btn-howto").addEventListener("click", () => el.howtoOverlay.classList.remove("hidden"));
  document.getElementById("btn-howto-close").addEventListener("click", () => el.howtoOverlay.classList.add("hidden"));
  document.getElementById("btn-wave").addEventListener("click", () => game.sendNextWave());
  document.getElementById("btn-speed").addEventListener("click", () => game.toggleSpeed());
  document.getElementById("btn-pause").addEventListener("click", () => game.togglePause());
  document.getElementById("btn-resume").addEventListener("click", () => game.togglePause());
  document.getElementById("btn-restart-pause").addEventListener("click", () => game.startGame());
  document.getElementById("btn-menu-pause").addEventListener("click", () => game.goToMenu());
  document.getElementById("btn-play-again").addEventListener("click", () => game.startGame());
  if (el.btnNextLevel) el.btnNextLevel.addEventListener("click", () => game.startNextLevel());
  const btnLevelsEnd = document.getElementById("btn-levels-end");
  if (btnLevelsEnd) {
    btnLevelsEnd.addEventListener("click", () => {
      game.goToMenu();
      renderLevelGrid(game, game.progress);
      el.levelSelectOverlay.classList.remove("hidden");
    });
  }
  document.getElementById("btn-menu-end").addEventListener("click", () => game.goToMenu());
  document.getElementById("btn-upgrade").addEventListener("click", () => game.upgradeSelected());
  document.getElementById("btn-sell").addEventListener("click", () => game.sellSelected());
  const btnRotorDec = document.getElementById("btn-rotor-dec");
  const btnRotorInc = document.getElementById("btn-rotor-inc");
  if (btnRotorDec) btnRotorDec.addEventListener("click", () => game.adjustRotorAngle(-5));
  if (btnRotorInc) btnRotorInc.addEventListener("click", () => game.adjustRotorAngle(5));
  if (el.rotorSlider) {
    el.rotorSlider.addEventListener("input", (e) => game.setRotorAngle(e.target.value));
  }
  if (el.btnTutorialDismiss) {
    el.btnTutorialDismiss.addEventListener("click", () => {
      game.tutorialDismissed = true;
      game.emitState();
    });
  }

  const onToggleSound = () => {
    Sound.toggle();
    updateSoundLabels();
  };
  el.btnSound.addEventListener("click", onToggleSound);
  el.btnMenuSound.addEventListener("click", onToggleSound);
  if (el.btnSoundPause) el.btnSoundPause.addEventListener("click", onToggleSound);

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if (key === "m") {
      Sound.toggle();
      updateSoundLabels();
      return;
    }
    if (!game.state.is(GameState.PLAYING) && !game.state.is(GameState.PAUSED)) return;
    if (key === "p") {
      game.togglePause();
    } else if (key === "r") {
      game.startGame();
    } else if (key === "a" || e.key === "ArrowLeft") {
      e.preventDefault();
      game.adjustRotorAngle(-5);
    } else if (key === "d" || e.key === "ArrowRight") {
      e.preventDefault();
      game.adjustRotorAngle(5);
    } else if (key === "w" || e.key === "ArrowUp") {
      e.preventDefault();
      game.cycleTower(-1);
    } else if (key === "s" || e.key === "ArrowDown") {
      e.preventDefault();
      game.cycleTower(1);
    } else if (e.key === "Escape") {
      game.clearSelection();
    } else if (e.key === " ") {
      e.preventDefault();
      game.confirmAction();
    } else if (["1", "2", "3", "4"].includes(e.key)) {
      const def = C.TOWER_DEFS[Number(e.key) - 1];
      if (def) game.selectBuildTower(def.id);
    }
  });
})();
