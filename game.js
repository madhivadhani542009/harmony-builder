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
    harmony: 100,
    maxHarmony: 100,
    elapsedTime: 0,
    lastTimestamp: 0,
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
  // Update
  // =========================================================================
  function update(dt) {
    if (game.state === GameState.MENU) {
      if (wasKeyPressed("Space") || wasKeyPressed("Enter") || mouse.justPressed) {
        game.state = GameState.PLAYING;
      }
      return;
    }

    if (wasKeyPressed("KeyP") || wasKeyPressed("Escape")) {
      game.state =
        game.state === GameState.PLAYING ? GameState.PAUSED : GameState.PLAYING;
      return;
    }

    if (game.state === GameState.PAUSED) {
      return;
    }

    // PLAYING state update
    game.elapsedTime += dt;
  }

  // =========================================================================
  // Render
  // =========================================================================
  function renderBackground() {
    ctx.fillStyle = "#161925";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle grid
    ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
    ctx.lineWidth = 1;
    const gridSize = 40;

    for (let x = 0; x <= LOGICAL_WIDTH; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT);
      ctx.stroke();
    }

    for (let y = 0; y <= LOGICAL_HEIGHT; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
      ctx.stroke();
    }
  }

  function renderHUD() {
    ctx.fillStyle = "#e6e8f0";
    ctx.font = "600 16px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`Score: ${game.score}`, 20, 32);
    ctx.fillText(`Level: ${game.level}`, 140, 32);
    ctx.fillText(`Harmony: ${Math.round(game.harmony)}%`, 250, 32);

    ctx.textAlign = "right";
    ctx.fillStyle = "#8b92b2";
    ctx.font = "14px system-ui, sans-serif";
    ctx.fillText(`State: ${game.state} | P/Esc to Pause`, LOGICAL_WIDTH - 20, 32);
  }

  function renderCursor() {
    ctx.save();
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, mouse.isDown ? 10 : 7, 0, Math.PI * 2);
    ctx.strokeStyle = mouse.isDown ? "#7ee787" : "#79c0ff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function renderOverlay(title, subtitle) {
    ctx.fillStyle = "rgba(15, 17, 26, 0.72)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.textAlign = "center";
    ctx.fillStyle = "#f0f3ff";
    ctx.font = "700 42px system-ui, sans-serif";
    ctx.fillText(title, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 - 16);

    ctx.fillStyle = "#a5adc9";
    ctx.font = "18px system-ui, sans-serif";
    ctx.fillText(subtitle, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2 + 24);
  }

  function render() {
    renderBackground();
    renderHUD();

    if (game.state === GameState.MENU) {
      renderOverlay("Harmony Builder", "Press Space, Enter, or Click to Start");
    } else if (game.state === GameState.PAUSED) {
      renderOverlay("Paused", "Press P or Esc to Resume");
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
