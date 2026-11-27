/**
 * Definición del laberinto clásico 28x31 de Pac-Man en cuadrícula 2D
 * y funciones puras de traducción entre matriz 2D y coordenadas 3D.
 *
 * Leyenda de celdas:
 *  '#' = Pared 3D sólida
 *  '.' = Punto pequeño (10 pts)
 *  'o' = Power Pellet (50 pts)
 *  '-' = Puerta de la casa de fantasmas (transitable solo por fantasmas al salir/entrar)
 *  'H' = Interior de la casa de fantasmas
 *  'T' = Túnel lateral de teletransporte (fila 14)
 *  ' ' = Pasillo transitable vacío (sin punto)
 */

import type { GhostName, GridPoint } from './types';

export const MAZE_COLS = 28;
export const MAZE_ROWS = 31;
export const TILE_SIZE = 1.0;

/** Fila del túnel lateral de teletransporte */
export const TUNNEL_ROW = 14;

/** Matriz clásica de 28 columnas x 31 filas */
export const CLASSIC_MAZE_TEMPLATE: readonly string[] = [
  '############################', // 0
  '#............##............#', // 1
  '#.####.#####.##.#####.####.#', // 2
  '#o####.#####.##.#####.####o#', // 3
  '#.####.#####.##.#####.####.#', // 4
  '#..........................#', // 5
  '#.####.##.########.##.####.#', // 6
  '#.####.##.########.##.####.#', // 7
  '#......##....##....##......#', // 8
  '######.##### ## #####.######', // 9
  '######.##### ## #####.######', // 10
  '######.##          ##.######', // 11
  '######.## ###--### ##.######', // 12
  '######.## #HHHHHH# ##.######', // 13
  'TTTTTT.   #HHHHHH#   .TTTTTT', // 14 (Túnel lateral)
  '######.## #HHHHHH# ##.######', // 15
  '######.## ######## ##.######', // 16
  '######.##          ##.######', // 17
  '######.## ######## ##.######', // 18
  '######.## ######## ##.######', // 19
  '#............##............#', // 20
  '#.####.#####.##.#####.####.#', // 21
  '#.####.#####.##.#####.####.#', // 22
  '#o..##.......  .......##..o#', // 23 (Spawn Pac-Man en x=13.5, z=23)
  '###.##.##.########.##.##.###', // 24
  '###.##.##.########.##.##.###', // 25
  '#......##....##....##......#', // 26
  '#.##########.##.##########.#', // 27
  '#.##########.##.##########.#', // 28
  '#..........................#', // 29
  '############################', // 30
];

export type TileType = '#' | '.' | 'o' | '-' | 'H' | 'T' | ' ';

/** Posiciones iniciales auténticas */
export const PACMAN_SPAWN: GridPoint = { x: 13.5, z: 23 };
export const BONUS_FRUIT_TILE: GridPoint = { x: 13.5, z: 17 };

/** Casilla justo fuera de la puerta de la casa de fantasmas */
export const GHOST_HOUSE_EXIT: GridPoint = { x: 13.5, z: 11 };
/** Casilla destino interior cuando un fantasma comido (ojos) regresa */
export const GHOST_HOUSE_CENTER: GridPoint = { x: 13.5, z: 14 };

export const GHOST_SPAWNS: Record<GhostName, GridPoint> = {
  blinky: { x: 13.5, z: 11 },
  pinky: { x: 13.5, z: 14 },
  inky: { x: 11.5, z: 14 },
  clyde: { x: 15.5, z: 14 },
};

/** Esquinas de dispersión (SCATTER) asignadas a cada fantasma */
export const GHOST_SCATTER_CORNERS: Record<GhostName, GridPoint> = {
  blinky: { x: 25, z: 0 }, // Esquina superior derecha
  pinky: { x: 2, z: 0 }, // Esquina superior izquierda
  inky: { x: 27, z: 30 }, // Esquina inferior derecha
  clyde: { x: 0, z: 30 }, // Esquina inferior izquierda
};

/**
 * Intersecciones especiales del arcade original donde los fantasmas
 * en modo SCATTER/CHASE no pueden girar hacia ARRIBA.
 */
export const NO_UP_TILES: readonly GridPoint[] = [
  { x: 12, z: 11 },
  { x: 15, z: 11 },
  { x: 12, z: 23 },
  { x: 15, z: 23 },
];

export function isNoUpTile(x: number, z: number): boolean {
  return NO_UP_TILES.some((t) => t.x === x && t.z === z);
}

/**
 * Crea una copia mutable de la cuadrícula de celdas para una partida o nivel.
 */
export function createMazeGrid(): TileType[][] {
  return CLASSIC_MAZE_TEMPLATE.map((row) => row.split('') as TileType[]);
}

/**
 * Consulta segura de la celda en (x, z), contemplando el túnel lateral
 * en la fila 14 para evitar errores fuera de rango.
 */
export function getTileAt(grid: TileType[][], x: number, z: number): TileType {
  if (z < 0 || z >= MAZE_ROWS) return '#';
  if (z === TUNNEL_ROW && (x < 0 || x >= MAZE_COLS)) {
    return 'T';
  }
  if (x < 0 || x >= MAZE_COLS) return '#';
  return grid[z][x];
}

/**
 * Determina si Pac-Man puede caminar sobre la celda (x, z).
 */
export function isWalkableForPacMan(
  grid: TileType[][],
  x: number,
  z: number,
): boolean {
  const tile = getTileAt(grid, x, z);
  return tile !== '#' && tile !== '-' && tile !== 'H';
}

/**
 * Determina si un fantasma puede transitar por la celda (x, z).
 * Solo puede cruzar la puerta '-' o entrar a 'H' cuando está saliendo o comido.
 */
export function isWalkableForGhost(
  grid: TileType[][],
  x: number,
  z: number,
  canUseGhostDoor: boolean,
): boolean {
  const tile = getTileAt(grid, x, z);
  if (tile === '#') return false;
  if (tile === '-' || tile === 'H') {
    return canUseGhostDoor;
  }
  return true;
}

/**
 * Indica si la posición está dentro del túnel lateral (donde los fantasmas reducen velocidad).
 */
export function isInTunnel(x: number, z: number): boolean {
  const row = Math.round(z);
  return row === TUNNEL_ROW && (x <= 5 || x >= MAZE_COLS - 6);
}

/**
 * Normaliza la coordenada X al atravesar los túneles laterales izquierdo y derecho.
 */
export function wrapTunnelX(x: number): number {
  if (x < -0.5) return x + MAZE_COLS;
  if (x >= MAZE_COLS - 0.5) return x - MAZE_COLS;
  return x;
}

/**
 * Traduce coordenadas de la cuadrícula lógica 2D (x, z) a coordenadas 3D centradas en el origen.
 */
export function gridToWorld(gx: number, gz: number): { x: number; z: number } {
  return {
    x: (gx - (MAZE_COLS - 1) / 2) * TILE_SIZE,
    z: (gz - (MAZE_ROWS - 1) / 2) * TILE_SIZE,
  };
}

/**
 * Cuenta el total inicial de puntos y power pellets en la plantilla del laberinto.
 */
export function countInitialCollectibles(grid: TileType[][]): {
  dots: number;
  pellets: number;
  total: number;
} {
  let dots = 0;
  let pellets = 0;
  for (let z = 0; z < MAZE_ROWS; z++) {
    for (let x = 0; x < MAZE_COLS; x++) {
      if (grid[z][x] === '.') dots++;
      else if (grid[z][x] === 'o') pellets++;
    }
  }
  return { dots, pellets, total: dots + pellets };
}
