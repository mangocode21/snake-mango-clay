const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const speedEl = document.getElementById("speed");
const difficultyEl = document.getElementById("difficulty");
const mobileRestartEl = document.getElementById("mobileRestart");
const mobilePauseEl = document.getElementById("mobilePause");
const browserRestartEl = document.getElementById("browserRestart");
const browserPauseEl = document.getElementById("browserPause");

const DIFFICULTY_MODES = {
  easy: { label: "Easy", gridSize: 20, baseSpeed: 170 },
  normal: { label: "Normal", gridSize: 24, baseSpeed: 145 },
  hard: { label: "Hard", gridSize: 28, baseSpeed: 120 },
  expert: { label: "Expert", gridSize: 32, baseSpeed: 95 }
};
const defaultDifficulty = "normal";
const speedStep = 4;

let snake;
let direction;
let nextDirection;
let food;
let score;
let bestScore = Number(localStorage.getItem("snakeBestScore") || 0);
let gameOver;
let paused;
let tickMs;
let rafId = 0;
let lastFrameTime = 0;
let accumulatedMs = 0;
let needsDraw = true;
let lastOverlayState = "none";
let logicalCanvasSize = 480;
let currentDpr = 1;
let resizeRafId = 0;
let difficultyKey = localStorage.getItem("snakeDifficulty") || defaultDifficulty;
let swipeStartX = 0;
let swipeStartY = 0;
let swipeActive = false;
let twoFingerTapCandidate = false;
let twoFingerTapStartedAt = 0;
let twoFingerTapCenterX = 0;
let twoFingerTapCenterY = 0;
let twoFingerTapDistance = 0;

if (!DIFFICULTY_MODES[difficultyKey]) {
  difficultyKey = defaultDifficulty;
}

if (difficultyEl) {
  difficultyEl.value = difficultyKey;
}

bestEl.textContent = bestScore;

function getMode() {
  return DIFFICULTY_MODES[difficultyKey];
}

function getGridSize() {
  return getMode().gridSize;
}

function getTileSize() {
  return logicalCanvasSize / getGridSize();
}

function getMinSpeed() {
  return Math.max(45, Math.floor(getMode().baseSpeed * 0.45));
}

function getOverlayState() {
  if (gameOver) {
    return "gameover";
  }

  if (paused) {
    return "paused";
  }

  return "none";
}

function fitCanvasToDisplay() {
  const rect = canvas.getBoundingClientRect();
  const nextLogicalSize = Math.round(rect.width);
  if (!nextLogicalSize) {
    return false;
  }

  const nextDpr = Math.max(1, window.devicePixelRatio || 1);
  const nextPixelSize = Math.round(nextLogicalSize * nextDpr);
  const unchanged =
    canvas.width === nextPixelSize &&
    canvas.height === nextPixelSize &&
    logicalCanvasSize === nextLogicalSize &&
    currentDpr === nextDpr;

  if (unchanged) {
    return false;
  }

  canvas.width = nextPixelSize;
  canvas.height = nextPixelSize;
  logicalCanvasSize = nextLogicalSize;
  currentDpr = nextDpr;
  ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
  return true;
}

function requestCanvasRefit() {
  if (resizeRafId) {
    return;
  }

  resizeRafId = window.requestAnimationFrame(() => {
    resizeRafId = 0;
    if (fitCanvasToDisplay()) {
      needsDraw = true;
    }
  });
}

function initGame() {
  fitCanvasToDisplay();

  const gridSize = getGridSize();
  const center = Math.floor(gridSize / 2);

  snake = [
    { x: center, y: center },
    { x: center - 1, y: center },
    { x: center - 2, y: center }
  ];

  direction = { x: 1, y: 0 };
  nextDirection = { x: 1, y: 0 };
  score = 0;
  gameOver = false;
  paused = false;
  tickMs = getMode().baseSpeed;

  placeFood();
  updateHud();
  updatePauseLabels();
  accumulatedMs = 0;
  lastFrameTime = 0;
  lastOverlayState = getOverlayState();
  needsDraw = true;
  startRenderLoop();
}

function placeFood() {
  const gridSize = getGridSize();
  let validSpot = false;
  while (!validSpot) {
    food = {
      x: Math.floor(Math.random() * gridSize),
      y: Math.floor(Math.random() * gridSize)
    };

    validSpot = !snake.some(part => part.x === food.x && part.y === food.y);
  }
}

function frameLoop(now) {
  if (!lastFrameTime) {
    lastFrameTime = now;
  }

  const deltaMs = Math.min(100, now - lastFrameTime);
  lastFrameTime = now;

  const overlayState = getOverlayState();
  if (overlayState !== lastOverlayState) {
    lastOverlayState = overlayState;
    needsDraw = true;
  }

  if (!paused && !gameOver) {
    accumulatedMs += deltaMs;
    let didStep = false;

    while (accumulatedMs >= tickMs) {
      const currentTickMs = tickMs;
      step();
      didStep = true;
      accumulatedMs -= currentTickMs;

      if (gameOver || paused) {
        accumulatedMs = 0;
        break;
      }
    }

    if (didStep) {
      const latestOverlay = getOverlayState();
      if (latestOverlay !== lastOverlayState) {
        lastOverlayState = latestOverlay;
      }
      needsDraw = true;
    }
  } else {
    accumulatedMs = 0;
  }

  if (needsDraw) {
    draw();
    needsDraw = false;
  }

  rafId = window.requestAnimationFrame(frameLoop);
}

function startRenderLoop() {
  if (rafId) {
    window.cancelAnimationFrame(rafId);
  }
  rafId = window.requestAnimationFrame(frameLoop);
}

function step() {
  const gridSize = getGridSize();
  const mode = getMode();

  direction = { ...nextDirection };

  const head = {
    x: snake[0].x + direction.x,
    y: snake[0].y + direction.y
  };

  const hitWall =
    head.x < 0 || head.y < 0 || head.x >= gridSize || head.y >= gridSize;

  const hitBody = snake.some(part => part.x === head.x && part.y === head.y);

  if (hitWall || hitBody) {
    gameOver = true;
    return;
  }

  snake.unshift(head);

  const ateFood = head.x === food.x && head.y === food.y;

  if (ateFood) {
    score += 1;
    tickMs = Math.max(getMinSpeed(), mode.baseSpeed - score * speedStep);

    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem("snakeBestScore", String(bestScore));
    }

    placeFood();
    updateHud();
  } else {
    snake.pop();
  }
}

function drawBoard() {
  const gridSize = getGridSize();
  const tileSize = getTileSize();

  ctx.fillStyle = "#f6f0e7";
  ctx.fillRect(0, 0, logicalCanvasSize, logicalCanvasSize);

  ctx.strokeStyle = "#eadfce";
  ctx.lineWidth = 1;

  for (let i = 0; i <= gridSize; i += 1) {
    const p = i * tileSize;

    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, logicalCanvasSize);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(logicalCanvasSize, p);
    ctx.stroke();
  }
}

function drawSnake() {
  const tileSize = getTileSize();
  const bodyRadius = Math.max(4, tileSize * 0.34);
  const points = snake.map(part => ({
    x: part.x * tileSize + tileSize / 2,
    y: part.y * tileSize + tileSize / 2
  }));

  if (!points.length) {
    return;
  }

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (points.length > 1) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.strokeStyle = "#7ea486";
    ctx.lineWidth = bodyRadius * 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y - bodyRadius * 0.15);
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineTo(points[i].x, points[i].y - bodyRadius * 0.15);
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = bodyRadius * 0.62;
    ctx.stroke();
  }

  const tail = points[points.length - 1];
  const neckToTail = points[points.length - 2] || tail;
  const tailRadius = bodyRadius * 0.72;
  const tailDx = tail.x - neckToTail.x;
  const tailDy = tail.y - neckToTail.y;
  const tailLen = Math.hypot(tailDx, tailDy);
  const tailDirX = tailLen > 0.001 ? tailDx / tailLen : 1;
  const tailDirY = tailLen > 0.001 ? tailDy / tailLen : 0;
  const tailPerpX = -tailDirY;
  const tailPerpY = tailDirX;

  const tailBaseWidth = tailRadius * 1.2;
  const tailTipLength = tailRadius * 1.8;
  const tailBaseInset = tailRadius * 0.25;
  const tailCurveBias = tailTipLength * 0.55;

  const tailBaseCenterX = tail.x - tailDirX * tailBaseInset;
  const tailBaseCenterY = tail.y - tailDirY * tailBaseInset;
  const tailTipX = tailBaseCenterX + tailDirX * tailTipLength;
  const tailTipY = tailBaseCenterY + tailDirY * tailTipLength;

  const leftBaseX = tailBaseCenterX + tailPerpX * (tailBaseWidth / 2);
  const leftBaseY = tailBaseCenterY + tailPerpY * (tailBaseWidth / 2);
  const rightBaseX = tailBaseCenterX - tailPerpX * (tailBaseWidth / 2);
  const rightBaseY = tailBaseCenterY - tailPerpY * (tailBaseWidth / 2);

  ctx.fillStyle = "#759b7d";
  ctx.beginPath();
  ctx.moveTo(leftBaseX, leftBaseY);
  ctx.quadraticCurveTo(
    tailBaseCenterX - tailDirX * tailRadius * 0.42,
    tailBaseCenterY - tailDirY * tailRadius * 0.42,
    rightBaseX,
    rightBaseY
  );
  ctx.quadraticCurveTo(
    rightBaseX + tailDirX * tailCurveBias,
    rightBaseY + tailDirY * tailCurveBias,
    tailTipX,
    tailTipY
  );
  ctx.quadraticCurveTo(
    leftBaseX + tailDirX * tailCurveBias,
    leftBaseY + tailDirY * tailCurveBias,
    leftBaseX,
    leftBaseY
  );
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = Math.max(1, tailRadius * 0.36);
  ctx.beginPath();
  ctx.moveTo(leftBaseX + tailDirX * tailRadius * 0.15, leftBaseY + tailDirY * tailRadius * 0.15);
  ctx.quadraticCurveTo(
    leftBaseX + tailDirX * tailCurveBias * 0.92,
    leftBaseY + tailDirY * tailCurveBias * 0.92,
    tailTipX - tailPerpX * tailRadius * 0.14,
    tailTipY - tailPerpY * tailRadius * 0.14
  );
  ctx.stroke();

  ctx.strokeStyle = "rgba(44, 60, 50, 0.22)";
  ctx.lineWidth = Math.max(1, tailRadius * 0.32);
  ctx.beginPath();
  ctx.moveTo(rightBaseX + tailDirX * tailRadius * 0.12, rightBaseY + tailDirY * tailRadius * 0.12);
  ctx.quadraticCurveTo(
    rightBaseX + tailDirX * tailCurveBias * 0.92,
    rightBaseY + tailDirY * tailCurveBias * 0.92,
    tailTipX + tailPerpX * tailRadius * 0.16,
    tailTipY + tailPerpY * tailRadius * 0.16
  );
  ctx.stroke();

  const head = points[0];
  const neck = points[1] || head;
  const headRadius = bodyRadius * 1.08;

  ctx.fillStyle = "#6c9374";
  ctx.beginPath();
  ctx.arc(head.x, head.y, headRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
  ctx.beginPath();
  ctx.ellipse(
    head.x - headRadius * 0.22,
    head.y - headRadius * 0.3,
    headRadius * 0.42,
    headRadius * 0.24,
    -0.45,
    0,
    Math.PI * 2
  );
  ctx.fill();

  const rawDx = head.x - neck.x;
  const rawDy = head.y - neck.y;
  const length = Math.hypot(rawDx, rawDy) || 1;
  const dirX = rawDx / length;
  const dirY = rawDy / length;
  const perpX = -dirY;
  const perpY = dirX;

  const eyeForward = headRadius * 0.28;
  const eyeSpread = headRadius * 0.34;
  const eyeRadius = Math.max(1.6, headRadius * 0.12);

  const leftEyeX = head.x + dirX * eyeForward + perpX * eyeSpread;
  const leftEyeY = head.y + dirY * eyeForward + perpY * eyeSpread;
  const rightEyeX = head.x + dirX * eyeForward - perpX * eyeSpread;
  const rightEyeY = head.y + dirY * eyeForward - perpY * eyeSpread;

  ctx.fillStyle = "#2f2a26";
  ctx.beginPath();
  ctx.arc(leftEyeX, leftEyeY, eyeRadius, 0, Math.PI * 2);
  ctx.arc(rightEyeX, rightEyeY, eyeRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
  ctx.beginPath();
  ctx.arc(leftEyeX - eyeRadius * 0.32, leftEyeY - eyeRadius * 0.32, eyeRadius * 0.34, 0, Math.PI * 2);
  ctx.arc(rightEyeX - eyeRadius * 0.32, rightEyeY - eyeRadius * 0.32, eyeRadius * 0.34, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMango() {
  const tileSize = getTileSize();
  const centerX = food.x * tileSize + tileSize / 2;
  const centerY = food.y * tileSize + tileSize / 2;
  const scale = tileSize / 20;

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.scale(scale, scale);

  const grad = ctx.createLinearGradient(-8, -8, 8, 8);
  grad.addColorStop(0, "#f2b548");
  grad.addColorStop(1, "#ee9540");

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-2, -9);
  ctx.bezierCurveTo(7, -9, 10, -2, 8, 4);
  ctx.bezierCurveTo(7, 10, -1, 12, -6, 9);
  ctx.bezierCurveTo(-10, 7, -10, 1, -7, -4);
  ctx.bezierCurveTo(-5, -8, -4, -9, -2, -9);
  ctx.fill();

  ctx.strokeStyle = "rgba(121, 77, 34, 0.4)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = "#6f9a73";
  ctx.beginPath();
  ctx.ellipse(3, -9, 5, 2.7, -0.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.beginPath();
  ctx.ellipse(-2, -3, 2.4, 1.5, -0.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawOverlay(text, subText) {
  const panelSize = logicalCanvasSize;
  const cardX = panelSize * (80 / 480);
  const cardY = panelSize * (188 / 480);
  const cardWidth = panelSize * (320 / 480);
  const cardHeight = panelSize * (104 / 480);
  const cardRadius = panelSize * (20 / 480);
  const titleY = panelSize * (228 / 480);
  const subtitleY = panelSize * (258 / 480);
  const titleFont = Math.max(20, panelSize * (30 / 480));
  const subtitleFont = Math.max(12, panelSize * (16 / 480));

  ctx.fillStyle = "rgba(82, 70, 64, 0.27)";
  ctx.fillRect(0, 0, panelSize, panelSize);

  ctx.fillStyle = "#fff8f0";
  roundRect(cardX, cardY, cardWidth, cardHeight, cardRadius);
  ctx.fill();

  ctx.fillStyle = "#574942";
  ctx.font = `700 ${titleFont}px 'Noto Sans KR', sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(text, panelSize / 2, titleY);

  ctx.font = `500 ${subtitleFont}px 'Noto Sans KR', sans-serif`;
  ctx.fillText(subText, panelSize / 2, subtitleY);
}

function draw() {
  drawBoard();
  drawMango();
  drawSnake();

  if (paused && !gameOver) {
    drawOverlay("Paused", "Press Space to continue");
  }

  if (gameOver) {
    drawOverlay("Game Over", "Press R to restart");
  }
}

function updateHud() {
  const mode = getMode();

  scoreEl.textContent = score;
  bestEl.textContent = bestScore;

  const speedLevel = Math.max(1, Math.floor((mode.baseSpeed - tickMs) / 12) + 1);
  speedEl.textContent = `${speedLevel}x`;
}

function setDifficulty(nextDifficulty) {
  if (!DIFFICULTY_MODES[nextDifficulty]) {
    return;
  }

  difficultyKey = nextDifficulty;
  localStorage.setItem("snakeDifficulty", difficultyKey);
  initGame();
}

function setDirection(dx, dy) {
  if (gameOver) {
    return;
  }

  if (dx !== 0 && direction.x !== 0) {
    return;
  }

  if (dy !== 0 && direction.y !== 0) {
    return;
  }

  nextDirection = { x: dx, y: dy };
}

function togglePause() {
  if (gameOver) {
    return;
  }

  paused = !paused;
  updatePauseLabels();
  needsDraw = true;
}

function resetGame() {
  initGame();
}

function updatePauseLabels() {
  const label = paused ? "Resume" : "Pause";

  if (mobilePauseEl) {
    mobilePauseEl.textContent = label;
  }

  if (browserPauseEl) {
    browserPauseEl.textContent = label;
  }
}

document.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();

  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "r", "w", "a", "s", "d"].includes(key)) {
    event.preventDefault();
  }

  if (key === "arrowup" || key === "w") setDirection(0, -1);
  if (key === "arrowdown" || key === "s") setDirection(0, 1);
  if (key === "arrowleft" || key === "a") setDirection(-1, 0);
  if (key === "arrowright" || key === "d") setDirection(1, 0);

  if (key === " " && !gameOver) {
    togglePause();
  }

  if (key === "r") {
    resetGame();
  }
});

if (difficultyEl) {
  difficultyEl.addEventListener("change", event => {
    setDifficulty(event.target.value);
  });
}

if (mobileRestartEl) {
  mobileRestartEl.addEventListener("pointerdown", event => {
    event.preventDefault();
    resetGame();
  });

  mobileRestartEl.addEventListener("pointerup", event => {
    event.preventDefault();
  });

  mobileRestartEl.addEventListener("pointercancel", event => {
    event.preventDefault();
  });

  mobileRestartEl.addEventListener("contextmenu", event => {
    event.preventDefault();
  });
}

if (mobilePauseEl) {
  mobilePauseEl.addEventListener("pointerdown", event => {
    event.preventDefault();
    togglePause();
  });

  mobilePauseEl.addEventListener("pointerup", event => {
    event.preventDefault();
  });

  mobilePauseEl.addEventListener("pointercancel", event => {
    event.preventDefault();
  });

  mobilePauseEl.addEventListener("contextmenu", event => {
    event.preventDefault();
  });
}

if (browserRestartEl) {
  browserRestartEl.addEventListener("pointerdown", event => {
    event.preventDefault();
    resetGame();
  });

  browserRestartEl.addEventListener("pointerup", event => {
    event.preventDefault();
  });

  browserRestartEl.addEventListener("pointercancel", event => {
    event.preventDefault();
  });

  browserRestartEl.addEventListener("contextmenu", event => {
    event.preventDefault();
  });
}

if (browserPauseEl) {
  browserPauseEl.addEventListener("pointerdown", event => {
    event.preventDefault();
    togglePause();
  });

  browserPauseEl.addEventListener("pointerup", event => {
    event.preventDefault();
  });

  browserPauseEl.addEventListener("pointercancel", event => {
    event.preventDefault();
  });

  browserPauseEl.addEventListener("contextmenu", event => {
    event.preventDefault();
  });
}

canvas.addEventListener("pointerdown", event => {
  if (event.pointerType !== "mouse") {
    event.preventDefault();
  }
});

canvas.addEventListener("pointerup", event => {
  if (event.pointerType !== "mouse") {
    event.preventDefault();
  }
});

canvas.addEventListener("pointercancel", event => {
  if (event.pointerType !== "mouse") {
    event.preventDefault();
  }
});

canvas.addEventListener(
  "touchstart",
  event => {
    if (event.touches.length === 2) {
      const first = event.touches[0];
      const second = event.touches[1];
      const dx = second.clientX - first.clientX;
      const dy = second.clientY - first.clientY;

      twoFingerTapCandidate = true;
      twoFingerTapStartedAt = Date.now();
      twoFingerTapCenterX = (first.clientX + second.clientX) / 2;
      twoFingerTapCenterY = (first.clientY + second.clientY) / 2;
      twoFingerTapDistance = Math.hypot(dx, dy);
      swipeActive = false;
      event.preventDefault();
      return;
    }

    if (!event.touches.length || event.touches.length > 1) {
      swipeActive = false;
      return;
    }

    const touch = event.touches[0];
    swipeStartX = touch.clientX;
    swipeStartY = touch.clientY;
    swipeActive = true;
  },
  { passive: false }
);

canvas.addEventListener(
  "touchmove",
  event => {
    if (twoFingerTapCandidate) {
      if (event.touches.length !== 2) {
        twoFingerTapCandidate = false;
      } else {
        const first = event.touches[0];
        const second = event.touches[1];
        const centerX = (first.clientX + second.clientX) / 2;
        const centerY = (first.clientY + second.clientY) / 2;
        const moveDistance = Math.hypot(
          centerX - twoFingerTapCenterX,
          centerY - twoFingerTapCenterY
        );
        const pinchDistance = Math.hypot(
          second.clientX - first.clientX,
          second.clientY - first.clientY
        );

        if (
          moveDistance > 18 ||
          Math.abs(pinchDistance - twoFingerTapDistance) > 18
        ) {
          twoFingerTapCandidate = false;
        }
      }
    }

    event.preventDefault();
  },
  { passive: false }
);

canvas.addEventListener(
  "touchend",
  event => {
    if (twoFingerTapCandidate) {
      const elapsed = Date.now() - twoFingerTapStartedAt;
      const isTap = elapsed <= 280 && event.touches.length === 0;
      twoFingerTapCandidate = false;
      if (isTap) {
        event.preventDefault();
        togglePause();
      }
      return;
    }

    if (!swipeActive || !event.changedTouches.length) {
      return;
    }

    const touch = event.changedTouches[0];
    const dx = touch.clientX - swipeStartX;
    const dy = touch.clientY - swipeStartY;
    const minSwipeDistance = 24;

    if (Math.abs(dx) < minSwipeDistance && Math.abs(dy) < minSwipeDistance) {
      swipeActive = false;
      return;
    }

    if (Math.abs(dx) > Math.abs(dy)) {
      setDirection(dx > 0 ? 1 : -1, 0);
    } else {
      setDirection(0, dy > 0 ? 1 : -1);
    }

    swipeActive = false;
  },
  { passive: false }
);

canvas.addEventListener("touchcancel", () => {
  swipeActive = false;
  twoFingerTapCandidate = false;
});

canvas.addEventListener("contextmenu", event => {
  event.preventDefault();
});

window.addEventListener("resize", requestCanvasRefit, { passive: true });
window.addEventListener("orientationchange", requestCanvasRefit, { passive: true });

function roundRect(x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

initGame();
