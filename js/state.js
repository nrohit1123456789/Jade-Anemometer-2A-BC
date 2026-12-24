(function () {
  "use strict";

  const GameState = Object.freeze({
    MENU: "menu",
    PLAYING: "playing",
    PAUSED: "paused",
    WIN: "victory",
    GAME_OVER: "gameover",
  });

  const ALLOWED_TRANSITIONS = Object.freeze({
    [GameState.MENU]: [GameState.PLAYING],
    [GameState.PLAYING]: [GameState.PAUSED, GameState.WIN, GameState.GAME_OVER, GameState.MENU],
    [GameState.PAUSED]: [GameState.PLAYING, GameState.MENU],
    [GameState.WIN]: [GameState.PLAYING, GameState.MENU],
    [GameState.GAME_OVER]: [GameState.PLAYING, GameState.MENU],
  });

  class GameStateManager {
    constructor(initialState = GameState.MENU) {
      this.current = initialState;
      this.previous = null;
      this.reason = null;
      this.listeners = new Set();
    }

    is(state) {
      return this.current === state;
    }

    isActiveOverlay() {
      return this.current === GameState.MENU ||
        this.current === GameState.PAUSED ||
        this.current === GameState.WIN ||
        this.current === GameState.GAME_OVER;
    }

    canTransition(nextState) {
      if (nextState === this.current) return false;
      const allowed = ALLOWED_TRANSITIONS[this.current] || [];
      return allowed.includes(nextState);
    }

    transition(nextState, reason = null) {
      if (!this.canTransition(nextState)) return false;
      this.previous = this.current;
      this.current = nextState;
      this.reason = reason;
      this.notify();
      return true;
    }

    force(nextState, reason = null) {
      this.previous = this.current;
      this.current = nextState;
      this.reason = reason;
      this.notify();
    }

    subscribe(listener) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }

    notify() {
      const payload = {
        state: this.current,
        previous: this.previous,
        reason: this.reason,
      };
      this.listeners.forEach((fn) => fn(payload));
    }
  }

  window.GameState = GameState;
  window.GameStateManager = GameStateManager;
})();
