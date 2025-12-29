/* Flappy-like (no deps). */

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayDesc = document.getElementById("overlayDesc");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const btn = document.getElementById("btn");

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function roundRectPath(c, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
}

const DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
function resizeForDpr() {
  // Keep internal resolution crisp while CSS scales via style.css
  const w = 420;
  const h = 640;
  canvas.width = Math.floor(w * DPR);
  canvas.height = Math.floor(h * DPR);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
resizeForDpr();

const W = 420;
const H = 640;

const STATE = {
  READY: "ready",
  PLAYING: "playing",
  OVER: "over",
};

const settings = {
  gravity: 1700, // px/s^2
  flapVel: -520, // px/s
  pipeGap: 150,
  pipeW: 78,
  pipeSpeed: 220, // px/s
  pipeEvery: 1.25, // seconds
  groundH: 92,
};

const rng = (min, max) => min + Math.random() * (max - min);

const bestKey = "flappy_like_best_v1";
let best = Number.parseInt(localStorage.getItem(bestKey) || "0", 10);
if (!Number.isFinite(best)) best = 0;
bestEl.textContent = String(best);

let state = STATE.READY;
let tPrev = performance.now();
let accSpawn = 0;

const bird = {
  x: 130,
  y: 280,
  r: 16,
  vy: 0,
  rot: 0,
};

/** @type {{x:number, gapY:number, passed:boolean}[]} */
let pipes = [];
let score = 0;

function resetGame(toReady = true) {
  pipes = [];
  score = 0;
  accSpawn = 0;
  bird.x = 130;
  bird.y = 280;
  bird.vy = 0;
  bird.rot = 0;
  setUiScore();
  if (toReady) setState(STATE.READY);
}

function setUiScore() {
  scoreEl.textContent = String(score);
  bestEl.textContent = String(best);
}

function setOverlay(visible, title, desc, buttonText) {
  if (!visible) {
    overlay.classList.add("isHidden");
    return;
  }
  overlay.classList.remove("isHidden");
  overlayTitle.textContent = title;
  overlayDesc.textContent = desc;
  btn.textContent = buttonText;
}

function setState(next) {
  state = next;
  if (state === STATE.READY) {
    setOverlay(true, "Ready", "Press Space or click to start", "Start");
  } else if (state === STATE.PLAYING) {
    setOverlay(false);
  } else if (state === STATE.OVER) {
    setOverlay(true, "Game Over", "Press Space / click to restart", "Restart");
  }
}

function flap() {
  if (state === STATE.READY) setState(STATE.PLAYING);
  if (state === STATE.OVER) {
    resetGame(false);
    setState(STATE.PLAYING);
  }
  if (state !== STATE.PLAYING) return;
  bird.vy = settings.flapVel;
}

function spawnPipe() {
  const marginTop = 70;
  const marginBottom = settings.groundH + 70;
  const gapY = rng(marginTop + settings.pipeGap / 2, H - marginBottom - settings.pipeGap / 2);
  pipes.push({ x: W + 30, gapY, passed: false });
}

function circleRectCollide(cx, cy, cr, rx, ry, rw, rh) {
  const nx = clamp(cx, rx, rx + rw);
  const ny = clamp(cy, ry, ry + rh);
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy <= cr * cr;
}

function update(dt) {
  // READY state: gentle bob.
  if (state === STATE.READY) {
    bird.y = 280 + Math.sin(performance.now() / 250) * 6;
    bird.vy = 0;
    bird.rot = Math.sin(performance.now() / 260) * 0.08;
    return;
  }

  if (state !== STATE.PLAYING) return;

  // Bird physics
  bird.vy += settings.gravity * dt;
  bird.y += bird.vy * dt;
  bird.rot = clamp(bird.vy / 900, -0.6, 1.35);

  // Spawn & move pipes
  accSpawn += dt;
  if (accSpawn >= settings.pipeEvery) {
    accSpawn = 0;
    spawnPipe();
  }

  const dx = settings.pipeSpeed * dt;
  for (const p of pipes) p.x -= dx;
  pipes = pipes.filter((p) => p.x > -settings.pipeW - 60);

  // Score: pass center line of pipe
  for (const p of pipes) {
    const pipeMidX = p.x + settings.pipeW / 2;
    if (!p.passed && pipeMidX < bird.x) {
      p.passed = true;
      score += 1;
      if (score > best) {
        best = score;
        localStorage.setItem(bestKey, String(best));
      }
      setUiScore();
    }
  }

  // Collisions (top/bottom world)
  if (bird.y - bird.r <= 0) {
    bird.y = bird.r;
    endGame();
    return;
  }
  const groundY = H - settings.groundH;
  if (bird.y + bird.r >= groundY) {
    bird.y = groundY - bird.r;
    endGame();
    return;
  }

  // Pipe collisions
  for (const p of pipes) {
    const gapTop = p.gapY - settings.pipeGap / 2;
    const gapBottom = p.gapY + settings.pipeGap / 2;

    // Top pipe rect
    const topRect = { x: p.x, y: 0, w: settings.pipeW, h: gapTop };
    // Bottom pipe rect
    const bottomRect = { x: p.x, y: gapBottom, w: settings.pipeW, h: groundY - gapBottom };

    if (
      circleRectCollide(bird.x, bird.y, bird.r, topRect.x, topRect.y, topRect.w, topRect.h) ||
      circleRectCollide(bird.x, bird.y, bird.r, bottomRect.x, bottomRect.y, bottomRect.w, bottomRect.h)
    ) {
      endGame();
      return;
    }
  }
}

function endGame() {
  if (state !== STATE.PLAYING) return;
  setUiScore();
  setState(STATE.OVER);
}

function drawBackground() {
  // Sky gradient is via CSS, but we add clouds/parallax for life.
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = "#ffffff";
  const t = performance.now() / 1000;
  for (let i = 0; i < 6; i++) {
    const x = ((i * 160 - (t * 28) % 160) + 40) % (W + 120) - 60;
    const y = 80 + (i % 3) * 42;
    cloud(x, y, 42, 18);
  }
  ctx.restore();

  // City silhouettes near horizon
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = "#0b1020";
  ctx.fillRect(0, 340, W, 22);
  for (let x = 0; x < W; x += 26) {
    const h = 10 + ((x * 97) % 28);
    ctx.fillRect(x, 340 - h, 20, h);
  }
  ctx.restore();
}

function cloud(x, y, w, h) {
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.42, h * 0.7, 0, 0, Math.PI * 2);
  ctx.ellipse(x + w * 0.25, y - h * 0.35, w * 0.3, h * 0.55, 0, 0, Math.PI * 2);
  ctx.ellipse(x + w * 0.52, y, w * 0.38, h * 0.7, 0, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
}

function drawPipes() {
  const groundY = H - settings.groundH;

  for (const p of pipes) {
    const x = p.x;
    const gapTop = p.gapY - settings.pipeGap / 2;
    const gapBottom = p.gapY + settings.pipeGap / 2;

    // Pipe bodies
    pipeRect(x, 0, settings.pipeW, gapTop, true);
    pipeRect(x, gapBottom, settings.pipeW, groundY - gapBottom, false);

    // Pipe lips
    const lipH = 18;
    pipeLip(x - 6, gapTop - lipH, settings.pipeW + 12, lipH, true);
    pipeLip(x - 6, gapBottom, settings.pipeW + 12, lipH, false);
  }
}

function pipeRect(x, y, w, h, isTop) {
  ctx.save();
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, "#2dbf6c");
  grad.addColorStop(0.55, "#36e58b");
  grad.addColorStop(1, "#1f8b53");
  ctx.fillStyle = grad;
  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // subtle inner stripes
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 4; i++) {
    const sx = x + 12 + i * 16;
    ctx.fillRect(sx, y + 6, 4, h - 12);
  }

  // Shade near open end
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = "#000000";
  if (isTop) ctx.fillRect(x, Math.max(0, y + h - 28), w, 28);
  else ctx.fillRect(x, y, w, 28);
  ctx.restore();
}

function pipeLip(x, y, w, h, isTop) {
  ctx.save();
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, "#2bbf71");
  grad.addColorStop(0.55, "#42f59b");
  grad.addColorStop(1, "#1f8b53");
  ctx.fillStyle = grad;
  ctx.strokeStyle = "rgba(0,0,0,0.2)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // highlight
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = "#ffffff";
  if (isTop) ctx.fillRect(x + 10, y + h - 6, w - 20, 4);
  else ctx.fillRect(x + 10, y + 2, w - 20, 4);
  ctx.restore();
}

function drawGround() {
  const y = H - settings.groundH;
  ctx.save();
  ctx.fillStyle = "#6b4c2f";
  ctx.fillRect(0, y, W, settings.groundH);
  // grass strip
  const grad = ctx.createLinearGradient(0, y, 0, y + 18);
  grad.addColorStop(0, "#2fbf6c");
  grad.addColorStop(1, "#259354");
  ctx.fillStyle = grad;
  ctx.fillRect(0, y, W, 18);
  // dirt texture
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = "#000000";
  for (let i = 0; i < 36; i++) {
    const rx = ((i * 38 + (performance.now() / 1000) * -80) % (W + 40)) - 20;
    ctx.fillRect(rx, y + 26 + (i % 3) * 18, 18, 4);
  }
  ctx.restore();
}

function drawBird() {
  ctx.save();
  ctx.translate(bird.x, bird.y);
  ctx.rotate(bird.rot);

  // body
  const bodyGrad = ctx.createLinearGradient(-bird.r, 0, bird.r, 0);
  bodyGrad.addColorStop(0, "#ffd65c");
  bodyGrad.addColorStop(1, "#ff9f3c");
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = "rgba(0,0,0,0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, bird.r + 3, bird.r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // wing
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.beginPath();
  ctx.ellipse(-4, 5, 11, 8, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // eye
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(10, -6, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111827";
  ctx.beginPath();
  ctx.arc(12, -6, 3, 0, Math.PI * 2);
  ctx.fill();

  // beak
  ctx.fillStyle = "#ff6a3d";
  ctx.beginPath();
  ctx.moveTo(bird.r + 6, -2);
  ctx.lineTo(bird.r + 22, 2);
  ctx.lineTo(bird.r + 6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.22)";
  ctx.stroke();

  ctx.restore();
}

function drawHud() {
  // Large score in-game
  if (state !== STATE.PLAYING) return;
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 4;
  ctx.font = "700 44px system-ui, -apple-system, Segoe UI, Roboto, Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const txt = String(score);
  ctx.strokeText(txt, W / 2, 18);
  ctx.fillText(txt, W / 2, 18);
  ctx.restore();
}

function frame(now) {
  const dt = clamp((now - tPrev) / 1000, 0, 1 / 30);
  tPrev = now;

  update(dt);

  ctx.clearRect(0, 0, W, H);
  drawBackground();
  drawPipes();
  drawBird();
  drawGround();
  drawHud();

  requestAnimationFrame(frame);
}

function onPointer(e) {
  e.preventDefault();
  flap();
}

window.addEventListener("keydown", (e) => {
  if (e.code === "Space" || e.code === "ArrowUp") {
    e.preventDefault();
    flap();
  }
});
canvas.addEventListener("pointerdown", onPointer, { passive: false });
btn.addEventListener("click", () => flap());

// Start
resetGame(true);
requestAnimationFrame(frame);

