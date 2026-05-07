const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");

const hud = {
  lives: document.querySelector("#lives"),
  bombs: document.querySelector("#bombs"),
  range: document.querySelector("#range"),
  score: document.querySelector("#score")
};

const TILE = 64;
const COLS = 13;
const ROWS = 11;
const EMPTY = 0;
const SOLID = 1;
const CRATE = 2;
const POWER = 3;
const TICK = 1000 / 60;

let keys = new Set();
let lastTime = 0;
let accumulator = 0;
let game;

function newGame() {
  const map = createMap();
  game = {
    state: "playing",
    message: "",
    map,
    bombs: [],
    blasts: [],
    score: 0,
    player: {
      x: TILE + TILE / 2,
      y: TILE + TILE / 2,
      radius: 20,
      lives: 3,
      maxBombs: 1,
      activeBombs: 0,
      range: 2,
      speed: 3.2,
      invulnerable: 0
    },
    enemies: [
      makeEnemy(COLS - 2, ROWS - 2),
      makeEnemy(COLS - 2, 1)
    ]
  };
  updateHud();
}

function createMap() {
  const map = Array.from({ length: ROWS }, () => Array(COLS).fill(EMPTY));

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const border = x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1;
      const pillar = x % 2 === 0 && y % 2 === 0;
      if (border || pillar) map[y][x] = SOLID;
      else if (!isSpawnSafe(x, y) && Math.random() < 0.58) map[y][x] = CRATE;
    }
  }

  return map;
}

function isSpawnSafe(x, y) {
  return (x <= 2 && y <= 2) || (x >= COLS - 3 && y >= ROWS - 3) || (x >= COLS - 3 && y <= 2);
}

function makeEnemy(tileX, tileY) {
  return {
    x: tileX * TILE + TILE / 2,
    y: tileY * TILE + TILE / 2,
    radius: 19,
    speed: 1.55,
    dir: randomDir(),
    turnCooldown: 0,
    alive: true
  };
}

function randomDir() {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(Math.random() * 4)];
}

function update(delta) {
  if (game.state !== "playing") return;

  updatePlayer(delta);
  updateBombs(delta);
  updateBlasts(delta);
  updateEnemies(delta);
  checkBlastHits();
  checkEnemyTouch();

  if (game.enemies.every(enemy => !enemy.alive)) {
    game.state = "won";
    game.message = "Arena temizlendi";
  }
}

function updatePlayer() {
  const player = game.player;
  let dx = 0;
  let dy = 0;

  if (keys.has("arrowleft") || keys.has("a")) dx -= 1;
  if (keys.has("arrowright") || keys.has("d")) dx += 1;
  if (keys.has("arrowup") || keys.has("w")) dy -= 1;
  if (keys.has("arrowdown") || keys.has("s")) dy += 1;

  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }

  moveCircle(player, dx * player.speed, dy * player.speed);

  if (player.invulnerable > 0) player.invulnerable -= TICK;
}

function updateBombs(delta) {
  for (const bomb of game.bombs) bomb.timer -= delta;

  const ready = game.bombs.filter(bomb => bomb.timer <= 0);
  for (const bomb of ready) explodeBomb(bomb);
  game.bombs = game.bombs.filter(bomb => bomb.timer > 0);
}

function updateBlasts(delta) {
  for (const blast of game.blasts) blast.timer -= delta;
  game.blasts = game.blasts.filter(blast => blast.timer > 0);
}

function updateEnemies(delta) {
  for (const enemy of game.enemies) {
    if (!enemy.alive) continue;
    enemy.turnCooldown -= delta;

    const moved = moveCircle(enemy, enemy.dir[0] * enemy.speed, enemy.dir[1] * enemy.speed);
    if (!moved || enemy.turnCooldown <= 0) {
      enemy.dir = randomDir();
      enemy.turnCooldown = 320 + Math.random() * 650;
    }
  }
}

function moveCircle(entity, dx, dy) {
  let moved = false;
  if (dx !== 0 && canStand(entity.x + dx, entity.y, entity.radius, entity)) {
    entity.x += dx;
    moved = true;
  }
  if (dy !== 0 && canStand(entity.x, entity.y + dy, entity.radius, entity)) {
    entity.y += dy;
    moved = true;
  }
  return moved;
}

function canStand(x, y, radius, entity) {
  const points = [
    [x - radius, y - radius],
    [x + radius, y - radius],
    [x - radius, y + radius],
    [x + radius, y + radius]
  ];

  return points.every(([px, py]) => {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    return tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS && !isBlocked(tx, ty, entity);
  });
}

function isBlocked(tx, ty, entity) {
  const entityTileX = entity ? Math.floor(entity.x / TILE) : -1;
  const entityTileY = entity ? Math.floor(entity.y / TILE) : -1;
  const blockedByBomb = game.bombs.some(bomb => {
    const leavingOwnTile = bomb.tx === entityTileX && bomb.ty === entityTileY;
    return bomb.tx === tx && bomb.ty === ty && !leavingOwnTile;
  });

  return game.map[ty][tx] === SOLID || game.map[ty][tx] === CRATE || blockedByBomb;
}

function placeBomb() {
  if (game.state !== "playing") return;

  const player = game.player;
  if (player.activeBombs >= player.maxBombs) return;

  const tx = Math.floor(player.x / TILE);
  const ty = Math.floor(player.y / TILE);
  if (game.bombs.some(bomb => bomb.tx === tx && bomb.ty === ty)) return;

  game.bombs.push({ tx, ty, timer: 1750, range: player.range });
  player.activeBombs += 1;
  updateHud();
}

function explodeBomb(bomb) {
  game.player.activeBombs = Math.max(0, game.player.activeBombs - 1);
  const cells = [{ x: bomb.tx, y: bomb.ty }];

  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let i = 1; i <= bomb.range; i++) {
      const x = bomb.tx + dx * i;
      const y = bomb.ty + dy * i;
      if (game.map[y][x] === SOLID) break;

      cells.push({ x, y });
      if (game.map[y][x] === CRATE) {
        game.map[y][x] = Math.random() < 0.22 ? POWER : EMPTY;
        game.score += 25;
        break;
      }
    }
  }

  for (const cell of cells) game.blasts.push({ ...cell, timer: 310 });
  updateHud();
}

function checkBlastHits() {
  const player = game.player;
  if (player.invulnerable <= 0 && isCircleInBlast(player)) damagePlayer();

  for (const enemy of game.enemies) {
    if (enemy.alive && isCircleInBlast(enemy)) {
      enemy.alive = false;
      game.score += 100;
      updateHud();
    }
  }
}

function checkEnemyTouch() {
  if (game.player.invulnerable > 0) return;
  for (const enemy of game.enemies) {
    if (!enemy.alive) continue;
    if (distance(game.player, enemy) < game.player.radius + enemy.radius) damagePlayer();
  }
}

function isCircleInBlast(entity) {
  return game.blasts.some(blast => {
    const cx = blast.x * TILE + TILE / 2;
    const cy = blast.y * TILE + TILE / 2;
    return Math.abs(entity.x - cx) < TILE / 2 + entity.radius * 0.45 && Math.abs(entity.y - cy) < TILE / 2 + entity.radius * 0.45;
  });
}

function damagePlayer() {
  game.player.lives -= 1;
  game.player.invulnerable = 1400;
  updateHud();

  if (game.player.lives <= 0) {
    game.state = "lost";
    game.message = "Patlama bitti";
  }
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function collectPowerup() {
  const tx = Math.floor(game.player.x / TILE);
  const ty = Math.floor(game.player.y / TILE);
  if (game.map[ty][tx] !== POWER) return;

  game.map[ty][tx] = EMPTY;
  if (Math.random() < 0.5) game.player.range += 1;
  else game.player.maxBombs += 1;
  game.score += 50;
  updateHud();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawMap();
  drawBombs();
  drawBlasts();
  drawEnemies();
  drawPlayer();

  if (game.state !== "playing") drawMessage();
}

function drawMap() {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const px = x * TILE;
      const py = y * TILE;
      drawTile(px, py, "#273226", "#1e271e");

      if (game.map[y][x] === SOLID) drawTile(px, py, "#52605a", "#303936");
      if (game.map[y][x] === CRATE) drawCrate(px, py);
      if (game.map[y][x] === POWER) drawPower(px, py);
    }
  }
}

function drawTile(x, y, fill, stroke) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, TILE - 2, TILE - 2);
}

function drawCrate(x, y) {
  drawTile(x + 6, y + 6, "#9e6a35", "#5a351c");
  ctx.strokeStyle = "#cf9350";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + 14, y + 14);
  ctx.lineTo(x + 50, y + 50);
  ctx.moveTo(x + 50, y + 14);
  ctx.lineTo(x + 14, y + 50);
  ctx.stroke();
}

function drawPower(x, y) {
  ctx.fillStyle = "#2b2f36";
  ctx.fillRect(x + 14, y + 14, 36, 36);
  ctx.fillStyle = "#f3bf4f";
  ctx.fillRect(x + 28, y + 18, 8, 28);
  ctx.fillRect(x + 18, y + 28, 28, 8);
}

function drawBombs() {
  for (const bomb of game.bombs) {
    const x = bomb.tx * TILE + TILE / 2;
    const y = bomb.ty * TILE + TILE / 2;
    const pulse = Math.sin(performance.now() / 90) * 3;
    ctx.fillStyle = "#171717";
    ctx.beginPath();
    ctx.arc(x, y + 4, 20 + pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f1efe3";
    ctx.fillRect(x + 8, y - 18, 13, 6);
    ctx.fillStyle = "#e75f3f";
    ctx.fillRect(x + 19, y - 22, 8, 8);
  }
}

function drawBlasts() {
  for (const blast of game.blasts) {
    const x = blast.x * TILE;
    const y = blast.y * TILE;
    ctx.fillStyle = "#f3bf4f";
    ctx.fillRect(x + 7, y + 7, 50, 50);
    ctx.fillStyle = "#e75f3f";
    ctx.fillRect(x + 17, y + 17, 30, 30);
    ctx.fillStyle = "#fff0a8";
    ctx.fillRect(x + 27, y + 10, 10, 44);
    ctx.fillRect(x + 10, y + 27, 44, 10);
  }
}

function drawPlayer() {
  const player = game.player;
  if (player.invulnerable > 0 && Math.floor(performance.now() / 90) % 2 === 0) return;
  drawBomber(player.x, player.y, "#5eb0e5", "#f1efe3");
}

function drawEnemies() {
  for (const enemy of game.enemies) {
    if (enemy.alive) drawBomber(enemy.x, enemy.y, "#e75f3f", "#ffe1bb");
  }
}

function drawBomber(x, y, suit, face) {
  ctx.fillStyle = suit;
  ctx.fillRect(x - 17, y - 12, 34, 30);
  ctx.fillStyle = face;
  ctx.fillRect(x - 13, y - 28, 26, 22);
  ctx.fillStyle = "#151719";
  ctx.fillRect(x - 8, y - 20, 5, 5);
  ctx.fillRect(x + 4, y - 20, 5, 5);
  ctx.fillStyle = suit;
  ctx.fillRect(x - 18, y - 34, 36, 10);
  ctx.fillRect(x - 25, y - 6, 8, 20);
  ctx.fillRect(x + 17, y - 6, 8, 20);
  ctx.fillRect(x - 13, y + 18, 10, 14);
  ctx.fillRect(x + 3, y + 18, 10, 14);
}

function drawMessage() {
  ctx.fillStyle = "rgba(12, 14, 15, 0.72)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f1efe3";
  ctx.textAlign = "center";
  ctx.font = "700 44px Segoe UI";
  ctx.fillText(game.message, canvas.width / 2, canvas.height / 2 - 12);
  ctx.font = "20px Segoe UI";
  ctx.fillStyle = "#f3bf4f";
  ctx.fillText("R ile yeniden başlat", canvas.width / 2, canvas.height / 2 + 34);
}

function updateHud() {
  hud.lives.textContent = game.player.lives;
  hud.bombs.textContent = `${game.player.maxBombs - game.player.activeBombs}/${game.player.maxBombs}`;
  hud.range.textContent = game.player.range;
  hud.score.textContent = game.score;
}

function loop(time) {
  const delta = Math.min(time - lastTime, 100);
  lastTime = time;
  accumulator += delta;

  while (accumulator >= TICK) {
    update(TICK);
    collectPowerup();
    accumulator -= TICK;
  }

  draw();
  requestAnimationFrame(loop);
}

window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "w", "a", "s", "d"].includes(key)) {
    event.preventDefault();
  }
  if (key === " ") placeBomb();
  if (key === "r") newGame();
  keys.add(key);
});

window.addEventListener("keyup", event => {
  keys.delete(event.key.toLowerCase());
});

newGame();
requestAnimationFrame(loop);
