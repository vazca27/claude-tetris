'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - azul pálido
  '#ffb74d', // L - orange
  '#f48fb1', // Tuerca - pink
];

const COLORS_LIGHT = [
  null,
  '#00acc1', // I
  '#f9a825', // O
  '#8e24aa', // T
  '#43a047', // S
  '#e53935', // Z
  '#1e88e5', // J
  '#fb8c00', // L
  '#d81b60', // Tuerca
];

const NEON_COLORS = [
  null,
  '#00f0ff', // I
  '#fff200', // O
  '#d500f9', // T
  '#39ff14', // S
  '#ff1744', // Z
  '#2979ff', // J
  '#ff9100', // L
  '#ff4fd8', // Tuerca
];

const PASTEL_COLORS = [
  null,
  '#a8e6ef', // I
  '#fff3b0', // O
  '#d7b8f3', // T
  '#b5ead7', // S
  '#ffb3ba', // Z
  '#b5c9f5', // J
  '#ffd6a5', // L
  '#f8c8dc', // Tuerca
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // Tuerca (3x3, hueco al centro)
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-toggle');
const pauseOverlay = document.getElementById('pause-overlay');
const pauseMain = document.getElementById('pause-main');
const pauseControls = document.getElementById('pause-controls');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const controlsBackBtn = document.getElementById('controls-back-btn');
const startLevelSelect = document.getElementById('start-level');
const skinSelect = document.getElementById('skin-select');

const MAX_START_LEVEL = 10;
const RESUME_GRACE_MS = 200; // ignora teclas de juego justo tras reanudar/reiniciar

function intervalForLevel(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

let startLevel = 1;
let inputBlockedUntil = 0;

const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const recordsBox = document.getElementById('records');
const recordsList = document.getElementById('records-list');
const bestComboEl = document.getElementById('best-combo');
const maxLinesEl = document.getElementById('max-lines');
const bestComboLi = bestComboEl.parentElement;
const maxLinesLi = maxLinesEl.parentElement;
const resetRecordsBtn = document.getElementById('reset-records-btn');

const RECORDS_KEY = 'tetris-records';
const TOP_N = 5;

let combo, bestCombo, pendingEntry;
let theme = 'dark';
let skin = 'retro';
let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * (PIECES.length - 1)) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    combo++;
    bestCombo = Math.max(bestCombo, combo);
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = startLevel + Math.floor(lines / 10);
    dropInterval = intervalForLevel(level);
    updateHUD();
  } else {
    combo = 0;
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function roundRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

// Cada skin define su paleta (por tema) y su función de dibujo de un bloque.
// px/py: esquina superior izquierda en píxeles; s: tamaño del bloque.
const SKINS = {
  retro: {
    palette: () => (theme === 'light' ? COLORS_LIGHT : COLORS),
    draw(context, px, py, s, color) {
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, s - 2, s - 2);
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.fillRect(px + 1, py + 1, s - 2, 4);
    },
  },
  neon: {
    palette: () => NEON_COLORS,
    draw(context, px, py, s, color) {
      context.save();
      context.shadowColor = color;
      context.shadowBlur = 12;
      context.fillStyle = 'rgba(0,0,0,0.85)';
      context.fillRect(px + 3, py + 3, s - 6, s - 6);
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 3, py + 3, s - 6, s - 6);
      context.shadowBlur = 0;
      context.fillStyle = color;
      context.globalAlpha *= 0.35;
      context.fillRect(px + 6, py + 6, s - 12, s - 12);
      context.restore();
    },
  },
  pastel: {
    palette: () => PASTEL_COLORS,
    draw(context, px, py, s, color) {
      context.fillStyle = color;
      roundRectPath(context, px + 1.5, py + 1.5, s - 3, s - 3, s * 0.3);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.35)';
      roundRectPath(context, px + 5, py + 4, s - 10, s * 0.2, s * 0.1);
      context.fill();
    },
  },
  pixel: {
    palette: () => (theme === 'light' ? COLORS_LIGHT : COLORS),
    draw(context, px, py, s, color) {
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, s - 2, s - 2);
      // textura: damero de "píxeles" oscuros y claros
      const p = Math.max(2, Math.round(s / 6));
      for (let i = 0; i * p < s - 2; i++) {
        for (let j = 0; j * p < s - 2; j++) {
          if ((i + j) % 2) continue;
          const w = Math.min(p, s - 2 - i * p), h = Math.min(p, s - 2 - j * p);
          context.fillStyle = 'rgba(0,0,0,0.18)';
          context.fillRect(px + 1 + i * p, py + 1 + j * p, w, h);
        }
      }
      // bordes biselados
      context.fillStyle = 'rgba(255,255,255,0.45)';
      context.fillRect(px + 1, py + 1, s - 2, p / 2 + 1);
      context.fillRect(px + 1, py + 1, p / 2 + 1, s - 2);
      context.fillStyle = 'rgba(0,0,0,0.4)';
      context.fillRect(px + 1, py + s - 1 - (p / 2 + 1), s - 2, p / 2 + 1);
      context.fillRect(px + s - 1 - (p / 2 + 1), py + 1, p / 2 + 1, s - 2);
    },
  },
};

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const skinDef = SKINS[skin];
  context.globalAlpha = alpha ?? 1;
  skinDef.draw(context, x * size, y * size, size, skinDef.palette()[colorIndex]);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--grid').trim() || '#22222e';
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

// ---- Records (localStorage) ----
function loadRecords() {
  const rec = { top: [], bestCombo: 0, maxLines: 0 };
  try {
    const data = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (data && Array.isArray(data.top)) {
      rec.top = data.top
        .filter(e => e && Number.isFinite(e.score))
        .map(e => ({ name: String(e.name || 'Jugador').slice(0, 12), score: e.score }))
        .sort((a, b) => b.score - a.score)
        .slice(0, TOP_N);
    }
    if (data && Number.isFinite(data.bestCombo)) rec.bestCombo = data.bestCombo;
    if (data && Number.isFinite(data.maxLines)) rec.maxLines = data.maxLines;
  } catch (e) {}
  return rec;
}

function saveRecords(rec) {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(rec)); } catch (e) {}
}

// Posición (0-based) que ocuparía `s` en el top, o -1 si no entra.
function topPosition(rec, s) {
  if (s <= 0) return -1;
  let pos = rec.top.findIndex(e => s > e.score);
  if (pos === -1) pos = rec.top.length;
  return pos < TOP_N ? pos : -1;
}

function renderRecords(rec, highlight, previewScore) {
  let rows = rec.top.map(e => ({ ...e }));
  if (previewScore !== undefined) rows.splice(highlight, 0, { name: '···', score: previewScore });
  rows = rows.slice(0, TOP_N);
  recordsList.replaceChildren();
  for (let i = 0; i < TOP_N; i++) {
    const li = document.createElement('li');
    const pos = document.createElement('span');
    pos.className = 'pos';
    pos.textContent = i + 1;
    const nm = document.createElement('span');
    nm.className = 'rname';
    const sc = document.createElement('span');
    if (rows[i]) {
      nm.textContent = rows[i].name;
      sc.textContent = rows[i].score.toLocaleString();
      if (i === highlight) li.className = 'highlight';
    } else {
      nm.textContent = '---';
      li.className = 'empty';
    }
    li.append(pos, nm, sc);
    recordsList.appendChild(li);
  }
  bestComboEl.textContent = rec.bestCombo;
  maxLinesEl.textContent = rec.maxLines;
}

// mode: 'start' | 'pause' | 'over'
function showOverlay(mode) {
  const rec = loadRecords();
  const showRecords = mode !== 'pause';
  let highlight = -1, newCombo = false, newLines = false;

  overlayTitle.classList.toggle('neutral', mode === 'start');
  recordsBox.classList.toggle('hidden', !showRecords);
  resetRecordsBtn.classList.toggle('hidden', !showRecords);
  nameForm.classList.add('hidden');
  pendingEntry = false;
  restartBtn.textContent = mode === 'start' ? 'Jugar' : 'Reiniciar';

  if (mode === 'start') {
    overlayTitle.textContent = 'TETRIS';
    overlayScore.textContent = '';
  } else if (mode === 'pause') {
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
  } else {
    overlayTitle.textContent = 'GAME OVER';
    overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
    if (bestCombo > rec.bestCombo) { rec.bestCombo = bestCombo; newCombo = true; }
    if (lines > rec.maxLines) { rec.maxLines = lines; newLines = true; }
    if (newCombo || newLines) saveRecords(rec);
    highlight = topPosition(rec, score);
    if (highlight !== -1) {
      pendingEntry = true;
      nameForm.classList.remove('hidden');
      nameInput.value = '';
    }
  }

  if (showRecords) {
    renderRecords(rec, highlight, highlight !== -1 ? score : undefined);
    bestComboLi.classList.toggle('new', newCombo);
    maxLinesLi.classList.toggle('new', newLines);
  }
  overlay.classList.remove('hidden');
  if (pendingEntry) nameInput.focus();
}

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  if (!pendingEntry) return;
  const rec = loadRecords(); // releer por si otra pestaña guardó entretanto
  const name = nameInput.value.trim().slice(0, 12) || 'Jugador';
  rec.top.push({ name, score });
  rec.top.sort((a, b) => b.score - a.score);
  rec.top = rec.top.slice(0, TOP_N);
  saveRecords(rec);
  const idx = rec.top.findIndex(en => en.name === name && en.score === score);
  pendingEntry = false;
  nameForm.classList.add('hidden');
  renderRecords(rec, idx);
});

resetRecordsBtn.addEventListener('click', () => {
  if (!confirm('¿Borrar todos los records?')) return;
  try { localStorage.removeItem(RECORDS_KEY); } catch (e) {}
  pendingEntry = false;
  nameForm.classList.add('hidden');
  renderRecords(loadRecords(), -1);
  bestComboLi.classList.remove('new');
  maxLinesLi.classList.remove('new');
});

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  showOverlay('over');
}

function showPauseView(name) {
  pauseMain.classList.toggle('hidden', name !== 'main');
  pauseControls.classList.toggle('hidden', name !== 'controls');
  (name === 'main' ? resumeBtn : controlsBackBtn).focus();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    pauseOverlay.classList.add('hidden');
    if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur(); // evita que Space/Enter activen un botón del menú
    }
    inputBlockedUntil = performance.now() + RESUME_GRACE_MS;
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    pauseOverlay.classList.remove('hidden');
    showPauseView('main');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (gameOver) return;
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  combo = 0;
  bestCombo = 0;
  paused = false;
  gameOver = false;
  dropInterval = intervalForLevel(level);
  dropAccum = 0;
  lastTime = performance.now();
  inputBlockedUntil = lastTime + RESUME_GRACE_MS;
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  if (document.activeElement && document.activeElement !== document.body) {
    document.activeElement.blur();
  }
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement) return; // escribiendo el nombre
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (e.repeat) return;
    if (e.code === 'Escape' && paused && !pauseControls.classList.contains('hidden')) {
      showPauseView('main'); // Esc dentro de controles vuelve al menú
      return;
    }
    togglePause();
    return;
  }
  if (paused || gameOver) return;
  if (performance.now() < inputBlockedUntil) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', () => {
  restartBtn.blur(); // evita que Space reactive el botón
  init();
});

for (let l = 1; l <= MAX_START_LEVEL; l++) {
  startLevelSelect.add(new Option(l, l));
}
startLevelSelect.addEventListener('change', () => {
  startLevel = parseInt(startLevelSelect.value, 10) || 1;
});
resumeBtn.addEventListener('click', togglePause);
pauseRestartBtn.addEventListener('click', init);
controlsBtn.addEventListener('click', () => showPauseView('controls'));
controlsBackBtn.addEventListener('click', () => showPauseView('main'));

function applyTheme(name, save) {
  theme = name === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = theme === 'light' ? '☾ Dark mode' : '☀ Light mode';
  if (save) {
    try { localStorage.setItem('tetris-theme', theme); } catch (e) {}
  }
  if (current && next) { draw(); drawNext(); }
}

themeBtn.addEventListener('click', () => {
  applyTheme(theme === 'light' ? 'dark' : 'light', true);
  themeBtn.blur(); // evita que Space active el botón
});

function applySkin(name, save) {
  skin = SKINS[name] ? name : 'retro';
  document.documentElement.dataset.skin = skin;
  skinSelect.value = skin;
  if (save) {
    try { localStorage.setItem('tetris-skin', skin); } catch (e) {}
  }
  if (current && next) { draw(); drawNext(); }
}

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value, true);
  skinSelect.blur(); // evita que las flechas cambien la opción durante el juego
});

let savedSkin = null;
try { savedSkin = localStorage.getItem('tetris-skin'); } catch (e) {}
applySkin(savedSkin, false);

let savedTheme = null;
try { savedTheme = localStorage.getItem('tetris-theme'); } catch (e) {}
applyTheme(savedTheme === 'light' ? 'light' : 'dark', false);

// Pantalla de inicio: tablero vacío y records; el juego arranca con "Jugar".
board = createBoard();
paused = false;
gameOver = true;
drawGrid();
showOverlay('start');
