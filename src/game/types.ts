/**
 * Tipos centrales compartidos entre el motor lógico en cuadrícula 2D,
 * la IA de los fantasmas, el renderizador 3D en Three.js y la interfaz HUD.
 */

export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'NONE';

export type CardinalDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export interface GridPoint {
  x: number;
  z: number;
}

export type GhostName = 'blinky' | 'pinky' | 'inky' | 'clyde';

export type GhostMode = 'SCATTER' | 'CHASE' | 'FRIGHTENED' | 'EATEN' | 'HOUSE';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type CameraMode = 'classic' | 'thirdPerson';

export interface PacManState {
  /** Posición continua en coordenadas de cuadrícula (0..27 en X, 0..30 en Z) */
  x: number;
  z: number;
  dir: Direction;
  queuedDir: Direction;
  /** Última dirección distinta de NONE para orientar el modelo 3D y la IA */
  facing: CardinalDirection;
  /** Ángulo normalizado de apertura de boca (0 cerrado .. 1 abierto) */
  mouthPhase: number;
  isMoving: boolean;
}

export interface GhostState {
  name: GhostName;
  x: number;
  z: number;
  dir: CardinalDirection;
  mode: GhostMode;
  targetTile: GridPoint;
  /** Coordenadas de la última casilla donde ya tomó una decisión de giro */
  lastDecisionTile: GridPoint | null;
  /** Tiempo restante dentro de la casa antes de salir (en segundos) */
  houseTimer: number;
  /** Indica si el fantasma está cruzando la puerta hacia afuera */
  exitingHouse: boolean;
  /** Bandera para invertir 180° al cambiar de modo global */
  pendingReverse: boolean;
}

export interface BonusFruitState {
  active: boolean;
  x: number;
  z: number;
  timer: number;
  points: number;
  name: string;
}

export type GameEventType =
  | 'dot'
  | 'pellet'
  | 'ghostEaten'
  | 'fruitEaten'
  | 'lifeLost'
  | 'levelClear'
  | 'gameOver';

export interface GameEvent {
  type: GameEventType;
  x: number;
  z: number;
  points?: number;
  ghostName?: GhostName;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  highScore: number;
  lives: number;
  level: number;
  dotsRemaining: number;
  totalDots: number;
  frightenedRemaining: number;
  frightenedDuration: number;
  globalGhostMode: 'SCATTER' | 'CHASE';
  bannerMessage: string | null;
  bannerTone: 'info' | 'bonus' | 'danger';
  ghostCombo: number;
}

export interface LeaderboardEntry {
  id: string;
  player_name: string;
  score: number;
  level: number;
  created_at: string;
}

export const DIR_VECTORS: Record<Direction, GridPoint> = {
  UP: { x: 0, z: -1 },
  DOWN: { x: 0, z: 1 },
  LEFT: { x: -1, z: 0 },
  RIGHT: { x: 1, z: 0 },
  NONE: { x: 0, z: 0 },
};

export const OPPOSITE_DIR: Record<CardinalDirection, CardinalDirection> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
};

/** Orden clásico de prioridad de desempate en el arcade original de Pac-Man */
export const ARCADE_DIR_ORDER: readonly CardinalDirection[] = [
  'UP',
  'LEFT',
  'DOWN',
  'RIGHT',
];
