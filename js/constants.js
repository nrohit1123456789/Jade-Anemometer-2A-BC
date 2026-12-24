(function () {
  "use strict";

  const TILE_SIZE = 60;
  const GRID_COLS = 16;
  const GRID_ROWS = 10;
  const CANVAS_WIDTH = GRID_COLS * TILE_SIZE; // 960
  const CANVAS_HEIGHT = GRID_ROWS * TILE_SIZE; // 600

  // Winding stone garden path (in grid coordinates)
  const PATH_CELLS = [
    { c: 0, r: 2 }, { c: 1, r: 2 }, { c: 2, r: 2 }, { c: 3, r: 2 },
    { c: 3, r: 3 }, { c: 3, r: 4 }, { c: 3, r: 5 }, { c: 3, r: 6 },
    { c: 4, r: 6 }, { c: 5, r: 6 }, { c: 6, r: 6 }, { c: 7, r: 6 },
    { c: 7, r: 5 }, { c: 7, r: 4 }, { c: 7, r: 3 }, { c: 7, r: 2 },
    { c: 8, r: 2 }, { c: 9, r: 2 }, { c: 10, r: 2 }, { c: 11, r: 2 },
    { c: 11, r: 3 }, { c: 11, r: 4 }, { c: 11, r: 5 }, { c: 11, r: 6 }, { c: 11, r: 7 },
    { c: 12, r: 7 }, { c: 13, r: 7 }, { c: 14, r: 7 }, { c: 15, r: 7 },
  ];

  // Scenic pond tiles (unbuildable)
  const POND_CELLS = [
    { c: 1, r: 7 }, { c: 2, r: 7 }, { c: 1, r: 8 }, { c: 2, r: 8 },
    { c: 13, r: 1 }, { c: 14, r: 1 }, { c: 13, r: 2 }, { c: 14, r: 2 },
  ];

  // Decorative bamboo / stone lantern props (unbuildable)
  const PROP_CELLS = [
    { c: 5, r: 1, kind: "bamboo" },
    { c: 9, r: 5, kind: "lantern" },
    { c: 5, r: 8, kind: "lantern" },
    { c: 9, r: 8, kind: "bamboo" },
    { c: 14, r: 4, kind: "bamboo" },
    { c: 1, r: 4, kind: "blossom" },
    { c: 6, r: 2, kind: "blossom" },
    { c: 12, r: 4, kind: "blossom" },
  ];

  const WIND_DIRS = [
    { label: "E", angle: 0, speed: 50 },
    { label: "NE", angle: -Math.PI / 4, speed: 58 },
    { label: "SE", angle: Math.PI / 4, speed: 44 },
    { label: "N", angle: -Math.PI / 2, speed: 54 },
    { label: "S", angle: Math.PI / 2, speed: 46 },
    { label: "W", angle: Math.PI, speed: 52 },
  ];

  const TOWER_DEFS = [
    {
      id: "vane",
      key: "1",
      name: "Wind Vane",
      role: "Rapid dart",
      cost: 60,
      range: 138,
      damage: 18,
      fireRate: 1.35,
      color: "#5ed4a8",
      accent: "#e4c678",
      symbol: "✦",
      projectileSpeed: 420,
      splash: 0,
      slow: 0,
    },
    {
      id: "anemometer",
      key: "2",
      name: "Jade Cup",
      role: "Gust splash",
      cost: 95,
      range: 126,
      damage: 28,
      fireRate: 0.78,
      color: "#43b59c",
      accent: "#c9f3e1",
      symbol: "◎",
      projectileSpeed: 310,
      splash: 58,
      slow: 0,
    },
    {
      id: "chime",
      key: "3",
      name: "Mist Chime",
      role: "Slow aura",
      cost: 85,
      range: 130,
      damage: 11,
      fireRate: 1.1,
      color: "#88c9d9",
      accent: "#eaf7fa",
      symbol: "◌",
      projectileSpeed: 350,
      splash: 34,
      slow: 0.42,
    },
    {
      id: "lantern",
      key: "4",
      name: "Sun Lantern",
      role: "Long snipe",
      cost: 125,
      range: 205,
      damage: 56,
      fireRate: 0.55,
      color: "#e4c678",
      accent: "#ff9b5e",
      symbol: "◈",
      projectileSpeed: 540,
      splash: 0,
      slow: 0,
    },
  ];

  const ENEMY_TYPES = {
    beetle: { name: "Blight Beetle", hp: 58, speed: 64, reward: 12, radius: 12, color: "#6a4c57", trim: "#c97a7e" },
    moth:   { name: "Ember Moth",    hp: 40, speed: 98, reward: 14, radius: 11, color: "#b86b42", trim: "#f5c27b" },
    husk:   { name: "Iron Husk",     hp: 150, speed: 44, reward: 22, radius: 15, color: "#4b5563", trim: "#93a3b8" },
    sprite: { name: "Tempest Sprite",hp: 92, speed: 82, reward: 20, radius: 12, color: "#5e60ce", trim: "#a5b4fc" },
  };

  const WAVES = [
    [{ type: "beetle", count: 8, interval: 0.9 }],
    [{ type: "beetle", count: 10, interval: 0.78 }, { type: "moth", count: 4, interval: 0.65 }],
    [{ type: "beetle", count: 8, interval: 0.7 }, { type: "husk", count: 3, interval: 1.4 }],
    [{ type: "moth", count: 12, interval: 0.52 }],
    [{ type: "husk", count: 4, interval: 1.3 }, { type: "sprite", count: 6, interval: 0.8 }],
    [{ type: "beetle", count: 12, interval: 0.55 }, { type: "sprite", count: 8, interval: 0.7 }],
    [{ type: "husk", count: 6, interval: 1.15 }, { type: "moth", count: 10, interval: 0.5 }],
    [{ type: "sprite", count: 14, interval: 0.62 }, { type: "husk", count: 4, interval: 1.2 }],
    [{ type: "beetle", count: 14, interval: 0.45 }, { type: "husk", count: 6, interval: 1.0 }, { type: "sprite", count: 8, interval: 0.6 }],
    [{ type: "husk", count: 8, interval: 0.95 }, { type: "sprite", count: 12, interval: 0.5 }, { type: "moth", count: 12, interval: 0.38 }],
  ];

  const LEVELS = [
    {
      id: 1,
      name: "Dawn Courtyard",
      description: "2 starter towers · Learn rotor angle & wind matching",
      waves: 3,
      jade: 240,
      lives: 20,
      starters: [
        { defIndex: 0, c: 2, r: 3, target: 42 },
        { defIndex: 1, c: 4, r: 5, target: 58 },
      ],
    },
    {
      id: 2,
      name: "Koi Terrace",
      description: "3 starter towers · Rotating spotlight & mixed waves",
      waves: 6,
      jade: 220,
      lives: 18,
      starters: [
        { defIndex: 0, c: 2, r: 3, target: 36 },
        { defIndex: 2, c: 6, r: 5, target: 52 },
        { defIndex: 1, c: 10, r: 3, target: 64 },
      ],
    },
    {
      id: 3,
      name: "Jade Sanctum",
      description: "4 starter towers · Counterweight challenge & full defense",
      waves: 10,
      jade: 210,
      lives: 16,
      starters: [
        { defIndex: 0, c: 2, r: 3, target: 34 },
        { defIndex: 1, c: 4, r: 5, target: 48 },
        { defIndex: 2, c: 8, r: 4, target: 56 },
        { defIndex: 3, c: 12, r: 6, target: 68 },
      ],
    },
    {
      id: 4,
      name: "Lantern Basin",
      description: "5 starter towers · Spotlight & counterweight combined",
      waves: 10,
      jade: 230,
      lives: 16,
      starters: [
        { defIndex: 0, c: 2, r: 3, target: 32 },
        { defIndex: 1, c: 4, r: 5, target: 44 },
        { defIndex: 2, c: 6, r: 5, target: 52 },
        { defIndex: 0, c: 8, r: 4, target: 60 },
        { defIndex: 3, c: 12, r: 6, target: 68 },
      ],
    },
    {
      id: 5,
      name: "Imperial Gale",
      description: "6 starter towers · Master spotlight, wind & stability",
      waves: 10,
      jade: 250,
      lives: 16,
      starters: [
        { defIndex: 0, c: 2, r: 3, target: 30 },
        { defIndex: 1, c: 4, r: 5, target: 40 },
        { defIndex: 2, c: 6, r: 5, target: 48 },
        { defIndex: 1, c: 8, r: 4, target: 56 },
        { defIndex: 0, c: 10, r: 3, target: 62 },
        { defIndex: 3, c: 12, r: 6, target: 70 },
      ],
    },
  ];

  window.JADE_CONFIG = {
    TILE_SIZE,
    GRID_COLS,
    GRID_ROWS,
    CANVAS_WIDTH,
    CANVAS_HEIGHT,
    PATH_CELLS,
    POND_CELLS,
    PROP_CELLS,
    WIND_DIRS,
    TOWER_DEFS,
    ENEMY_TYPES,
    WAVES,
    LEVELS,
  };
})();
