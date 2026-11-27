/**
 * Inteligencia Artificial auténtica de los 4 fantasmas de Pac-Man:
 * - Blinky (Rojo): Persecución directa a la casilla de Pac-Man.
 * - Pinky (Rosa): Emboscada 4 casillas delante (incluyendo el comportamiento clásico hacia arriba).
 * - Inky (Cian): Vector duplicado desde Blinky pasando por un pivote 2 casillas delante de Pac-Man.
 * - Clyde (Naranja): Persecución a > 8 casillas; retirada a su esquina si <= 8 casillas.
 */

import {
  GHOST_HOUSE_CENTER,
  GHOST_SCATTER_CORNERS,
  isNoUpTile,
  isWalkableForGhost,
  type TileType,
} from './maze';
import {
  ARCADE_DIR_ORDER,
  DIR_VECTORS,
  OPPOSITE_DIR,
  type CardinalDirection,
  type GhostState,
  type GridPoint,
  type PacManState,
} from './types';

/** Distancia euclidiana al cuadrado entre dos puntos de la cuadrícula */
export function distSq(a: GridPoint, b: GridPoint): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

/**
 * Calcula un punto adelantado N casillas desde la posición actual de Pac-Man.
 * Respeta el comportamiento clásico del arcade original cuando mira hacia ARRIBA
 * (desplazamiento adicional de -N en X por el histórico bug de registro en Z80).
 */
export function getTileAheadOfPacMan(
  pacman: Pick<PacManState, 'x' | 'z' | 'facing'>,
  tilesAhead: number,
): GridPoint {
  const px = Math.round(pacman.x);
  const pz = Math.round(pacman.z);
  const vec = DIR_VECTORS[pacman.facing];

  if (pacman.facing === 'UP') {
    return {
      x: px - tilesAhead,
      z: pz - tilesAhead,
    };
  }

  return {
    x: px + vec.x * tilesAhead,
    z: pz + vec.z * tilesAhead,
  };
}

/**
 * Blinky (Rojo): su casilla objetivo es exactamente la casilla actual de Pac-Man.
 */
export function getBlinkyTarget(
  pacman: Pick<PacManState, 'x' | 'z'>,
): GridPoint {
  return {
    x: Math.round(pacman.x),
    z: Math.round(pacman.z),
  };
}

/**
 * Pinky (Rosa): 4 casillas por delante de la dirección de Pac-Man
 * (con desplazamiento clásico hacia la izquierda cuando mira hacia arriba).
 */
export function getPinkyTarget(
  pacman: Pick<PacManState, 'x' | 'z' | 'facing'>,
): GridPoint {
  return getTileAheadOfPacMan(pacman, 4);
}

/**
 * Inky (Cian): toma el pivote 2 casillas delante de Pac-Man, traza el vector
 * desde Blinky hasta ese pivote y lo duplica: target = pivot + (pivot - blinky).
 */
export function getInkyTarget(
  pacman: Pick<PacManState, 'x' | 'z' | 'facing'>,
  blinky: Pick<GhostState, 'x' | 'z'>,
): GridPoint {
  const pivot = getTileAheadOfPacMan(pacman, 2);
  const bx = Math.round(blinky.x);
  const bz = Math.round(blinky.z);
  return {
    x: pivot.x + (pivot.x - bx),
    z: pivot.z + (pivot.z - bz),
  };
}

/**
 * Clyde (Naranja): persigue a Pac-Man si la distancia euclidiana es > 8 casillas;
 * si es <= 8 casillas, huye hacia su esquina inferior izquierda de dispersión.
 */
export function getClydeTarget(
  pacman: Pick<PacManState, 'x' | 'z'>,
  clyde: Pick<GhostState, 'x' | 'z'>,
): GridPoint {
  const pacTile = { x: Math.round(pacman.x), z: Math.round(pacman.z) };
  const clydeTile = { x: Math.round(clyde.x), z: Math.round(clyde.z) };
  const d2 = distSq(clydeTile, pacTile);
  if (d2 > 64) {
    return pacTile;
  }
  return { ...GHOST_SCATTER_CORNERS.clyde };
}

/**
 * Calcula la casilla objetivo (`targetTile`) del fantasma según su estado actual.
 */
export function computeGhostTargetTile(
  ghost: Pick<GhostState, 'name' | 'x' | 'z' | 'mode'>,
  pacman: Pick<PacManState, 'x' | 'z' | 'facing'>,
  blinky: Pick<GhostState, 'x' | 'z'>,
): GridPoint {
  if (ghost.mode === 'EATEN') {
    return {
      x: Math.floor(GHOST_HOUSE_CENTER.x),
      z: GHOST_HOUSE_CENTER.z,
    };
  }
  if (ghost.mode === 'SCATTER') {
    return { ...GHOST_SCATTER_CORNERS[ghost.name] };
  }
  if (ghost.mode === 'CHASE') {
    switch (ghost.name) {
      case 'blinky':
        return getBlinkyTarget(pacman);
      case 'pinky':
        return getPinkyTarget(pacman);
      case 'inky':
        return getInkyTarget(pacman, blinky);
      case 'clyde':
        return getClydeTarget(pacman, ghost);
    }
  }
  return { ...GHOST_SCATTER_CORNERS[ghost.name] };
}

/**
 * Selecciona la siguiente dirección óptima en una intersección:
 * - Excluye paredes y evita giros de 180° (salvo callejón sin salida).
 * - Respeta las 4 casillas clásicas con prohibición de giro hacia ARRIBA en SCATTER/CHASE.
 * - En modo FRIGHTENED elige aleatoriamente entre los caminos válidos.
 * - En SCATTER/CHASE/EATEN elige la celda adyacente válida más cercana al objetivo
 *   por distancia euclidiana, desempatando por prioridad UP -> LEFT -> DOWN -> RIGHT.
 */
export function chooseGhostDirection(
  grid: TileType[][],
  tileX: number,
  tileZ: number,
  currentDir: CardinalDirection,
  mode: GhostState['mode'],
  targetTile: GridPoint,
  rng: () => number = Math.random,
): CardinalDirection {
  const reverseDir = OPPOSITE_DIR[currentDir];
  const canUseDoor = mode === 'EATEN';
  const restrictUp =
    (mode === 'SCATTER' || mode === 'CHASE') && isNoUpTile(tileX, tileZ);

  const candidates: CardinalDirection[] = [];

  for (const dir of ARCADE_DIR_ORDER) {
    if (dir === reverseDir) continue;
    if (dir === 'UP' && restrictUp) continue;
    const vec = DIR_VECTORS[dir];
    if (isWalkableForGhost(grid, tileX + vec.x, tileZ + vec.z, canUseDoor)) {
      candidates.push(dir);
    }
  }

  // Salvaguarda ante cualquier esquina cerrada: permitir retroceso si no hay alternativa
  if (candidates.length === 0) {
    const revVec = DIR_VECTORS[reverseDir];
    if (
      isWalkableForGhost(
        grid,
        tileX + revVec.x,
        tileZ + revVec.z,
        canUseDoor,
      )
    ) {
      return reverseDir;
    }
    return currentDir;
  }

  if (mode === 'FRIGHTENED') {
    const idx = Math.floor(rng() * candidates.length) % candidates.length;
    return candidates[idx];
  }

  // Selección determinista por mínima distancia euclidiana al targetTile
  let bestDir = candidates[0];
  let bestDist = Infinity;

  for (const dir of candidates) {
    const vec = DIR_VECTORS[dir];
    const nextTile: GridPoint = { x: tileX + vec.x, z: tileZ + vec.z };
    const d2 = distSq(nextTile, targetTile);
    if (d2 < bestDist) {
      bestDist = d2;
      bestDir = dir;
    }
  }

  return bestDir;
}

/**
 * Cronograma de oleadas SCATTER / CHASE según el tiempo transcurrido en el nivel.
 * Los niveles superiores reducen los intervalos de dispersión para aumentar el desafío.
 */
export function getGlobalWaveMode(
  waveElapsedSec: number,
  level: number,
): 'SCATTER' | 'CHASE' {
  const scatterScale = level === 1 ? 1 : level <= 4 ? 0.72 : 0.5;
  const schedule: Array<{ mode: 'SCATTER' | 'CHASE'; duration: number }> = [
    { mode: 'SCATTER', duration: 7 * scatterScale },
    { mode: 'CHASE', duration: 20 },
    { mode: 'SCATTER', duration: 7 * scatterScale },
    { mode: 'CHASE', duration: 20 },
    { mode: 'SCATTER', duration: 5 * scatterScale },
    { mode: 'CHASE', duration: 20 },
    { mode: 'SCATTER', duration: 5 * scatterScale },
    { mode: 'CHASE', duration: Infinity },
  ];

  let acc = 0;
  for (const phase of schedule) {
    acc += phase.duration;
    if (waveElapsedSec < acc) {
      return phase.mode;
    }
  }
  return 'CHASE';
}
