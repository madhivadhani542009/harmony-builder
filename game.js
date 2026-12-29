(() => {
  "use strict";

  // =========================================================================
  // Canvas & Dimensions
  // =========================================================================
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 540;

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = LOGICAL_WIDTH * dpr;
    canvas.height = LOGICAL_HEIGHT * dpr;
    canvas.style.width = `${LOGICAL_WIDTH}px`;
    canvas.style.height = `${LOGICAL_HEIGHT}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);

  // =========================================================================
  // Game State Variables
  // =========================================================================
  const GameState = Object.freeze({
    MENU: "MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
  });

  const game = {
    state: GameState.MENU,
    score: 0,
    level: 1,
    harmony: 75,
    maxHarmony: 100,
    elapsedTime: 0,
    lastTimestamp: 0,
    bpm: 110,
    beatPhase: 0,
  };

  // =========================================================================
  // Keyboard Input
  // =========================================================================
  const keyboard = {
    keys: new Set(),
    justPressed: new Set(),
    justReleased: new Set(),
  };

  const BLOCKED_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Space",
  ]);

  window.addEventListener("keydown", (e) => {
    if (BLOCKED_KEYS.has(e.code)) {
      e.preventDefault();
    }
    if (!keyboard.keys.has(e.code)) {
      keyboard.justPressed.add(e.code);
    }
    keyboard.keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => {
    keyboard.keys.delete(e.code);
    keyboard.justReleased.add(e.code);
  });

  window.addEventListener("blur", () => {
    keyboard.keys.clear();
  });

  function isKeyDown(code) {
    return keyboard.keys.has(code);
  }

  function wasKeyPressed(code) {
    return keyboard.justPressed.has(code);
  }

  // =========================================================================
  // Mouse Input
  // =========================================================================
  const mouse = {
    x: LOGICAL_WIDTH / 2,
    y: LOGICAL_HEIGHT / 2,
    isDown: false,
    justPressed: false,
    justReleased: false,
    button: 0,
  };

  function updateMousePosition(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = LOGICAL_WIDTH / rect.width;
    const scaleY = LOGICAL_HEIGHT / rect.height;
    mouse.x = (e.clientX - rect.left) * scaleX;
    mouse.y = (e.clientY - rect.top) * scaleY;
  }

  canvas.addEventListener("mousemove", (e) => {
    updateMousePosition(e);
  });

  canvas.addEventListener("mousedown", (e) => {
    updateMousePosition(e);
    mouse.isDown = true;
    mouse.justPressed = true;
    mouse.button = e.button;
  });

  window.addEventListener("mouseup", (e) => {
    if (mouse.isDown) {
      updateMousePosition(e);
      mouse.isDown = false;
      mouse.justReleased = true;
    }
  });

  function clearFrameInputs() {
    keyboard.justPressed.clear();
    keyboard.justReleased.clear();
    mouse.justPressed = false;
    mouse.justReleased = false;
  }

  // =========================================================================
  // Musical Environment Data: Piano Keys, Instruments, Floating Notes
  // =========================================================================
  const NOTE_COLORS = [
    "#ff6b8b", // Coral Pink
    "#ffa94d", // Warm Orange
    "#ffd43b", // Sunny Yellow
    "#69db7c", // Mint Green
    "#4dabf7", // Sky Blue
    "#9775fa", // Lavender
    "#f783ac", // Rose
  ];

  const PIANO_Y = 385;
  const WHITE_KEY_W = 56;
  const WHITE_KEY_H = 130;
  const BLACK_KEY_W = 34;
  const BLACK_KEY_H = 80;
  const WHITE_KEY_COUNT = 10;
  const PIANO_START_X = (LOGICAL_WIDTH - WHITE_KEY_COUNT * WHITE_KEY_W) / 2;

  const WHITE_NOTES = [
    { label: "C", key: "KeyA", keyHint: "A", color: NOTE_COLORS[0] },
    { label: "D", key: "KeyS", keyHint: "S", color: NOTE_COLORS[1] },
    { label: "E", key: "KeyD", keyHint: "D", color: NOTE_COLORS[2] },
    { label: "F", key: "KeyF", keyHint: "F", color: NOTE_COLORS[3] },
    { label: "G", key: "KeyG", keyHint: "G", color: NOTE_COLORS[4] },
    { label: "A", key: "KeyH", keyHint: "H", color: NOTE_COLORS[5] },
    { label: "B", key: "KeyJ", keyHint: "J", color: NOTE_COLORS[6] },
    { label: "C5", key: "KeyK", keyHint: "K", color: NOTE_COLORS[0] },
    { label: "D5", key: "KeyL", keyHint: "L", color: NOTE_COLORS[1] },
    { label: "E5", key: "Semicolon", keyHint: ";", color: NOTE_COLORS[2] },
  ];

  // Black key positions relative to white key index (placed between i and i+1)
  const BLACK_NOTES = [
    { afterWhite: 0, label: "C#", key: "KeyW", keyHint: "W", color: "#ff8787" },
    { afterWhite: 1, label: "D#", key: "KeyE", keyHint: "E", color: "#ffc078" },
    { afterWhite: 3, label: "F#", key: "KeyT", keyHint: "T", color: "#8ce99a" },
    { afterWhite: 4, label: "G#", key: "KeyY", keyHint: "Y", color: "#74c0fc" },
    { afterWhite: 5, label: "A#", key: "KeyU", keyHint: "U", color: "#b197fc" },
    { afterWhite: 7, label: "C#5", key: "KeyO", keyHint: "O", color: "#ff8787" },
    { afterWhite: 8, label: "D#5", key: "KeyP", keyHint: "P", color: "#ffc078" },
  ];

  const pianoKeys = [];

  WHITE_NOTES.forEach((n, idx) => {
    pianoKeys.push({
      ...n,
      isBlack: false,
      x: PIANO_START_X + idx * WHITE_KEY_W,
      y: PIANO_Y,
      w: WHITE_KEY_W - 4,
      h: WHITE_KEY_H,
      pressed: false,
      glow: 0,
    });
  });

  BLACK_NOTES.forEach((n) => {
    pianoKeys.push({
      ...n,
      isBlack: true,
      x: PIANO_START_X + (n.afterWhite + 1) * WHITE_KEY_W - BLACK_KEY_W / 2 - 2,
      y: PIANO_Y,
      w: BLACK_KEY_W,
      h: BLACK_KEY_H,
      pressed: false,
      glow: 0,
    });
  });

  // Musical Instruments on stage
  const instruments = [
    {
      id: "guitar",
      name: "Acoustic Lyre",
      x: 155,
      y: 235,
      color: "#ffa94d",
      accent: "#ffd43b",
      pulse: 0,
    },
    {
      id: "synth",
      name: "Harmonic Chimes",
      x: 480,
      y: 165,
      color: "#4dabf7",
      accent: "#9775fa",
      pulse: 0,
    },
    {
      id: "drums",
      name: "Rhythm Drums",
      x: 805,
      y: 235,
      color: "#ff6b8b",
      accent: "#69db7c",
      pulse: 0,
    },
  ];

  // Floating musical notes
  const NOTE_SYMBOLS = ["♪", "♫", "♩", "♬"];
  const floatingNotes = [];

  function spawnNote(x, y, color, isBig = false) {
    floatingNotes.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 28,
      vy: -(45 + Math.random() * 45),
      symbol: NOTE_SYMBOLS[Math.floor(Math.random() * NOTE_SYMBOLS.length)],
      color,
      size: isBig ? 28 : 20 + Math.random() * 8,
      alpha: 1,
      swayPhase: Math.random() * Math.PI * 2,
      life: 0,
      maxLife: 2.2 + Math.random() * 1.0,
    });
  }

  // Seed a few ambient notes
  for (let i = 0; i < 8; i++) {
    spawnNote(
      100 + Math.random() * (LOGICAL_WIDTH - 200),
      120 + Math.random() * 220,
      NOTE_COLORS[i % NOTE_COLORS.length]
    );
  }

  let ambientSpawnTimer = 0;

  // =========================================================================
  // Update
  // =========================================================================
  function isPointInRect(px, py, rx, ry, rw, rh) {
    return px >= rx && px <= rx + rw && py >= ry && py <= ry + rh;
  }

  function triggerPianoKey(keyObj) {
    keyObj.glow = 1;
    game.score += 10;
    game.harmony = Math.min(game.maxHarmony, game.harmony + 1.5);
    spawnNote(keyObj.x + keyObj.w / 2, keyObj.y - 8, keyObj.color, true);

    // Pulse a matching instrument
    const inst =
      instruments[Math.floor(Math.random() * instruments.length)];
    inst.pulse = 1;
  }

  function update(dt) {
    // Beat phase runs gently in all states for visual life
    game.beatPhase = (game.beatPhase + (dt * game.bpm) / 60) % 1;

    if (game.state === GameState.MENU) {
      if (wasKeyPressed("Space") || wasKeyPressed("Enter") || mouse.justPressed) {
        game.state = GameState.PLAYING;
      }
      updateFloatingNotes(dt);
      return;
    }

    if (wasKeyPressed("Escape")) {
      game.state =
        game.state === GameState.PLAYING ? GameState.PAUSED : GameState.PLAYING;
      return;
    }

    if (game.state === GameState.PAUSED) {
      return;
    }

    // PLAYING state update
    game.elapsedTime += dt;

    // Ambient floating notes
    ambientSpawnTimer += dt;
    if (ambientSpawnTimer >= 0.9) {
      ambientSpawnTimer = 0;
      const color = NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)];
      spawnNote(120 + Math.random() * (LOGICAL_WIDTH - 240), 340, color, false);
    }

    // Check piano key input (check black keys first since they sit on top)
    let mouseHitKey = null;
    if (mouse.isDown) {
      for (let i = pianoKeys.length - 1; i >= 0; i--) {
        const k = pianoKeys[i];
        if (isPointInRect(mouse.x, mouse.y, k.x, k.y, k.w, k.h)) {
          mouseHitKey = k;
          break;
        }
      }
    }

    for (const k of pianoKeys) {
      const keyHeld = isKeyDown(k.key);
      const keyJust = wasKeyPressed(k.key);
      const mouseJust = mouse.justPressed && mouseHitKey === k;

      k.pressed = keyHeld || mouseHitKey === k;
      if (keyJust || mouseJust) {
        triggerPianoKey(k);
      }
      k.glow = Math.max(0, k.glow - dt * 2.5);
    }

    // Instrument click interaction
    if (mouse.justPressed && !mouseHitKey) {
      for (const inst of instruments) {
        const dist = Math.hypot(mouse.x - inst.x, mouse.y - inst.y);
        if (dist <= 55) {
          inst.pulse = 1;
          game.score += 15;
          spawnNote(inst.x, inst.y - 30, inst.color, true);
          spawnNote(inst.x + 18, inst.y - 20, inst.accent, false);
        }
      }
    }

    for (const inst of instruments) {
      inst.pulse = Math.max(0, inst.pulse - dt * 2.2);
    }

    updateFloatingNotes(dt);
  }

  function updateFloatingNotes(dt) {
    for (let i = floatingNotes.length - 1; i >= 0; i--) {
      const n = floatingNotes[i];
      n.life += dt;
      n.x += n.vx * dt + Math.sin(n.life * 3 + n.swayPhase) * 18 * dt;
      n.y += n.vy * dt;
      n.alpha = Math.max(0, 1 - n.life / n.maxLife);

      if (n.life >= n.maxLife || n.y < -40) {
        floatingNotes.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // Render Helpers
  // =========================================================================
  function renderBackground() {
    // Rich stage gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    bgGrad.addColorStop(0, "#17142b");
    bgGrad.addColorStop(0.55, "#231d42");
    bgGrad.addColorStop(1, "#141829");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Soft colourful stage spotlights
    const spots = [
      { x: 180, y: 180, r: 220, color: "rgba(255, 107, 139, 0.10)" },
      { x: 480, y: 140, r: 260, color: "rgba(77, 171, 247, 0.12)" },
      { x: 780, y: 180, r: 220, color: "rgba(105, 219, 124, 0.10)" },
    ];
    for (const s of spots) {
      const g = ctx.createRadialGradient(s.x, s.y, 10, s.x, s.y, s.r);
      g.addColorStop(0, s.color);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }
  }

  function renderRhythmPatterns() {
    const pulse = Math.sin(game.beatPhase * Math.PI * 2) * 0.5 + 0.5;

    // 1. Concentric rhythm rings in center stage
    ctx.save();
    const cx = LOGICAL_WIDTH / 2;
    const cy = 220;
    for (let i = 0; i < 3; i++) {
      const radius = 70 + i * 48 + pulse * 14;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(151, 117, 250, ${0.14 - i * 0.035})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();

    // 2. Decorative musical staff lines across the stage
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const y = 265 + i * 12;
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(LOGICAL_WIDTH - 40, y);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Equalizer / rhythm bars behind the piano
    ctx.save();
    const barCount = 32;
    const barWidth = 18;
    const gap = 10;
    const startX = (LOGICAL_WIDTH - barCount * (barWidth + gap)) / 2;
    for (let i = 0; i < barCount; i++) {
      const wave =
        Math.sin(game.elapsedTime * 4 + i * 0.45) * 0.5 +
        Math.cos(game.elapsedTime * 2.5 - i * 0.3) * 0.5;
      const barH = 14 + Math.abs(wave) * 34 + pulse * 10;
      const x = startX + i * (barWidth + gap);
      const y = PIANO_Y - barH - 8;
      ctx.fillStyle = NOTE_COLORS[i % NOTE_COLORS.length];
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, 4);
      ctx.fill();
    }
    ctx.restore();
  }

  function renderInstruments() {
    const bob = Math.sin(game.elapsedTime * 2.4) * 4;

    for (const inst of instruments) {
      ctx.save();
      const scale = 1 + inst.pulse * 0.12;
      ctx.translate(inst.x, inst.y + bob);
      ctx.scale(scale, scale);

      // Glow aura
      if (inst.pulse > 0.05) {
        ctx.beginPath();
        ctx.arc(0, 0, 56, 0, Math.PI * 2);
        ctx.fillStyle = `${inst.color}33`;
        ctx.fill();
      }

      if (inst.id === "guitar") {
        // Stylized Acoustic Lyre / Guitar
        ctx.fillStyle = inst.color;
        ctx.beginPath();
        ctx.ellipse(0, 14, 30, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, -14, 20, 22, 0, 0, Math.PI * 2);
        ctx.fill();

        // Sound hole
        ctx.fillStyle = "#231d42";
        ctx.beginPath();
        ctx.arc(0, 10, 10, 0, Math.PI * 2);
        ctx.fill();

        // Neck & strings
        ctx.fillStyle = inst.accent;
        ctx.fillRect(-5, -58, 10, 42);
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = 1;
        for (let s = -3; s <= 3; s += 2) {
          ctx.beginPath();
          ctx.moveTo(s, -56);
          ctx.lineTo(s, 32);
          ctx.stroke();
        }
      } else if (inst.id === "synth") {
        // Harmonic Chimes / Xylophone arc
        const barColors = ["#ff6b8b", "#ffa94d", "#ffd43b", "#69db7c", "#4dabf7"];
        for (let i = 0; i < 5; i++) {
          const bx = -44 + i * 22;
          const bh = 52 - i * 5;
          ctx.fillStyle = barColors[i];
          ctx.beginPath();
          ctx.roundRect(bx - 7, -bh / 2, 14, bh, 5);
          ctx.fill();
        }
      } else if (inst.id === "drums") {
        // Rhythm Drums
        ctx.fillStyle = inst.color;
        ctx.beginPath();
        ctx.ellipse(-18, 6, 22, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff5f7";
        ctx.beginPath();
        ctx.ellipse(-18, 2, 18, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = inst.accent;
        ctx.beginPath();
        ctx.ellipse(20, -6, 20, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f3fff6";
        ctx.beginPath();
        ctx.ellipse(20, -9, 16, 9, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Label
      ctx.fillStyle = "rgba(230, 232, 240, 0.75)";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(inst.name, 0, 62);

      ctx.restore();
    }
  }

  function renderFloatingNotes() {
    for (const n of floatingNotes) {
      ctx.save();
      ctx.globalAlpha = n.alpha;
      ctx.fillStyle = n.color;
      ctx.font = `bold ${Math.round(n.size)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(n.symbol, n.x, n.y);
      ctx.restore();
    }
  }

  function renderPiano() {
    // Piano dock backing
    ctx.save();
    ctx.fillStyle = "#0e101b";
    ctx.beginPath();
    ctx.roundRect(
      PIANO_START_X - 14,
      PIANO_Y - 12,
      WHITE_KEY_COUNT * WHITE_KEY_W + 24,
      WHITE_KEY_H + 24,
      12
    );
    ctx.fill();
    ctx.strokeStyle = "#313654";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Draw white keys first, then black keys
    for (const k of pianoKeys) {
      if (k.isBlack) continue;
      ctx.save();
      const pressOffset = k.pressed ? 4 : 0;
      ctx.fillStyle = k.pressed || k.glow > 0.15 ? k.color : "#f4f6fc";
      ctx.beginPath();
      ctx.roundRect(k.x, k.y + pressOffset, k.w, k.h - pressOffset, [4, 4, 8, 8]);
      ctx.fill();

      // Key hint
      ctx.fillStyle = k.pressed ? "#161925" : "#6c7393";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(k.keyHint, k.x + k.w / 2, k.y + k.h - 14);
      ctx.restore();
    }

    for (const k of pianoKeys) {
      if (!k.isBlack) continue;
      ctx.save();
      const pressOffset = k.pressed ? 3 : 0;
      ctx.fillStyle = k.pressed || k.glow > 0.15 ? k.color : "#1e2235";
      ctx.beginPath();
      ctx.roundRect(k.x, k.y + pressOffset, k.w, k.h - pressOffset, [2, 2, 6, 6]);
      ctx.fill();
      ctx.strokeStyle = "#383e5c";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = k.pressed ? "#161925" : "#9aa2c4";
      ctx.font = "600 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(k.keyHint, k.x + k.w / 2, k.y + k.h - 10);
      ctx.restore();
    }
  }

  function renderHUD() {
    ctx.save();
    // Top bar pill
    ctx.fillStyle = "rgba(14, 16, 27, 0.72)";
    ctx.beginPath();
    ctx.roundRect(16, 12, LOGICAL_WIDTH - 32, 42, 10);
    ctx.fill();

    ctx.fillStyle = "#f0f3ff";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`Score: ${game.score}`, 32, 33);
    ctx.fillText(`Level: ${game.level}`, 145, 33);

    // Harmony meter
    ctx.fillText("Harmony", 250, 33);
    const barX = 325;
    const barY = 25;
    const barW = 160;
    const barH = 16;
    ctx.fillStyle = "#262b44";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 8);
    ctx.fill();

    const fillW = (game.harmony / game.maxHarmony) * barW;
    const barGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    barGrad.addColorStop(0, "#ff6b8b");
    barGrad.addColorStop(0.5, "#ffd43b");
    barGrad.addColorStop(1, "#69db7c");
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(8, fillW), barH, 8);
    ctx.fill();

    ctx.textAlign = "right";
    ctx.fillStyle = "#9aa2c4";
    ctx.font = "13px system-ui, sans-serif";
    ctx.fillText("Play: Keys A-; / W-P or Click  |  Esc: Pause", LOGICAL_WIDTH - 32, 33);
    ctx.restore();
  }

  function renderCursor() {
    ctx.save();
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, mouse.isDown ? 10 : 7, 0, Math.PI * 2);
    ctx.strokeStyle = mouse.isDown ? "#69db7c" : "#74c0fc";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function renderOverlay(title, subtitle) {
    ctx.fillStyle = "rgba(15, 17, 26, 0.72)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.textAlign = "center";
    ctx.fillStyle = "#f0f3ff";
    ctx.font = "700 44px system-ui, sans-serif";
    ctx.fillText(title, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 - 18);

    ctx.fillStyle = "#b8c0de";
    ctx.font = "18px system-ui, sans-serif";
    ctx.fillText(subtitle, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 + 24);
  }

  function render() {
    renderBackground();
    renderRhythmPatterns();
    renderInstruments();
    renderFloatingNotes();
    renderPiano();
    renderHUD();

    if (game.state === GameState.MENU) {
      renderOverlay("Harmony Builder", "Press Space, Enter, or Click to Start");
    } else if (game.state === GameState.PAUSED) {
      renderOverlay("Paused", "Press Esc to Resume");
    }

    renderCursor();
  }

  // =========================================================================
  // Game Loop
  // =========================================================================
  function gameLoop(timestamp) {
    if (!game.lastTimestamp) {
      game.lastTimestamp = timestamp;
    }

    const rawDt = (timestamp - game.lastTimestamp) / 1000;
    const dt = Math.min(rawDt, 0.1);
    game.lastTimestamp = timestamp;

    update(dt);
    render();
    clearFrameInputs();

    requestAnimationFrame(gameLoop);
  }

  requestAnimationFrame(gameLoop);
})();
