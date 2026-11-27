import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLASSIC_MAZE_TEMPLATE,
  MAZE_COLS,
  MAZE_ROWS,
  PACMAN_SPAWN,
  TUNNEL_ROW,
  createMazeGrid,
  isWalkableForPacMan,
  wrapTunnelX,
} from './maze';
import {
  chooseGhostDirection,
  getBlinkyTarget,
  getClydeTarget,
  getInkyTarget,
  getPinkyTarget,
} from './ghostAI';
import { DOT_POINTS, PELLET_POINTS, PacManEngine } from './engine';

test('maze template is exactly 28x31 with valid tunnel and open Pac-Man spawn', () => {
  assert.equal(CLASSIC_MAZE_TEMPLATE.length, MAZE_ROWS);
  for (const row of CLASSIC_MAZE_TEMPLATE) {
    assert.equal(row.length, MAZE_COLS);
  }
  const grid = createMazeGrid();
  assert.equal(isWalkableForPacMan(grid, Math.floor(PACMAN_SPAWN.x), PACMAN_SPAWN.z), true);
  assert.equal(isWalkableForPacMan(grid, Math.ceil(PACMAN_SPAWN.x), PACMAN_SPAWN.z), true);
  assert.equal(isWalkableForPacMan(grid, 0, TUNNEL_ROW), true);
  assert.equal(isWalkableForPacMan(grid, MAZE_COLS - 1, TUNNEL_ROW), true);
});

test('Blinky targets Pac-Man current tile', () => {
  const target = getBlinkyTarget({ x: 10.2, z: 14.8 });
  assert.deepEqual(target, { x: 10, z: 15 });
});

test('Pinky targets 4 tiles ahead and honors classic UP overflow quirk', () => {
  assert.deepEqual(getPinkyTarget({ x: 10, z: 15, facing: 'RIGHT' }), {
    x: 14,
    z: 15,
  });
  assert.deepEqual(getPinkyTarget({ x: 10, z: 15, facing: 'DOWN' }), {
    x: 10,
    z: 19,
  });
  // Clásico comportamiento UP: 4 arriba y 4 izquierda
  assert.deepEqual(getPinkyTarget({ x: 10, z: 15, facing: 'UP' }), {
    x: 6,
    z: 11,
  });
});

test('Inky doubles vector from Blinky through pivot 2 tiles ahead of Pac-Man', () => {
  // Pac-Man at (10, 10) facing RIGHT -> pivot = (12, 10)
  // Blinky at (8, 12) -> vector = (4, -2) -> target = (12 + 4, 10 - 2) = (16, 8)
  const target = getInkyTarget(
    { x: 10, z: 10, facing: 'RIGHT' },
    { x: 8, z: 12 },
  );
  assert.deepEqual(target, { x: 16, z: 8 });
});

test('Clyde chases Pac-Man beyond 8 tiles and retreats to scatter corner within 8 tiles', () => {
  const farTarget = getClydeTarget({ x: 20, z: 10 }, { x: 5, z: 10 });
  assert.deepEqual(farTarget, { x: 20, z: 10 });

  const nearTarget = getClydeTarget({ x: 10, z: 10 }, { x: 5, z: 10 });
  assert.deepEqual(nearTarget, { x: 0, z: 30 });
});

test('Ghost intersection AI avoids 180-degree turns and minimizes Euclidean distance', () => {
  const grid = createMazeGrid();
  // En (6, 5) los 4 vecinos son transitables (intersección en cruz).
  // Viniendo hacia RIGHT, el giro opuesto LEFT queda prohibido.
  const dirDown = chooseGhostDirection(
    grid,
    6,
    5,
    'RIGHT',
    'CHASE',
    { x: 6, z: 20 },
  );
  assert.equal(dirDown, 'DOWN');

  const dirUp = chooseGhostDirection(
    grid,
    6,
    5,
    'RIGHT',
    'CHASE',
    { x: 6, z: 1 },
  );
  assert.equal(dirUp, 'UP');
});

test('Turn buffering executes perpendicular turn automatically upon reaching intersection', () => {
  const engine = new PacManEngine();
  engine.startNewGame();
  engine.readyTimer = 0;

  // Colocar a Pac-Man antes de la intersección (6, 23) moviéndose hacia LEFT
  engine.pacman.x = 7.4;
  engine.pacman.z = 23;
  engine.pacman.dir = 'LEFT';
  engine.pacman.facing = 'LEFT';

  // Bufferear giro hacia UP antes de llegar al centro (6, 23)
  engine.queueDirection('UP');
  for (let i = 0; i < 20; i++) {
    engine.step(0.03);
  }

  assert.equal(engine.pacman.dir, 'UP');
  assert.equal(engine.pacman.x, 6);
  assert.ok(engine.pacman.z < 23);
});

test('Side tunnel teleports Pac-Man seamlessly across horizontal boundaries', () => {
  assert.ok(Math.abs(wrapTunnelX(-0.6) - 27.4) < 1e-9);
  assert.ok(Math.abs(wrapTunnelX(27.6) - -0.4) < 1e-9);

  const engine = new PacManEngine();
  engine.startNewGame();
  engine.readyTimer = 0;
  engine.pacman.x = 0.1;
  engine.pacman.z = TUNNEL_ROW;
  engine.pacman.dir = 'LEFT';
  engine.pacman.facing = 'LEFT';

  for (let i = 0; i < 12; i++) {
    engine.step(0.03);
  }

  assert.ok(engine.pacman.x > 20, `Expected wrapped x > 20, got ${engine.pacman.x}`);
  assert.equal(engine.pacman.z, TUNNEL_ROW);
});

test('Scoring chain awards 200, 400, 800, 1600 points for consecutive frightened ghosts', () => {
  const engine = new PacManEngine();
  engine.startNewGame();
  engine.readyTimer = 0;

  // Comer un power pellet en (1, 3)
  engine.pacman.x = 1;
  engine.pacman.z = 3;
  engine.step(0.01);
  assert.equal(engine.score, PELLET_POINTS);
  assert.ok(engine.frightenedRemaining > 0);

  // Colocar los 4 fantasmas en modo FRIGHTENED y comerlos en cadena
  const names = ['blinky', 'pinky', 'inky', 'clyde'] as const;
  const expectedTotals = [250, 650, 1450, 3050];

  names.forEach((name, idx) => {
    engine.hitstopTimer = 0;
    const g = engine.ghosts[name];
    g.mode = 'FRIGHTENED';
    g.exitingHouse = false;
    g.x = engine.pacman.x;
    g.z = engine.pacman.z;
    engine.step(0.01);
    assert.equal(g.mode, 'EATEN');
    assert.equal(engine.score, expectedTotals[idx]);
  });
});

test('Pac-Man survives opening seconds without input and collects dots', () => {
  const engine = new PacManEngine();
  engine.startNewGame();
  // Simular 3 segundos sin entrada del usuario
  for (let i = 0; i < 100; i++) {
    engine.step(0.03);
  }
  assert.equal(engine.phase, 'playing');
  assert.equal(engine.lives, 3);
  assert.ok(engine.score >= DOT_POINTS * 3, `Expected dots eaten, score=${engine.score}`);
});

test('Losing all 3 lives transitions cleanly to gameover', () => {
  const engine = new PacManEngine();
  engine.startNewGame();
  engine.readyTimer = 0;

  for (let hit = 0; hit < 3; hit++) {
    engine.hitstopTimer = 0;
    engine.readyTimer = 0;
    engine.ghosts.blinky.mode = 'CHASE';
    engine.ghosts.blinky.x = engine.pacman.x;
    engine.ghosts.blinky.z = engine.pacman.z;
    engine.step(0.016);
    // Avanzar el temporizador de hitstop + lifeLost
    for (let i = 0; i < 60; i++) {
      engine.step(0.03);
    }
  }

  assert.equal(engine.lives, 0);
  assert.equal(engine.phase, 'gameover');
});
