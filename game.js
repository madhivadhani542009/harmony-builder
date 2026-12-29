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
    VICTORY: "VICTORY",
    GAME_OVER: "GAME_OVER",
  });

  const game = {
    state: GameState.MENU,
    score: 0,
    level: 1,
    streak: 0,
    attempts: 5,
    maxAttempts: 5,
    harmony: 75,
    maxHarmony: 100,
    melodyTimeLimit: 45,
    timeRemaining: 45,
    elapsedTime: 0,
    lastTimestamp: 0,
    bpm: 110,
    beatPhase: 0,
    feedbackText: "Select note tiles (1-0 or Click) to fill the melody slots!",
    feedbackTimer: 0,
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
  const BASE_NOTES = [
    { label: "C", symbol: "♩", pitch: 261.63, color: "#ff6b8b" },  // C4 - Coral Pink
    { label: "D", symbol: "♪", pitch: 293.66, color: "#ffa94d" },  // D4 - Warm Orange
    { label: "E", symbol: "♫", pitch: 329.63, color: "#ffd43b" },  // E4 - Sunny Yellow
    { label: "F", symbol: "♬", pitch: 349.23, color: "#69db7c" },  // F4 - Mint Green
    { label: "G", symbol: "𝄞", pitch: 392.00, color: "#4dabf7" },  // G4 - Sky Blue
    { label: "A", symbol: "♮", pitch: 440.00, color: "#9775fa" },  // A4 - Lavender
    { label: "B", symbol: "♯", pitch: 493.88, color: "#f783ac" },  // B4 - Rose
    { label: "C5", symbol: "♭", pitch: 523.25, color: "#38d9a9" }, // C5 - Teal
    { label: "D5", symbol: "♪", pitch: 587.33, color: "#ff922b" }, // D5 - Tangerine
    { label: "E5", symbol: "♫", pitch: 659.25, color: "#fcc419" }, // E5 - Gold
  ];

  const NOTE_COLORS = BASE_NOTES.map((n) => n.color);

  // Lightweight Web Audio API tone player
  let audioCtx = null;
  function playTone(freq, duration = 0.28) {
    try {
      if (!audioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        audioCtx = new AudioContext();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.18, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch {
      // Ignore audio errors if blocked by browser policy
    }
  }

  const PIANO_Y = 408;
  const WHITE_KEY_W = 54;
  const WHITE_KEY_H = 112;
  const BLACK_KEY_W = 32;
  const BLACK_KEY_H = 68;
  const WHITE_KEY_COUNT = 10;
  const PIANO_START_X = (LOGICAL_WIDTH - WHITE_KEY_COUNT * WHITE_KEY_W) / 2;

  const WHITE_NOTES = [
    { ...BASE_NOTES[0], key: "KeyA", keyHint: "A" },
    { ...BASE_NOTES[1], key: "KeyS", keyHint: "S" },
    { ...BASE_NOTES[2], key: "KeyD", keyHint: "D" },
    { ...BASE_NOTES[3], key: "KeyF", keyHint: "F" },
    { ...BASE_NOTES[4], key: "KeyG", keyHint: "G" },
    { ...BASE_NOTES[5], key: "KeyH", keyHint: "H" },
    { ...BASE_NOTES[6], key: "KeyJ", keyHint: "J" },
    { ...BASE_NOTES[7], key: "KeyK", keyHint: "K" },
    { label: "D5", symbol: "♪", pitch: 587.33, key: "KeyL", keyHint: "L", color: BASE_NOTES[1].color },
    { label: "E5", symbol: "♫", pitch: 659.25, key: "Semicolon", keyHint: ";", color: BASE_NOTES[2].color },
  ];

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

  // Musical Instruments on stage (left & right flanks)
  const instruments = [
    {
      id: "guitar",
      name: "Acoustic Lyre",
      x: 115,
      y: 230,
      color: "#ffa94d",
      accent: "#ffd43b",
      pulse: 0,
    },
    {
      id: "drums",
      name: "Rhythm Drums",
      x: 845,
      y: 230,
      color: "#ff6b8b",
      accent: "#69db7c",
      pulse: 0,
    },
  ];

  // =========================================================================
  // Main Game Interface: Note Tile Selection, Melody Slots, Action Buttons
  // =========================================================================
  const SLOT_COUNT = 6;
  const SLOT_W = 68;
  const SLOT_H = 68;
  const SLOT_GAP = 14;
  const SLOTS_START_X =
    (LOGICAL_WIDTH - (SLOT_COUNT * SLOT_W + (SLOT_COUNT - 1) * SLOT_GAP)) / 2;
  const SLOTS_Y = 128;

  const melodySlots = Array.from({ length: SLOT_COUNT }, (_, i) => ({
    index: i,
    x: SLOTS_START_X + i * (SLOT_W + SLOT_GAP),
    y: SLOTS_Y,
    w: SLOT_W,
    h: SLOT_H,
    note: null, // { label, symbol, pitch, color }
    pulse: 0,
    dropTarget: false,
  }));

  let activeSlotIndex = 0;
  let selectedTileIndex = -1;

  const dragState = {
    active: false,
    note: null,
    startX: 0,
    startY: 0,
    x: 0,
    y: 0,
    hasMoved: false,
  };

  // Note Tile Selection Area (C..E5 — keys 1..9, 0)
  const TILE_COUNT = BASE_NOTES.length;
  const TILE_W = 54;
  const TILE_H = 58;
  const TILE_GAP = 8;
  const TILES_START_X =
    (LOGICAL_WIDTH - (TILE_COUNT * TILE_W + (TILE_COUNT - 1) * TILE_GAP)) / 2;
  const TILES_Y = 230;

  const noteTiles = BASE_NOTES.map((n, i) => {
    const digitNum = (i + 1) % 10;
    return {
      index: i,
      label: n.label,
      symbol: n.symbol,
      pitch: n.pitch,
      color: n.color,
      keyCode: `Digit${digitNum}`,
      keyHint: `${digitNum}`,
      x: TILES_START_X + i * (TILE_W + TILE_GAP),
      y: TILES_Y,
      w: TILE_W,
      h: TILE_H,
      hovered: false,
      pulse: 0,
    };
  });

  // Interactive Action Buttons
  const BTN_W = 136;
  const BTN_H = 40;
  const BTN_GAP = 18;
  const BTNS_START_X = (LOGICAL_WIDTH - (3 * BTN_W + 2 * BTN_GAP)) / 2;
  const BTNS_Y = 314;

  const actionButtons = [
    {
      id: "play",
      label: "Play Melody",
      hint: "Space",
      x: BTNS_START_X,
      y: BTNS_Y,
      w: BTN_W,
      h: BTN_H,
      color: "#69db7c",
      hovered: false,
    },
    {
      id: "clear",
      label: "Clear Slots",
      hint: "C",
      x: BTNS_START_X + BTN_W + BTN_GAP,
      y: BTNS_Y,
      w: BTN_W,
      h: BTN_H,
      color: "#ff6b8b",
      hovered: false,
    },
    {
      id: "random",
      label: "Randomize",
      hint: "R",
      x: BTNS_START_X + 2 * (BTN_W + BTN_GAP),
      y: BTNS_Y,
      w: BTN_W,
      h: BTN_H,
      color: "#4dabf7",
      hovered: false,
    },
  ];

  // Target Melody Sequences with specific note orders & required combinations
  const TARGET_MELODIES = [
    { name: "Sunny Harmony", notes: ["C", "D", "C+E", "F", "G", "A"] },
    { name: "Major Triad", notes: ["C", "E", "C+E+G", "C5", "G", "E"] },
    { name: "Minor Echo", notes: ["D", "D+F", "A", "G", "E+G", "C"] },
    { name: "Fifths & Octaves", notes: ["C+G", "E", "C+C5", "D5", "B", "C5"] },
    { name: "Grand Finale", notes: ["C+E+G", "F+A", "G+B", "C5", "D5", "C+E+G+C5"] },
  ];

  let currentTargetIndex = 0;
  let finalObjectiveIndex = 0;
  const FINAL_OBJECTIVES_COUNT = 3;

  function getCurrentTarget() {
    return TARGET_MELODIES[currentTargetIndex % TARGET_MELODIES.length];
  }

  function slotMatchesTarget(slot, targetSpec) {
    if (!slot.note) return false;
    const slotNotes = slot.note.notes || [slot.note.label];

    if (targetSpec.includes("+")) {
      const requiredNotes = targetSpec.split("+");
      return (
        slotNotes.length === requiredNotes.length &&
        requiredNotes.every((req) => slotNotes.includes(req))
      );
    }

    return slot.note.label === targetSpec || slotNotes.includes(targetSpec);
  }

  // Ordered Advanced Note Combinations (exact sequence required)
  const ORDERED_HARMONY_COMBOS = [
    { notes: ["C", "E", "G", "C5"], name: "Grand C Arpeggio", points: 220, color: "#38d9a9" },
    { notes: ["C", "E", "G"], name: "Ascending C Major", points: 150, color: "#ffd43b" },
    { notes: ["D", "F", "A"], name: "Ascending D Minor", points: 150, color: "#69db7c" },
    { notes: ["F", "A", "C5"], name: "Ascending F Major", points: 150, color: "#9775fa" },
    { notes: ["G", "B", "D5"], name: "Ascending G Major", points: 150, color: "#f783ac" },
  ];

  // Compatible Note Combinations (2-note intervals & 3-4 note triads/chords)
  const MULTI_HARMONY_COMBOS = [
    { notes: ["C", "E", "G", "C5"], name: "C Full Chord", points: 180, color: "#38d9a9" },
    { notes: ["C", "E", "G"], name: "C Major Triad", points: 120, color: "#ffd43b" },
    { notes: ["D", "F", "A"], name: "D Minor Triad", points: 120, color: "#69db7c" },
    { notes: ["E", "G", "B"], name: "E Minor Triad", points: 120, color: "#4dabf7" },
    { notes: ["F", "A", "C5"], name: "F Major Triad", points: 120, color: "#9775fa" },
    { notes: ["G", "B", "D5"], name: "G Major Triad", points: 120, color: "#f783ac" },
    { notes: ["A", "C5", "E5"], name: "A Minor Triad", points: 120, color: "#ffa94d" },
    { notes: ["C", "G", "D5"], name: "Sus2 Harmony", points: 110, color: "#74c0fc" },
  ];
  const HARMONY_COMBOS = [
    { notes: ["C", "E"], name: "C Major", points: 60, color: "#ffd43b" },
    { notes: ["C", "G"], name: "C Fifth", points: 75, color: "#4dabf7" },
    { notes: ["C", "C5"], name: "Octave!", points: 90, color: "#38d9a9" },
    { notes: ["D", "F"], name: "D Minor", points: 60, color: "#69db7c" },
    { notes: ["D", "A"], name: "D Fifth", points: 75, color: "#9775fa" },
    { notes: ["E", "G"], name: "E Minor", points: 60, color: "#4dabf7" },
    { notes: ["E", "B"], name: "E Fifth", points: 75, color: "#f783ac" },
    { notes: ["F", "A"], name: "F Major", points: 60, color: "#9775fa" },
    { notes: ["F", "C5"], name: "F Fifth", points: 75, color: "#38d9a9" },
    { notes: ["G", "B"], name: "G Major", points: 60, color: "#f783ac" },
  ];

  function findMultiHarmonyCombo(noteList) {
    // 1. Check exact-order advanced combinations first
    const orderedExact = ORDERED_HARMONY_COMBOS.find(
      (c) =>
        c.notes.length === noteList.length &&
        c.notes.every((n, idx) => n === noteList[idx])
    );
    if (orderedExact) return { ...orderedExact, isOrdered: true };

    const unique = Array.from(new Set(noteList));
    if (unique.length < 3) return null;

    // 2. Exact match for 3-note or 4-note chord (any order)
    const exact = MULTI_HARMONY_COMBOS.find(
      (c) =>
        c.notes.length === unique.length &&
        c.notes.every((n) => unique.includes(n))
    );
    if (exact) return exact;

    // 3. Partial/extended match if all notes belong to a 4-note chord
    return (
      MULTI_HARMONY_COMBOS.find(
        (c) =>
          unique.length <= c.notes.length &&
          unique.every((n) => c.notes.includes(n))
      ) || null
    );
  }

  function findHarmonyCombo(labelA, labelB) {
    if (labelA === labelB) {
      return { name: `${labelA} Unison`, points: 30, color: "#ffd43b" };
    }
    return (
      HARMONY_COMBOS.find(
        (c) =>
          (c.notes[0] === labelA && c.notes[1] === labelB) ||
          (c.notes[0] === labelB && c.notes[1] === labelA)
      ) || null
    );
  }

  // Visual Combination Animations
  const combineAnimations = [];

  function spawnCombineAnimation(x, y, comboName, points, color) {
    const particles = Array.from({ length: 14 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.25;
      const speed = 70 + Math.random() * 90;
      return {
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3 + Math.random() * 4,
        color: i % 2 === 0 ? color : "#ffffff",
      };
    });

    combineAnimations.push({
      x,
      y,
      label: `✨ ${comboName} +${points}`,
      color,
      life: 0,
      maxLife: 1.15,
      particles,
    });
  }

  // Moving Platforms on stage
  const platforms = [
    { baseX: 55, baseY: 292, x: 55, y: 292, w: 120, h: 16, moveX: 36, moveY: 8, speed: 1.4, color: "#ffa94d", phase: 0 },
    { baseX: 785, baseY: 292, x: 785, y: 292, w: 120, h: 16, moveX: -36, moveY: 8, speed: 1.4, color: "#ff6b8b", phase: 1.5 },
    { baseX: 410, baseY: 368, x: 410, y: 368, w: 140, h: 12, moveX: 55, moveY: 0, speed: 1.1, color: "#9775fa", phase: 0.8 },
  ];

  let tileShuffleTimer = 0;
  const TILE_SHUFFLE_INTERVAL = 12; // seconds

  function shuffleNoteTilePositions() {
    // Fisher-Yates shuffle of tile x positions
    const xs = noteTiles.map((t) => t.x);
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [xs[i], xs[j]] = [xs[j], xs[i]];
    }
    noteTiles.forEach((t, idx) => {
      t.x = xs[idx];
      t.pulse = 0.8;
    });
    setFeedback("Stage shifted! Note tile positions rearranged!");
  }

  // Floating musical notes
  const NOTE_SYMBOLS = ["♪", "♫", "♩", "♬", "𝄞", "♯"];
  const floatingNotes = [];

  function spawnNote(x, y, color, isBig = false) {
    floatingNotes.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 28,
      vy: -(45 + Math.random() * 45),
      symbol: NOTE_SYMBOLS[Math.floor(Math.random() * NOTE_SYMBOLS.length)],
      color,
      size: isBig ? 26 : 18 + Math.random() * 8,
      alpha: 1,
      swayPhase: Math.random() * Math.PI * 2,
      life: 0,
      maxLife: 2.0 + Math.random() * 0.9,
    });
  }

  for (let i = 0; i < 6; i++) {
    spawnNote(
      120 + Math.random() * (LOGICAL_WIDTH - 240),
      100 + Math.random() * 200,
      NOTE_COLORS[i % NOTE_COLORS.length]
    );
  }

  let ambientSpawnTimer = 0;

  // =========================================================================
  // Interface Actions
  // =========================================================================
  function setFeedback(text) {
    game.feedbackText = text;
    game.feedbackTimer = 2.6;
  }

  function getEffectiveBpm() {
    return game.bpm + (game.level - 1) * 12 + finalObjectiveIndex * 10;
  }

  function getMelodyTimeLimit() {
    return Math.max(26, game.melodyTimeLimit - (game.level - 1) * 4 - finalObjectiveIndex * 4);
  }

  function isInRhythmWindow() {
    const windowHalf = Math.max(
      0.14,
      0.22 - (game.level - 1) * 0.02 - finalObjectiveIndex * 0.015
    );
    return game.beatPhase <= windowHalf || game.beatPhase >= 1 - windowHalf;
  }

  function applyMismatchPenalty(cx, cy, reason) {
    game.score = Math.max(0, game.score - 20);
    game.streak = 0;
    game.harmony = Math.max(0, game.harmony - 8);
    game.attempts = Math.max(0, game.attempts - 1);
    playTone(130, 0.22); // Low dissonance tone
    spawnCombineAnimation(cx, cy, reason, -20, "#ff6b8b");
    setFeedback(`✗ ${reason} -20 pts (${game.attempts} attempts left)`);
    if (game.attempts <= 0) {
      game.state = GameState.GAME_OVER;
    }
  }

  function placeNoteInSlot(noteObj, slotIndex) {
    const slot = melodySlots[slotIndex];

    // Check if slot already has 1 or more notes to combine with
    if (slot.note) {
      const existingNotes = slot.note.notes || [slot.note.label];
      const existingPitches = slot.note.pitches || [slot.note.pitch];

      if (existingNotes.length >= 2) {
        // Attempt 3+ note triad/chord combination
        const candidateNotes = [...existingNotes, noteObj.label];
        const multiCombo = findMultiHarmonyCombo(candidateNotes);
        if (multiCombo) {
          const cx = slot.x + slot.w / 2;
          const cy = slot.y + slot.h / 2;
          const allPitches = [...existingPitches, noteObj.pitch];
          for (const p of allPitches) {
            playTone(p, 0.4);
          }

          slot.note = {
            label: candidateNotes.join("+"),
            symbol: "♬",
            pitch: allPitches.reduce((a, b) => a + b, 0) / allPitches.length,
            pitches: allPitches,
            notes: candidateNotes,
            color: multiCombo.color,
            comboName: multiCombo.name,
          };
          slot.pulse = 1.6;

          const rhythmHit = isInRhythmWindow();
          const rhythmBonus = rhythmHit ? 50 : 0;
          const totalPts = multiCombo.points + rhythmBonus;

          game.score += totalPts;
          game.streak += 1;
          game.harmony = Math.min(game.maxHarmony, game.harmony + 10);
          if (game.score >= game.level * 300) {
            game.level += 1;
          }

          spawnCombineAnimation(
            cx,
            cy,
            rhythmHit ? `⚡ ${multiCombo.name}` : multiCombo.name,
            totalPts,
            multiCombo.color
          );
          spawnNote(cx - 14, slot.y, multiCombo.color, true);
          spawnNote(cx + 14, slot.y, "#ffffff", true);
          for (const inst of instruments) {
            inst.pulse = 1;
          }
          setFeedback(
            rhythmHit
              ? `⚡ RHYTHM HIT! ${multiCombo.name} +${totalPts} pts (+${rhythmBonus} bonus)`
              : `⏱ Off-beat! ${multiCombo.name} +${totalPts - 10} pts (-10 timing penalty)`
          );
          if (!rhythmHit) {
            game.score = Math.max(0, game.score - 10);
            game.streak = 0;
          }
          return;
        } else {
          applyMismatchPenalty(
            slot.x + slot.w / 2,
            slot.y + slot.h / 2,
            "Incompatible 3rd Note!"
          );
          return;
        }
      } else {
        // Attempt 2-note combination
        const combo = findHarmonyCombo(slot.note.label, noteObj.label);
        if (combo) {
          const cx = slot.x + slot.w / 2;
          const cy = slot.y + slot.h / 2;

          playTone(slot.note.pitch, 0.35);
          playTone(noteObj.pitch, 0.35);

          slot.note = {
            label: `${slot.note.label}+${noteObj.label}`,
            symbol: "♫",
            pitch: (slot.note.pitch + noteObj.pitch) / 2,
            pitches: [slot.note.pitch, noteObj.pitch],
            notes: [slot.note.label, noteObj.label],
            color: combo.color,
            comboName: combo.name,
          };
          slot.pulse = 1.4;

          const rhythmHit = isInRhythmWindow();
          const rhythmBonus = rhythmHit ? 50 : 0;
          const totalPts = combo.points + rhythmBonus;

          game.score += totalPts;
          game.streak += 1;
          game.harmony = Math.min(game.maxHarmony, game.harmony + 6);
          if (game.score >= game.level * 300) {
            game.level += 1;
          }

          spawnCombineAnimation(
            cx,
            cy,
            rhythmHit ? `⚡ ${combo.name}` : combo.name,
            totalPts,
            combo.color
          );
          spawnNote(cx - 12, slot.y, combo.color, true);
          spawnNote(cx + 12, slot.y, "#ffffff", true);
          for (const inst of instruments) {
            inst.pulse = 1;
          }
          setFeedback(
            rhythmHit
              ? `⚡ RHYTHM HIT! ${combo.name} +${totalPts} pts (+${rhythmBonus} bonus)`
              : `⏱ Off-beat! ${combo.name} +${totalPts - 10} pts (-10 timing penalty)`
          );
          if (!rhythmHit) {
            game.score = Math.max(0, game.score - 10);
            game.streak = 0;
          }
          return;
        } else {
          applyMismatchPenalty(
            slot.x + slot.w / 2,
            slot.y + slot.h / 2,
            `${slot.note.label} + ${noteObj.label} Mismatch!`
          );
        }
      }
    }

    slot.note = {
      label: noteObj.label,
      symbol: noteObj.symbol,
      pitch: noteObj.pitch,
      pitches: [noteObj.pitch],
      notes: [noteObj.label],
      color: noteObj.color,
    };
    slot.pulse = 1;
    playTone(noteObj.pitch, 0.25);
    spawnNote(slot.x + slot.w / 2, slot.y, noteObj.color, true);

    // Advance to next empty slot, or next slot
    const nextEmpty = melodySlots.findIndex(
      (s, idx) => idx > slotIndex && !s.note
    );
    if (nextEmpty !== -1) {
      activeSlotIndex = nextEmpty;
    } else {
      activeSlotIndex = (slotIndex + 1) % SLOT_COUNT;
    }
  }

  function placeNoteInActiveSlot(noteObj) {
    placeNoteInSlot(noteObj, activeSlotIndex);
  }

  function handlePlayMelody() {
    const filled = melodySlots.filter((s) => s.note !== null);
    if (filled.length === 0) {
      setFeedback("Add at least one note tile before playing!");
      return;
    }

    const target = getCurrentTarget();
    let matches = 0;
    for (let i = 0; i < SLOT_COUNT; i++) {
      if (slotMatchesTarget(melodySlots[i], target.notes[i])) {
        matches += 1;
      }
    }

    for (const s of filled) {
      s.pulse = 1;
      spawnNote(s.x + s.w / 2, s.y - 6, s.note.color, true);
    }
    for (const inst of instruments) {
      inst.pulse = 1;
    }

    if (matches === SLOT_COUNT) {
      const completedLevel = game.level;
      const bonus = 150 + game.level * 50;
      game.score += bonus;
      game.streak += 1;
      game.level += 1;
      game.attempts = Math.min(game.maxAttempts, game.attempts + 1);
      game.harmony = Math.min(game.maxHarmony, game.harmony + 15);
      spawnCombineAnimation(
        LOGICAL_WIDTH / 2,
        SLOTS_Y + SLOT_H / 2,
        `Level ${completedLevel} Complete!`,
        bonus,
        "#69db7c"
      );

      if (completedLevel >= 3) {
        finalObjectiveIndex += 1;
        if (finalObjectiveIndex >= FINAL_OBJECTIVES_COUNT) {
          game.state = GameState.VICTORY;
          setFeedback(
            `Victory! All ${FINAL_OBJECTIVES_COUNT} Final Level melodies completed!`
          );
          // Celebratory arpeggio fanfare
          [261.63, 329.63, 392.0, 523.25, 659.25].forEach((freq, idx) => {
            setTimeout(() => playTone(freq, 0.45), idx * 110);
          });
          return;
        }
        currentTargetIndex = (currentTargetIndex + 1) % TARGET_MELODIES.length;
        game.timeRemaining = getMelodyTimeLimit();
        for (const s of melodySlots) {
          s.note = null;
        }
        activeSlotIndex = 0;
        setFeedback(
          `Objective ${finalObjectiveIndex}/${FINAL_OBJECTIVES_COUNT} Complete! Unlocked: ${getCurrentTarget().name}`
        );
        return;
      }

      game.level += 1;
      currentTargetIndex = (currentTargetIndex + 1) % TARGET_MELODIES.length;
      game.timeRemaining = getMelodyTimeLimit();
      for (const s of melodySlots) {
        s.note = null;
      }
      activeSlotIndex = 0;
      setFeedback(
        `Level ${completedLevel} Complete! "${target.name}" finished (+${bonus} pts) — Next: ${getCurrentTarget().name}`
      );
    } else {
      const partialPts = matches * 15;
      game.score += partialPts;
      game.streak = 0;
      setFeedback(`${matches}/${SLOT_COUNT} notes match "${target.name}" (+${partialPts} pts). Keep going!`);
    }
  }

  function handleClearSlots() {
    for (const s of melodySlots) {
      s.note = null;
      s.pulse = 0;
    }
    activeSlotIndex = 0;
    setFeedback("Melody slots cleared.");
  }

  function handleRandomizeSlots() {
    for (const s of melodySlots) {
      const tile = noteTiles[Math.floor(Math.random() * noteTiles.length)];
      s.note = {
        label: tile.label,
        symbol: tile.symbol,
        pitch: tile.pitch,
        color: tile.color,
      };
      s.pulse = 1;
    }
    activeSlotIndex = 0;
    setFeedback("Generated a random melody!");
  }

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
    if (keyObj.pitch) {
      playTone(keyObj.pitch, 0.25);
    }
    spawnNote(keyObj.x + keyObj.w / 2, keyObj.y - 8, keyObj.color, true);

    const inst = instruments[Math.floor(Math.random() * instruments.length)];
    inst.pulse = 1;
  }

  function update(dt) {
    game.beatPhase = (game.beatPhase + (dt * getEffectiveBpm()) / 60) % 1;

    if (
      game.state === GameState.MENU ||
      game.state === GameState.VICTORY ||
      game.state === GameState.GAME_OVER
    ) {
      if (game.state === GameState.VICTORY) {
        game.elapsedTime += dt;
        // Grand finale note shower & instrument celebration
        if (Math.random() < dt * 10) {
          const color = NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)];
          spawnNote(80 + Math.random() * (LOGICAL_WIDTH - 160), 400, color, true);
        }
        for (const inst of instruments) {
          inst.pulse = 0.5 + Math.sin(game.elapsedTime * 6) * 0.5;
        }
      }

      if (wasKeyPressed("Space") || wasKeyPressed("Enter") || mouse.justPressed) {
        if (
          game.state === GameState.VICTORY ||
          game.state === GameState.GAME_OVER
        ) {
          game.score = 0;
          game.level = 1;
          game.streak = 0;
          game.attempts = game.maxAttempts;
          game.harmony = 75;
          currentTargetIndex = 0;
          finalObjectiveIndex = 0;
          handleClearSlots();
        }
        game.timeRemaining = game.melodyTimeLimit;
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

    game.elapsedTime += dt;
    if (game.feedbackTimer > 0) {
      game.feedbackTimer = Math.max(0, game.feedbackTimer - dt);
    }

    // Countdown timer for current melody
    game.timeRemaining = Math.max(0, game.timeRemaining - dt);
    if (game.timeRemaining <= 0) {
      game.state = GameState.GAME_OVER;
      return;
    }

    const levelSpeed = 1 + (game.level - 1) * 0.45 + finalObjectiveIndex * 0.35;

    // Update moving platforms (faster in higher levels & final objectives)
    for (const p of platforms) {
      p.x = p.baseX + Math.sin(game.elapsedTime * p.speed * levelSpeed + p.phase) * p.moveX;
      p.y = p.baseY + Math.cos(game.elapsedTime * p.speed * levelSpeed * 1.3 + p.phase) * p.moveY;
    }

    // Shifting stage section (paused while dragging so players can drop accurately)
    if (!dragState.active) {
      const shiftAmp = 26 + (game.level - 1) * 10 + finalObjectiveIndex * 6;
      const shiftSpeed = 0.65 + (game.level - 1) * 0.35 + finalObjectiveIndex * 0.2;
      const stageShiftX = Math.sin(game.elapsedTime * shiftSpeed) * shiftAmp;
      for (let i = 0; i < SLOT_COUNT; i++) {
        melodySlots[i].x = SLOTS_START_X + i * (SLOT_W + SLOT_GAP) + stageShiftX;
      }

      // Periodically change note tile positions (faster in higher levels & final objectives)
      const shuffleInterval = Math.max(
        5,
        TILE_SHUFFLE_INTERVAL - (game.level - 1) * 2.5 - finalObjectiveIndex * 1.5
      );
      tileShuffleTimer += dt;
      if (tileShuffleTimer >= shuffleInterval) {
        tileShuffleTimer = 0;
        shuffleNoteTilePositions();
      }
    }

    // Ambient floating notes
    ambientSpawnTimer += dt;
    if (ambientSpawnTimer >= 1.0) {
      ambientSpawnTimer = 0;
      const color = NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)];
      spawnNote(140 + Math.random() * (LOGICAL_WIDTH - 280), 380, color, false);
    }

    // Keyboard navigation for Melody Slots
    if (wasKeyPressed("ArrowLeft")) {
      activeSlotIndex = (activeSlotIndex - 1 + SLOT_COUNT) % SLOT_COUNT;
    }
    if (wasKeyPressed("ArrowRight")) {
      activeSlotIndex = (activeSlotIndex + 1) % SLOT_COUNT;
    }
    if (wasKeyPressed("Backspace")) {
      melodySlots[activeSlotIndex].note = null;
      activeSlotIndex = Math.max(0, activeSlotIndex - 1);
    }

    // Keyboard shortcuts for Action Buttons
    if (wasKeyPressed("Space") || wasKeyPressed("Enter")) {
      handlePlayMelody();
    } else if (wasKeyPressed("KeyC")) {
      handleClearSlots();
    } else if (wasKeyPressed("KeyR")) {
      handleRandomizeSlots();
    }

    // Note Tile hover, selection, keyboard (1-8), and drag start
    for (const tile of noteTiles) {
      tile.hovered = isPointInRect(mouse.x, mouse.y, tile.x, tile.y, tile.w, tile.h);
      tile.pulse = Math.max(0, tile.pulse - dt * 3);

      if (wasKeyPressed(tile.keyCode)) {
        selectedTileIndex = tile.index;
        tile.pulse = 1;
        placeNoteInActiveSlot(tile);
      } else if (mouse.justPressed && tile.hovered) {
        selectedTileIndex = tile.index;
        tile.pulse = 1;
        dragState.active = true;
        dragState.note = tile;
        dragState.startX = mouse.x;
        dragState.startY = mouse.y;
        dragState.x = mouse.x;
        dragState.y = mouse.y;
        dragState.hasMoved = false;
      }
    }

    // Handle active drag & drop
    for (const slot of melodySlots) {
      slot.dropTarget = false;
    }

    if (dragState.active) {
      dragState.x = mouse.x;
      dragState.y = mouse.y;
      if (Math.hypot(mouse.x - dragState.startX, mouse.y - dragState.startY) > 6) {
        dragState.hasMoved = true;
      }

      if (dragState.hasMoved) {
        for (const slot of melodySlots) {
          if (isPointInRect(mouse.x, mouse.y, slot.x, slot.y, slot.w, slot.h)) {
            slot.dropTarget = true;
            break;
          }
        }
      }

      if (mouse.justReleased) {
        if (dragState.hasMoved) {
          const targetSlot = melodySlots.find((s) => s.dropTarget);
          if (targetSlot) {
            placeNoteInSlot(dragState.note, targetSlot.index);
            setFeedback(`Placed ${dragState.note.label} into Slot ${targetSlot.index + 1}`);
          }
        } else {
          placeNoteInActiveSlot(dragState.note);
        }
        dragState.active = false;
        dragState.note = null;
        dragState.hasMoved = false;
      }
    }

    // Melody Slot click & pulse decay
    for (const slot of melodySlots) {
      slot.pulse = Math.max(0, slot.pulse - dt * 2.5);
      if (
        mouse.justPressed &&
        isPointInRect(mouse.x, mouse.y, slot.x, slot.y, slot.w, slot.h)
      ) {
        if (activeSlotIndex === slot.index && slot.note) {
          slot.note = null;
        } else {
          activeSlotIndex = slot.index;
        }
      }
    }

    // Action Button hover & click
    for (const btn of actionButtons) {
      btn.hovered = isPointInRect(mouse.x, mouse.y, btn.x, btn.y, btn.w, btn.h);
      if (mouse.justPressed && btn.hovered) {
        if (btn.id === "play") handlePlayMelody();
        else if (btn.id === "clear") handleClearSlots();
        else if (btn.id === "random") handleRandomizeSlots();
      }
    }

    // Piano key input (black keys first)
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
        if (dist <= 50) {
          inst.pulse = 1;
          game.score += 15;
          spawnNote(inst.x, inst.y - 30, inst.color, true);
        }
      }
    }

    for (const inst of instruments) {
      inst.pulse = Math.max(0, inst.pulse - dt * 2.2);
    }

    updateFloatingNotes(dt);

    // Update combination animations
    for (let i = combineAnimations.length - 1; i >= 0; i--) {
      const anim = combineAnimations[i];
      anim.life += dt;
      for (const p of anim.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
      }
      if (anim.life >= anim.maxLife) {
        combineAnimations.splice(i, 1);
      }
    }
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
    const bgGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    bgGrad.addColorStop(0, "#17142b");
    bgGrad.addColorStop(0.55, "#231d42");
    bgGrad.addColorStop(1, "#141829");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    const spots = [
      { x: 140, y: 200, r: 210, color: "rgba(255, 107, 139, 0.10)" },
      { x: 480, y: 180, r: 260, color: "rgba(77, 171, 247, 0.12)" },
      { x: 820, y: 200, r: 210, color: "rgba(105, 219, 124, 0.10)" },
    ];
    // Concert stage spotlight cones
    const cones = [
      { x: 180, color: "rgba(255, 107, 139, 0.07)" },
      { x: 480, color: "rgba(77, 171, 247, 0.09)" },
      { x: 780, color: "rgba(105, 219, 124, 0.07)" },
    ];
    for (const c of cones) {
      ctx.save();
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.moveTo(c.x - 24, 0);
      ctx.lineTo(c.x + 24, 0);
      ctx.lineTo(c.x + 150, LOGICAL_HEIGHT);
      ctx.lineTo(c.x - 150, LOGICAL_HEIGHT);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Velvet concert stage curtains framing left & right edges
    ctx.save();
    const curtainGradL = ctx.createLinearGradient(0, 0, 54, 0);
    curtainGradL.addColorStop(0, "rgba(110, 24, 58, 0.72)");
    curtainGradL.addColorStop(1, "rgba(110, 24, 58, 0)");
    ctx.fillStyle = curtainGradL;
    ctx.fillRect(0, 0, 54, LOGICAL_HEIGHT);

    const curtainGradR = ctx.createLinearGradient(LOGICAL_WIDTH, 0, LOGICAL_WIDTH - 54, 0);
    curtainGradR.addColorStop(0, "rgba(110, 24, 58, 0.72)");
    curtainGradR.addColorStop(1, "rgba(110, 24, 58, 0)");
    ctx.fillStyle = curtainGradR;
    ctx.fillRect(LOGICAL_WIDTH - 54, 0, 54, LOGICAL_HEIGHT);
    ctx.restore();
  }

  function renderSoundWaves() {
    const waveConfigs = [
      { y: 195, amp: 16, freq: 0.014, speed: 2.2, color: "rgba(77, 171, 247, 0.22)" },
      { y: 215, amp: 12, freq: 0.020, speed: -1.7, color: "rgba(255, 107, 139, 0.18)" },
      { y: 235, amp: 10, freq: 0.026, speed: 2.8, color: "rgba(105, 219, 124, 0.16)" },
    ];

    for (const w of waveConfigs) {
      ctx.save();
      ctx.beginPath();
      for (let x = 0; x <= LOGICAL_WIDTH; x += 12) {
        const y =
          w.y +
          Math.sin(x * w.freq + game.elapsedTime * w.speed) * w.amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  function renderFloatingPlatforms() {
    for (const p of platforms) {
      ctx.save();
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#1e2238";
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 8);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function renderRhythmPatterns() {
    const pulse = Math.sin(game.beatPhase * Math.PI * 2) * 0.5 + 0.5;

    ctx.save();
    const cx = LOGICAL_WIDTH / 2;
    const cy = 220;
    for (let i = 0; i < 3; i++) {
      const radius = 85 + i * 52 + pulse * 12;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(151, 117, 250, ${0.12 - i * 0.03})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();

    // Equalizer bars behind the piano
    ctx.save();
    const barCount = 32;
    const barWidth = 18;
    const gap = 10;
    const startX = (LOGICAL_WIDTH - barCount * (barWidth + gap)) / 2;
    for (let i = 0; i < barCount; i++) {
      const wave =
        Math.sin(game.elapsedTime * 4 + i * 0.45) * 0.5 +
        Math.cos(game.elapsedTime * 2.5 - i * 0.3) * 0.5;
      const barH = 10 + Math.abs(wave) * 26 + pulse * 8;
      const x = startX + i * (barWidth + gap);
      const y = PIANO_Y - barH - 8;
      ctx.fillStyle = NOTE_COLORS[i % NOTE_COLORS.length];
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, 4);
      ctx.fill();
    }
    ctx.restore();
  }

  function renderCombinationStations() {
    const stations = [
      { name: "Station 1: Lead", x: 115, y: 120, color: "#ffa94d", active: game.level === 1 },
      { name: "Station 2: Harmony", x: 480, y: 74, color: "#4dabf7", active: game.level === 2 },
      { name: "Station 3: Finale", x: 845, y: 120, color: "#69db7c", active: game.level >= 3 },
    ];

    for (const st of stations) {
      ctx.save();
      ctx.fillStyle = st.active ? "rgba(26, 31, 52, 0.92)" : "rgba(20, 24, 41, 0.65)";
      ctx.shadowColor = st.active ? st.color : "transparent";
      ctx.shadowBlur = st.active ? 14 : 0;
      ctx.beginPath();
      ctx.roundRect(st.x - 68, st.y - 14, 136, 28, 14);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = st.active ? st.color : "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = st.active ? 2 : 1;
      ctx.stroke();

      ctx.fillStyle = st.active ? "#ffffff" : "#8b92b2";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(st.name, st.x, st.y);
      ctx.restore();
    }
  }

  function renderInstruments() {
    const bob = Math.sin(game.elapsedTime * 2.4) * 4;

    for (const inst of instruments) {
      ctx.save();
      const scale = 1 + inst.pulse * 0.12;
      ctx.translate(inst.x, inst.y + bob);
      ctx.scale(scale, scale);

      if (inst.pulse > 0.05) {
        ctx.beginPath();
        ctx.arc(0, 0, 50, 0, Math.PI * 2);
        ctx.fillStyle = `${inst.color}33`;
        ctx.fill();
      }

      if (inst.id === "guitar") {
        ctx.fillStyle = inst.color;
        ctx.beginPath();
        ctx.ellipse(0, 14, 26, 30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, -12, 18, 20, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#231d42";
        ctx.beginPath();
        ctx.arc(0, 10, 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = inst.accent;
        ctx.fillRect(-4, -52, 8, 38);
      } else if (inst.id === "drums") {
        ctx.fillStyle = inst.color;
        ctx.beginPath();
        ctx.ellipse(-16, 6, 20, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff5f7";
        ctx.beginPath();
        ctx.ellipse(-16, 2, 16, 9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = inst.accent;
        ctx.beginPath();
        ctx.ellipse(18, -6, 18, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f3fff6";
        ctx.beginPath();
        ctx.ellipse(18, -9, 14, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = "rgba(230, 232, 240, 0.72)";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(inst.name, 0, 56);
      ctx.restore();
    }
  }

  function renderMelodySlots() {
    const target = getCurrentTarget();
    let matchedCount = 0;
    for (let i = 0; i < SLOT_COUNT; i++) {
      if (slotMatchesTarget(melodySlots[i], target.notes[i])) {
        matchedCount += 1;
      }
    }

    ctx.save();
    // Target Melody strip & simple progress indicator above the slots
    const stagePrefix =
      game.level >= 3
        ? `FINAL OBJECTIVE ${finalObjectiveIndex + 1}/${FINAL_OBJECTIVES_COUNT}  •  `
        : "";
    ctx.fillStyle = "#ffd43b";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      `${stagePrefix}TARGET: ${target.name.toUpperCase()}   •   PROGRESS: ${matchedCount}/${SLOT_COUNT}`,
      LOGICAL_WIDTH / 2,
      SLOTS_Y - 52
    );

    // Simple progress bar
    const progW = 240;
    const progH = 6;
    const progX = (LOGICAL_WIDTH - progW) / 2;
    const progY = SLOTS_Y - 43;
    ctx.fillStyle = "#262b44";
    ctx.beginPath();
    ctx.roundRect(progX, progY, progW, progH, 3);
    ctx.fill();

    if (matchedCount > 0) {
      ctx.fillStyle = matchedCount === SLOT_COUNT ? "#69db7c" : "#4dabf7";
      ctx.beginPath();
      ctx.roundRect(progX, progY, (matchedCount / SLOT_COUNT) * progW, progH, 3);
      ctx.fill();
    }

    for (let i = 0; i < SLOT_COUNT; i++) {
      const slot = melodySlots[i];
      const targetLabel = target.notes[i];
      const baseNote = BASE_NOTES.find((n) => n.label === targetLabel);
      const badgeColor = baseNote ? baseNote.color : "#b8c0de";
      const matched = slotMatchesTarget(slot, targetLabel);

      ctx.fillStyle = matched ? "#69db7c" : "rgba(20, 24, 41, 0.85)";
      ctx.beginPath();
      ctx.roundRect(slot.x + 12, SLOTS_Y - 30, slot.w - 24, 22, 6);
      ctx.fill();
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = matched ? "#161925" : badgeColor;
      ctx.font = "700 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(matched ? `✓ ${targetLabel}` : targetLabel, slot.x + slot.w / 2, SLOTS_Y - 19);
    }

    for (const slot of melodySlots) {
      const isActive = slot.index === activeSlotIndex;
      const scale = 1 + slot.pulse * 0.08;

      ctx.save();
      ctx.translate(slot.x + slot.w / 2, slot.y + slot.h / 2);
      ctx.scale(scale, scale);

      ctx.fillStyle = slot.note ? slot.note.color : "rgba(20, 24, 41, 0.75)";
      ctx.beginPath();
      ctx.roundRect(-slot.w / 2, -slot.h / 2, slot.w, slot.h, 12);
      ctx.fill();

      ctx.strokeStyle = slot.dropTarget
        ? "#69db7c"
        : isActive
        ? "#ffd43b"
        : "rgba(255, 255, 255, 0.18)";
      ctx.lineWidth = slot.dropTarget || isActive ? 3 : 1.5;
      ctx.stroke();

      if (slot.note) {
        ctx.fillStyle = "#161925";
        ctx.font = slot.note.comboName
          ? "700 13px system-ui, sans-serif"
          : "700 18px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${slot.note.symbol} ${slot.note.label}`, 0, -7);

        ctx.font = "600 10px system-ui, sans-serif";
        ctx.fillStyle = "rgba(22, 25, 37, 0.82)";
        ctx.fillText(
          slot.note.comboName ? slot.note.comboName : `${Math.round(slot.note.pitch)}Hz`,
          0,
          14
        );
      } else {
        ctx.fillStyle = "rgba(184, 192, 222, 0.45)";
        ctx.font = "600 14px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${slot.index + 1}`, 0, 0);
      }

      ctx.restore();
    }
    ctx.restore();
  }

  function renderNoteTiles() {
    ctx.save();
    ctx.fillStyle = "#b8c0de";
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("NOTE TILES (Click or Keys 1-8)", LOGICAL_WIDTH / 2, TILES_Y - 12);

    for (const tile of noteTiles) {
      ctx.save();
      const isSelected = tile.index === selectedTileIndex;
      const lift = tile.hovered || isSelected ? -4 : 0;

      if (isSelected) {
        ctx.shadowColor = tile.color;
        ctx.shadowBlur = 14;
      }

      ctx.fillStyle = tile.color;
      ctx.beginPath();
      ctx.roundRect(tile.x, tile.y + lift, tile.w, tile.h, 10);
      ctx.fill();

      ctx.shadowBlur = 0;

      if (isSelected) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.stroke();
      } else if (tile.hovered || tile.pulse > 0.1) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.fillStyle = "#161925";
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${tile.symbol} ${tile.label}`, tile.x + tile.w / 2, tile.y + lift + 18);

      ctx.font = "600 10px system-ui, sans-serif";
      ctx.fillStyle = "rgba(22, 25, 37, 0.78)";
      ctx.fillText(`${Math.round(tile.pitch)} Hz`, tile.x + tile.w / 2, tile.y + lift + 36);
      ctx.fillText(`[${tile.keyHint}]`, tile.x + tile.w / 2, tile.y + lift + 50);
      ctx.restore();
    }
    ctx.restore();
  }

  function renderRhythmBar() {
    const barW = 300;
    const barH = 12;
    const barX = (LOGICAL_WIDTH - barW) / 2;
    const barY = 202;
    const cx = LOGICAL_WIDTH / 2;
    const inRhythm = isInRhythmWindow();

    ctx.save();
    // Track background
    ctx.fillStyle = "rgba(14, 16, 27, 0.85)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 6);
    ctx.fill();
    ctx.strokeStyle = inRhythm ? "#ffd43b" : "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = inRhythm ? 2 : 1;
    ctx.stroke();

    // Center Beat Target Zone
    ctx.fillStyle = inRhythm ? "rgba(255, 212, 59, 0.45)" : "rgba(105, 219, 124, 0.22)";
    ctx.beginPath();
    ctx.roundRect(cx - 26, barY + 1, 52, barH - 2, 5);
    ctx.fill();

    // Moving beat markers approaching center from left & right
    const offset = (1 - game.beatPhase) * (barW / 2 - 8);
    ctx.fillStyle = inRhythm ? "#ffd43b" : "#4dabf7";
    ctx.beginPath();
    ctx.arc(cx - offset, barY + barH / 2, 5, 0, Math.PI * 2);
    ctx.arc(cx + offset, barY + barH / 2, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = inRhythm ? "#ffd43b" : "#9aa2c4";
    ctx.font = "700 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      inRhythm ? "⚡ COMBINE NOW! (+50 BONUS)" : "RHYTHM BEAT",
      cx,
      barY - 6
    );
    ctx.restore();
  }

  function renderActionButtons() {
    for (const btn of actionButtons) {
      ctx.save();
      const lift = btn.hovered ? -2 : 0;
      ctx.fillStyle = btn.hovered ? btn.color : "rgba(26, 31, 52, 0.9)";
      ctx.beginPath();
      ctx.roundRect(btn.x, btn.y + lift, btn.w, btn.h, 10);
      ctx.fill();

      ctx.strokeStyle = btn.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = btn.hovered ? "#161925" : "#f0f3ff";
      ctx.font = "600 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        `${btn.label} (${btn.hint})`,
        btn.x + btn.w / 2,
        btn.y + lift + btn.h / 2
      );
      ctx.restore();
    }

    // Feedback line
    if (game.feedbackText) {
      ctx.save();
      ctx.fillStyle = "#ffd43b";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(game.feedbackText, LOGICAL_WIDTH / 2, BTNS_Y + BTN_H + 22);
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
    ctx.save();
    // Glowing concert piano platform aura
    ctx.shadowColor = "#4dabf7";
    ctx.shadowBlur = 22;
    ctx.fillStyle = "#0e101b";
    ctx.beginPath();
    ctx.roundRect(
      PIANO_START_X - 14,
      PIANO_Y - 10,
      WHITE_KEY_COUNT * WHITE_KEY_W + 24,
      WHITE_KEY_H + 20,
      12
    );
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#4dabf7";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    for (const k of pianoKeys) {
      if (k.isBlack) continue;
      ctx.save();
      const pressOffset = k.pressed ? 4 : 0;
      ctx.fillStyle = k.pressed || k.glow > 0.15 ? k.color : "#f4f6fc";
      ctx.beginPath();
      ctx.roundRect(k.x, k.y + pressOffset, k.w, k.h - pressOffset, [4, 4, 8, 8]);
      ctx.fill();

      ctx.fillStyle = k.pressed ? "#161925" : "#6c7393";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(k.keyHint, k.x + k.w / 2, k.y + k.h - 12);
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
    ctx.fillStyle = "rgba(14, 16, 27, 0.78)";
    ctx.beginPath();
    ctx.roundRect(16, 12, LOGICAL_WIDTH - 32, 42, 10);
    ctx.fill();

    ctx.fillStyle = "#f0f3ff";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`Score: ${game.score}`, 32, 33);
    ctx.fillText(`Level: ${game.level}`, 145, 33);
    ctx.fillText(`Streak: x${game.streak}`, 235, 33);

    // Harmony meter
    ctx.fillText("Harmony", 340, 33);
    const barX = 415;
    const barY = 25;
    const barW = 150;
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

    // Countdown Timer in HUD
    const secs = Math.ceil(game.timeRemaining);
    ctx.fillStyle =
      secs <= 8 ? "#ff6b8b" : secs <= 15 ? "#ffd43b" : "#69db7c";
    ctx.font = "700 15px system-ui, sans-serif";
    ctx.fillText(`Time: ${secs}s`, 595, 33);

    // Rhythm Window Beat Indicator
    const inRhythm = isInRhythmWindow();
    ctx.beginPath();
    ctx.arc(695, 33, inRhythm ? 9 : 6, 0, Math.PI * 2);
    ctx.fillStyle = inRhythm ? "#ffd43b" : "#383e5c";
    ctx.fill();
    ctx.fillStyle = inRhythm ? "#ffd43b" : "#8b92b2";
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.fillText(inRhythm ? "BEAT!" : "Beat", 712, 33);

    // Attempts display in HUD
    ctx.fillStyle = game.attempts <= 2 ? "#ff6b8b" : "#f0f3ff";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText(`Tries: ${"♥".repeat(game.attempts)}`, 775, 33);

    ctx.textAlign = "right";
    ctx.fillStyle = "#9aa2c4";
    ctx.font = "13px system-ui, sans-serif";
    ctx.fillText("Esc: Pause", LOGICAL_WIDTH - 24, 33);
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

  function renderDraggedTile() {
    if (!dragState.active || !dragState.hasMoved || !dragState.note) return;

    const n = dragState.note;
    const w = TILE_W;
    const h = TILE_H;
    const x = dragState.x - w / 2;
    const y = dragState.y - h / 2;

    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.shadowColor = n.color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = n.color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = "#161925";
    ctx.font = "700 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${n.symbol} ${n.label}`, dragState.x, dragState.y - 6);

    ctx.font = "600 10px system-ui, sans-serif";
    ctx.fillText(`${Math.round(n.pitch)} Hz`, dragState.x, dragState.y + 12);
    ctx.restore();
  }

  function renderCombineAnimations() {
    for (const anim of combineAnimations) {
      const progress = anim.life / anim.maxLife;
      const alpha = Math.max(0, 1 - progress);

      ctx.save();
      ctx.globalAlpha = alpha;

      // Expanding harmonic shockwave ring
      const ringRadius = 18 + progress * 58;
      ctx.beginPath();
      ctx.arc(anim.x, anim.y, ringRadius, 0, Math.PI * 2);
      ctx.strokeStyle = anim.color;
      ctx.lineWidth = 3 * (1 - progress) + 1;
      ctx.stroke();

      // Sparkle particles
      for (const p of anim.particles) {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - progress * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      // Floating combination label
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(anim.label, anim.x, anim.y - 36 - progress * 28);
      ctx.restore();
    }
  }

  function render() {
    renderBackground();
    renderSoundWaves();
    renderRhythmPatterns();
    renderFloatingPlatforms();
    renderCombinationStations();
    renderInstruments();
    renderMelodySlots();
    renderRhythmBar();
    renderNoteTiles();
    renderActionButtons();
    renderFloatingNotes();
    renderCombineAnimations();
    renderPiano();
    renderHUD();
    renderDraggedTile();

    if (game.state === GameState.MENU) {
      renderOverlay("Harmony Builder", "Press Space, Enter, or Click to Start");
    } else if (game.state === GameState.PAUSED) {
      renderOverlay("Paused", "Press Esc to Resume");
    } else if (game.state === GameState.VICTORY) {
      renderOverlay(
        "Grand Performance Complete!",
        `Final Score: ${game.score}  |  Press Space, Enter, or Click to Play Again`
      );
    } else if (game.state === GameState.GAME_OVER) {
      const reason =
        game.attempts <= 0 ? "Defeat — Out of Attempts!" : "Defeat — Time's Up!";
      renderOverlay(
        reason,
        `Final Score: ${game.score}  |  Press Space, Enter, or Click to Retry`
      );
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
