/**
 * Motor lógico puro de Pac-Man basado en cuadrícula 2D (28x31).
 * Desacoplado completamente de Three.js y React para máxima estabilidad,
 * ausencia de atascos en esquinas 3D y cobertura de pruebas unitarias.
 */

import {
  chooseGhostDirection,
  computeGhostTargetTile,
  getGlobalWaveMode,
} from './ghostAI';
import {
  BONUS_FRUIT_TILE,
  GHOST_HOUSE_CENTER,
  GHOST_HOUSE_EXIT,
  GHOST_SPAWNS,
  PACMAN_SPAWN,
  TUNNEL_ROW,
  countInitialCollectibles,
  createMazeGrid,
  isInTunnel,
  isWalkableForGhost,
  isWalkableForPacMan,
  wrapTunnelX,
  type TileType,
} from './maze';
import {
  DIR_VECTORS,
  OPPOSITE_DIR,
  type BonusFruitState,
  type CardinalDirection,
  type Direction,
  type GameEvent,
  type GamePhase,
  type GhostName,
  type GhostState,
  type HudSnapshot,
  type PacManState,
} from './types';

const FRUIT_TABLE: readonly { name: string; points: number }[] = [
  { name: 'Cereza', points: 100 },
  { name: 'Fresa', points: 300 },
  { name: 'Naranja', points: 500 },
  { name: 'Manzana', points: 700 },
  { name: 'Melón', points: 1000 },
  { name: 'Estrella', points: 2000 },
];

export const INITIAL_LIVES = 3;
export const DOT_POINTS = 10;
export const PELLET_POINTS = 50;
export const GHOST_CHAIN_BASE = 200;

export interface EngineOptions {
  rng?: () => number;
  initialHighScore?: number;
}

export class PacManEngine {
  public grid: TileType[][];
  public phase: GamePhase = 'title';
  public score = 0;
  public highScore = 0;
  public lives = INITIAL_LIVES;
  public level = 1;
  public totalDots = 0;
  public dotsRemaining = 0;
  public dotsEatenThisLevel = 0;

  public pacman: PacManState;
  public ghosts: Record<GhostName, GhostState>;
  public fruit: BonusFruitState;

  public globalGhostMode: 'SCATTER' | 'CHASE' = 'SCATTER';
  public waveElapsed = 0;
  public frightenedRemaining = 0;
  public frightenedDuration = 7.5;
  public ghostCombo = 0;

  /** Temporizadores de ritmo arcade (hitstop, reinicio tras perder vida, cambio de nivel) */
  public hitstopTimer = 0;
  public lifeLostTimer = 0;
  public levelClearTimer = 0;
  public readyTimer = 0;
  public bannerMessage: string | null = null;
  public bannerTone: 'info' | 'bonus' | 'danger' = 'info';
  public bannerTimer = 0;

  /** Instantánea congelada al terminar la partida */
  public finalScore = 0;
  public finalLevel = 1;

  private rng: () => number;
  private eventQueue: GameEvent[] = [];
  private firstFruitSpawned = false;
  private secondFruitSpawned = false;
  private returningToHouse = new Set<GhostName>();

  constructor(options: EngineOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.highScore = options.initialHighScore ?? 0;
    this.grid = createMazeGrid();
    const counts = countInitialCollectibles(this.grid);
    this.totalDots = counts.total;
    this.dotsRemaining = counts.total;
    this.pacman = this.createInitialPacMan();
    this.ghosts = this.createInitialGhosts(1);
    this.fruit = this.createInactiveFruit();
  }

  private createInitialPacMan(): PacManState {
    return {
      x: PACMAN_SPAWN.x,
      z: PACMAN_SPAWN.z,
      dir: 'LEFT',
      queuedDir: 'NONE',
      facing: 'LEFT',
      mouthPhase: 0.35,
      isMoving: true,
    };
  }

  private createInitialGhosts(level: number): Record<GhostName, GhostState> {
    const releaseFactor = Math.max(0.45, 1 - (level - 1) * 0.12);
    return {
      blinky: {
        name: 'blinky',
        x: GHOST_SPAWNS.blinky.x,
        z: GHOST_SPAWNS.blinky.z,
        dir: 'LEFT',
        mode: 'SCATTER',
        targetTile: { x: 25, z: 0 },
        lastDecisionTile: null,
        houseTimer: 0,
        exitingHouse: false,
        pendingReverse: false,
      },
      pinky: {
        name: 'pinky',
        x: GHOST_SPAWNS.pinky.x,
        z: GHOST_SPAWNS.pinky.z,
        dir: 'UP',
        mode: 'HOUSE',
        targetTile: { x: 2, z: 0 },
        lastDecisionTile: null,
        houseTimer: 2.0 * releaseFactor,
        exitingHouse: false,
        pendingReverse: false,
      },
      inky: {
        name: 'inky',
        x: GHOST_SPAWNS.inky.x,
        z: GHOST_SPAWNS.inky.z,
        dir: 'UP',
        mode: 'HOUSE',
        targetTile: { x: 27, z: 30 },
        lastDecisionTile: null,
        houseTimer: 5.5 * releaseFactor,
        exitingHouse: false,
        pendingReverse: false,
      },
      clyde: {
        name: 'clyde',
        x: GHOST_SPAWNS.clyde.x,
        z: GHOST_SPAWNS.clyde.z,
        dir: 'UP',
        mode: 'HOUSE',
        targetTile: { x: 0, z: 30 },
        lastDecisionTile: null,
        houseTimer: 9.0 * releaseFactor,
        exitingHouse: false,
        pendingReverse: false,
      },
    };
  }

  private createInactiveFruit(): BonusFruitState {
    const info = FRUIT_TABLE[Math.min(this.level - 1, FRUIT_TABLE.length - 1)];
    return {
      active: false,
      x: BONUS_FRUIT_TILE.x,
      z: BONUS_FRUIT_TILE.z,
      timer: 0,
      points: info.points,
      name: info.name,
    };
  }

  public setHighScore(score: number): void {
    if (score > this.highScore) {
      this.highScore = score;
    }
  }

  /** Inicia una nueva partida desde el nivel 1 */
  public startNewGame(): void {
    this.score = 0;
    this.lives = INITIAL_LIVES;
    this.level = 1;
    this.finalScore = 0;
    this.finalLevel = 1;
    this.loadLevel(1, true);
    this.phase = 'playing';
  }

  /** Prepara un nivel completo restaurando todos los puntos y posiciones */
  public loadLevel(levelNumber: number, isFreshGame = false): void {
    this.level = levelNumber;
    this.grid = createMazeGrid();
    const counts = countInitialCollectibles(this.grid);
    this.totalDots = counts.total;
    this.dotsRemaining = counts.total;
    this.dotsEatenThisLevel = 0;
    this.firstFruitSpawned = false;
    this.secondFruitSpawned = false;
    this.frightenedDuration = Math.max(2.5, 7.5 - (levelNumber - 1) * 0.85);
    this.resetPositions();
    this.waveElapsed = 0;
    this.globalGhostMode = 'SCATTER';
    this.levelClearTimer = 0;
    this.lifeLostTimer = 0;
    this.hitstopTimer = 0;
    this.readyTimer = isFreshGame ? 0 : 0.7;
    this.showBanner(`Nivel ${levelNumber} · ¡A jugar!`, 'info', 1.3);
  }

  /** Restaura posiciones de Pac-Man y los 4 fantasmas sin borrar los puntos ya comidos */
  public resetPositions(): void {
    this.pacman = this.createInitialPacMan();
    this.ghosts = this.createInitialGhosts(this.level);
    this.fruit = this.createInactiveFruit();
    this.frightenedRemaining = 0;
    this.ghostCombo = 0;
    this.returningToHouse.clear();
  }

  public setPaused(paused: boolean): void {
    if (this.phase === 'playing' && paused) {
      this.phase = 'paused';
    } else if (this.phase === 'paused' && !paused) {
      this.phase = 'playing';
    }
  }

  public returnToTitle(): void {
    this.loadLevel(1, true);
    this.phase = 'title';
    this.bannerMessage = null;
  }

  /** Registra una dirección en el buffer de giro del jugador */
  public queueDirection(dir: CardinalDirection): void {
    this.pacman.queuedDir = dir;
  }

  /** Extrae y limpia los eventos discretos generados en el último paso */
  public consumeEvents(): GameEvent[] {
    if (this.eventQueue.length === 0) return [];
    const copy = this.eventQueue.slice();
    this.eventQueue.length = 0;
    return copy;
  }

  private emitEvent(event: GameEvent): void {
    this.eventQueue.push(event);
  }

  private showBanner(
    msg: string,
    tone: 'info' | 'bonus' | 'danger',
    durationSec: number,
  ): void {
    this.bannerMessage = msg;
    this.bannerTone = tone;
    this.bannerTimer = durationSec;
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
    }
  }

  /** Velocidades en casillas/segundo escaladas por nivel */
  public getPacManSpeed(): number {
    const base = Math.min(8.2, 6.6 + (this.level - 1) * 0.25);
    return this.frightenedRemaining > 0 ? base * 1.06 : base;
  }

  public getGhostSpeed(ghost: GhostState): number {
    if (ghost.mode === 'EATEN') return 12.2;
    if (ghost.mode === 'HOUSE' || ghost.exitingHouse) return 3.6;
    const base = Math.min(7.8, 5.85 + (this.level - 1) * 0.28);
    if (isInTunnel(ghost.x, ghost.z)) return base * 0.56;
    if (ghost.mode === 'FRIGHTENED') return base * 0.62;
    // Pequeño impulso "Cruise Elroy" para Blinky cuando quedan pocos puntos
    if (ghost.name === 'blinky' && this.dotsRemaining <= 25) {
      return base * 1.07;
    }
    return base;
  }

  /**
   * Avanza la simulación lógica en `rawDt` segundos (con clamping <= 0.05s).
   */
  public step(rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerMessage = null;
      }
    }

    // Animación ambiente suave durante la pantalla de título
    if (this.phase === 'title') {
      this.pacman.mouthPhase = (this.pacman.mouthPhase + dt * 3.8) % 1;
      return;
    }

    if (this.phase !== 'playing') return;

    // Pausa breve por impacto (hitstop)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    // Temporizador de transición al perder una vida
    if (this.lifeLostTimer > 0) {
      this.lifeLostTimer -= dt;
      if (this.lifeLostTimer <= 0) {
        if (this.lives <= 0) {
          this.finalScore = this.score;
          this.finalLevel = this.level;
          this.phase = 'gameover';
          this.emitEvent({
            type: 'gameOver',
            x: this.pacman.x,
            z: this.pacman.z,
          });
        } else {
          this.resetPositions();
          this.readyTimer = 0.5;
          this.showBanner('¡Prepárate!', 'info', 1.1);
        }
      }
      return;
    }

    // Temporizador de celebración antes de pasar al siguiente nivel
    if (this.levelClearTimer > 0) {
      this.levelClearTimer -= dt;
      if (this.levelClearTimer <= 0) {
        this.loadLevel(this.level + 1, false);
      }
      return;
    }

    // Breve espera inicial antes de arrancar el movimiento
    if (this.readyTimer > 0) {
      this.readyTimer -= dt;
      return;
    }

    // Actualizar temporizadores de modo FRIGHTENED o de oleada SCATTER/CHASE
    this.updateGhostModes(dt);

    // Mover a Pac-Man con buffer de giro y recolección
    this.stepPacMan(dt);
    this.checkCollectibles();

    // Mover a los 4 fantasmas
    for (const name of ['blinky', 'pinky', 'inky', 'clyde'] as const) {
      this.stepGhost(this.ghosts[name], dt);
    }

    // Actualizar fruta de bonificación
    this.updateFruit(dt);

    // Detectar colisiones Pac-Man <-> Fantasmas
    this.checkGhostCollisions();
  }

  private updateGhostModes(dt: number): void {
    if (this.frightenedRemaining > 0) {
      this.frightenedRemaining = Math.max(0, this.frightenedRemaining - dt);
      if (this.frightenedRemaining === 0) {
        this.ghostCombo = 0;
        for (const ghost of Object.values(this.ghosts)) {
          if (ghost.mode === 'FRIGHTENED') {
            ghost.mode = this.globalGhostMode;
          }
        }
      }
      return;
    }

    // Avanzar cronograma de oleadas SCATTER / CHASE
    this.waveElapsed += dt;
    const nextWave = getGlobalWaveMode(this.waveElapsed, this.level);
    if (nextWave !== this.globalGhostMode) {
      this.globalGhostMode = nextWave;
      for (const ghost of Object.values(this.ghosts)) {
        if (ghost.mode === 'SCATTER' || ghost.mode === 'CHASE') {
          ghost.mode = nextWave;
          ghost.pendingReverse = true;
        }
      }
    }
  }

  private stepPacMan(dt: number): void {
    const p = this.pacman;
    const speed = this.getPacManSpeed();
    let remaining = speed * dt;

    // 1. Evaluar giro inmediato si es 180° o si Pac-Man está quieto
    if (p.queuedDir !== 'NONE') {
      const qVec = DIR_VECTORS[p.queuedDir];
      const isOpposite =
        p.dir !== 'NONE' && OPPOSITE_DIR[p.dir as CardinalDirection] === p.queuedDir;

      if (isOpposite) {
        p.dir = p.queuedDir;
        p.facing = p.queuedDir;
        p.queuedDir = 'NONE';
        p.isMoving = true;
      } else if (p.dir === 'NONE') {
        const cx = Math.round(p.x);
        const cz = Math.round(p.z);
        if (
          Math.abs(p.x - cx) < 0.25 &&
          Math.abs(p.z - cz) < 0.25 &&
          isWalkableForPacMan(this.grid, cx + qVec.x, cz + qVec.z)
        ) {
          p.x = cx;
          p.z = cz;
          p.dir = p.queuedDir;
          p.facing = p.queuedDir;
          p.queuedDir = 'NONE';
          p.isMoving = true;
        }
      }
    }

    if (p.dir === 'NONE') {
      p.isMoving = false;
      return;
    }

    // 2. Avanzar paso a paso respetando centros de casilla para el buffer de giro y paradas limpias
    let iterations = 0;
    while (remaining > 1e-6 && iterations < 4) {
      iterations++;
      const vec = DIR_VECTORS[p.dir];
      const horizontal = vec.x !== 0;

      // Mantener alineado el eje perpendicular al centro de la fila/columna
      if (horizontal) {
        p.z = Math.round(p.z);
      } else {
        p.x = Math.round(p.x);
      }

      const curPos = horizontal ? p.x : p.z;
      const moveSign = horizontal ? vec.x : vec.z;

      // Calcular el próximo centro de casilla entero en el sentido del movimiento
      let nextCenter: number;
      if (moveSign > 0) {
        nextCenter = Math.floor(curPos + 1e-5) + 1;
        if (Math.abs(curPos - Math.round(curPos)) < 1e-4) {
          nextCenter = Math.round(curPos);
        }
      } else {
        nextCenter = Math.ceil(curPos - 1e-5) - 1;
        if (Math.abs(curPos - Math.round(curPos)) < 1e-4) {
          nextCenter = Math.round(curPos);
        }
      }

      const distToCenter = Math.abs(nextCenter - curPos);

      // Si estamos ya en el centro o lo alcanzamos en este sub-paso
      if (distToCenter <= remaining + 1e-6) {
        // Avanzar exactamente hasta el centro
        if (horizontal) p.x = nextCenter;
        else p.z = nextCenter;
        remaining = Math.max(0, remaining - distToCenter);

        const tileX = Math.round(p.x);
        const tileZ = Math.round(p.z);

        // Intentar aplicar la dirección en buffer (giro limpio en intersección)
        if (p.queuedDir !== 'NONE' && p.queuedDir !== p.dir) {
          const qVec = DIR_VECTORS[p.queuedDir];
          if (isWalkableForPacMan(this.grid, tileX + qVec.x, tileZ + qVec.z)) {
            p.dir = p.queuedDir;
            p.facing = p.queuedDir;
            p.queuedDir = 'NONE';
            p.isMoving = true;
            continue;
          }
        }

        // Comprobar si la siguiente casilla en la dirección actual es pared
        if (!isWalkableForPacMan(this.grid, tileX + vec.x, tileZ + vec.z)) {
          p.isMoving = false;
          remaining = 0;
          break;
        }

        // Avanzar un paso mínimo más allá del centro para no quedar atrapados en el bucle
        const stepPast = Math.min(remaining, 0.5);
        p.x += vec.x * stepPast;
        p.z += vec.z * stepPast;
        remaining -= stepPast;
        p.isMoving = true;
      } else {
        // Aún no llegamos al centro de casilla: avanzar libremente
        p.x += vec.x * remaining;
        p.z += vec.z * remaining;
        remaining = 0;
        p.isMoving = true;
      }

      // Teletransporte limpio en túneles laterales (fila 14)
      if (Math.round(p.z) === TUNNEL_ROW) {
        p.x = wrapTunnelX(p.x);
      }
    }

    // Animar apertura de boca sincronizada a la velocidad real de desplazamiento
    if (p.isMoving) {
      p.mouthPhase = (p.mouthPhase + dt * speed * 0.72) % 1;
    } else {
      // Cerrar ligeramente la boca si se detiene contra un muro
      p.mouthPhase = 0.18;
    }
  }

  private checkCollectibles(): void {
    const tx = Math.round(this.pacman.x);
    const tz = Math.round(this.pacman.z);
    if (tz < 0 || tz >= this.grid.length || tx < 0 || tx >= this.grid[0].length) {
      return;
    }

    // Comprobar distancia al centro de la casilla para evitar comer prematuramente
    if (Math.hypot(this.pacman.x - tx, this.pacman.z - tz) > 0.42) return;

    const tile = this.grid[tz][tx];
    if (tile === '.') {
      this.grid[tz][tx] = ' ';
      this.dotsRemaining--;
      this.dotsEatenThisLevel++;
      this.addScore(DOT_POINTS);
      this.emitEvent({ type: 'dot', x: tx, z: tz, points: DOT_POINTS });
      this.checkFruitSpawn();
      this.checkLevelClear();
    } else if (tile === 'o') {
      this.grid[tz][tx] = ' ';
      this.dotsRemaining--;
      this.dotsEatenThisLevel++;
      this.addScore(PELLET_POINTS);
      this.activateFrightenedMode();
      this.emitEvent({ type: 'pellet', x: tx, z: tz, points: PELLET_POINTS });
      this.checkFruitSpawn();
      this.checkLevelClear();
    }
  }

  /** Activa el modo FRIGHTENED en todos los fantasmas activos */
  public activateFrightenedMode(): void {
    this.frightenedRemaining = this.frightenedDuration;
    this.ghostCombo = 0;
    for (const ghost of Object.values(this.ghosts)) {
      if (ghost.mode === 'SCATTER' || ghost.mode === 'CHASE') {
        ghost.mode = 'FRIGHTENED';
        ghost.pendingReverse = true;
      } else if (ghost.mode === 'FRIGHTENED') {
        ghost.pendingReverse = true;
      }
    }
  }

  private checkFruitSpawn(): void {
    if (!this.firstFruitSpawned && this.dotsEatenThisLevel >= 70) {
      this.firstFruitSpawned = true;
      this.spawnFruit();
    } else if (!this.secondFruitSpawned && this.dotsEatenThisLevel >= 170) {
      this.secondFruitSpawned = true;
      this.spawnFruit();
    }
  }

  private spawnFruit(): void {
    const info = FRUIT_TABLE[Math.min(this.level - 1, FRUIT_TABLE.length - 1)];
    this.fruit = {
      active: true,
      x: BONUS_FRUIT_TILE.x,
      z: BONUS_FRUIT_TILE.z,
      timer: 9.5,
      points: info.points,
      name: info.name,
    };
  }

  private updateFruit(dt: number): void {
    if (!this.fruit.active) return;
    this.fruit.timer -= dt;
    if (this.fruit.timer <= 0) {
      this.fruit.active = false;
      return;
    }
    const dist = Math.hypot(
      this.pacman.x - this.fruit.x,
      this.pacman.z - this.fruit.z,
    );
    if (dist < 0.65) {
      const pts = this.fruit.points;
      const fx = this.fruit.x;
      const fz = this.fruit.z;
      this.fruit.active = false;
      this.addScore(pts);
      this.showBanner(`+${pts} ${this.fruit.name}`, 'bonus', 1.4);
      this.emitEvent({ type: 'fruitEaten', x: fx, z: fz, points: pts });
    }
  }

  private checkLevelClear(): void {
    if (this.dotsRemaining <= 0) {
      this.levelClearTimer = 1.6;
      this.showBanner(`¡Nivel ${this.level} completado!`, 'bonus', 1.6);
      this.emitEvent({
        type: 'levelClear',
        x: this.pacman.x,
        z: this.pacman.z,
      });
    }
  }

  private stepGhost(ghost: GhostState, dt: number): void {
    const speed = this.getGhostSpeed(ghost);

    // 1. Fantasma comido descendiendo de nuevo al centro de la casa
    if (this.returningToHouse.has(ghost.name)) {
      const stepDist = speed * dt;
      const dx = GHOST_HOUSE_CENTER.x - ghost.x;
      const dz = GHOST_HOUSE_CENTER.z - ghost.z;
      const d = Math.hypot(dx, dz);
      if (d <= stepDist + 0.05) {
        ghost.x = GHOST_HOUSE_CENTER.x;
        ghost.z = GHOST_HOUSE_CENTER.z;
        this.returningToHouse.delete(ghost.name);
        ghost.mode = 'HOUSE';
        ghost.houseTimer = 0.6;
        ghost.exitingHouse = false;
        ghost.dir = 'UP';
        ghost.lastDecisionTile = null;
      } else {
        ghost.x += (dx / d) * stepDist;
        ghost.z += (dz / d) * stepDist;
        ghost.dir = Math.abs(dz) >= Math.abs(dx) ? 'DOWN' : dx > 0 ? 'RIGHT' : 'LEFT';
      }
      return;
    }

    // 2. Fantasma esperando dentro de la casa
    if (ghost.mode === 'HOUSE') {
      if (!ghost.exitingHouse) {
        ghost.houseTimer -= dt;
        // Pequeño vaivén vertical dentro de la casa
        ghost.z =
          GHOST_SPAWNS[ghost.name].z +
          Math.sin(this.waveElapsed * 6 + ghost.x) * 0.16;
        if (ghost.houseTimer <= 0) {
          ghost.exitingHouse = true;
        }
        return;
      }

      // Saliendo hacia la puerta (x = 13.5, luego subir a z = 11)
      const stepDist = speed * dt;
      if (Math.abs(ghost.x - GHOST_HOUSE_EXIT.x) > 0.06) {
        const sign = ghost.x < GHOST_HOUSE_EXIT.x ? 1 : -1;
        ghost.x += sign * Math.min(stepDist, Math.abs(ghost.x - GHOST_HOUSE_EXIT.x));
        ghost.dir = sign > 0 ? 'RIGHT' : 'LEFT';
        return;
      }
      ghost.x = GHOST_HOUSE_EXIT.x;
      if (ghost.z > GHOST_HOUSE_EXIT.z + 0.04) {
        ghost.z -= Math.min(stepDist, ghost.z - GHOST_HOUSE_EXIT.z);
        ghost.dir = 'UP';
        return;
      }
      // Ya está fuera de la puerta
      ghost.z = GHOST_HOUSE_EXIT.z;
      ghost.exitingHouse = false;
      ghost.mode =
        this.frightenedRemaining > 0 ? 'FRIGHTENED' : this.globalGhostMode;
      ghost.dir = 'LEFT';
      ghost.lastDecisionTile = null;
      return;
    }

    // 3. Inversión de 180° al cambiar de modo global (SCATTER <-> CHASE / FRIGHTENED)
    if (ghost.pendingReverse) {
      ghost.pendingReverse = false;
      const rev = OPPOSITE_DIR[ghost.dir];
      const cx = Math.round(ghost.x);
      const cz = Math.round(ghost.z);
      const rVec = DIR_VECTORS[rev];
      if (
        isWalkableForGhost(
          this.grid,
          cx + rVec.x,
          cz + rVec.z,
          ghost.mode === 'EATEN',
        )
      ) {
        ghost.dir = rev;
        ghost.lastDecisionTile = null;
      }
    }

    // 4. Si el fantasma fue comido y llega a la entrada de la casa, desciende al interior
    if (
      ghost.mode === 'EATEN' &&
      Math.hypot(ghost.x - GHOST_HOUSE_EXIT.x, ghost.z - GHOST_HOUSE_EXIT.z) < 0.6
    ) {
      this.returningToHouse.add(ghost.name);
      return;
    }

    // 5. Movimiento guiado por cuadrícula con evaluación en centros de casilla
    let remaining = speed * dt;
    let guard = 0;

    while (remaining > 1e-6 && guard < 4) {
      guard++;
      const vec = DIR_VECTORS[ghost.dir];
      const horizontal = vec.x !== 0;

      if (horizontal) {
        ghost.z = Math.round(ghost.z);
      } else {
        ghost.x = Math.round(ghost.x);
      }

      const curPos = horizontal ? ghost.x : ghost.z;
      const moveSign = horizontal ? vec.x : vec.z;

      let nextCenter: number;
      if (moveSign > 0) {
        nextCenter = Math.floor(curPos + 1e-5) + 1;
        if (Math.abs(curPos - Math.round(curPos)) < 1e-4) {
          nextCenter = Math.round(curPos);
        }
      } else {
        nextCenter = Math.ceil(curPos - 1e-5) - 1;
        if (Math.abs(curPos - Math.round(curPos)) < 1e-4) {
          nextCenter = Math.round(curPos);
        }
      }

      const distToCenter = Math.abs(nextCenter - curPos);

      if (distToCenter <= remaining + 1e-6) {
        if (horizontal) ghost.x = nextCenter;
        else ghost.z = nextCenter;
        remaining = Math.max(0, remaining - distToCenter);

        const tileX = Math.round(ghost.x);
        const tileZ = Math.round(ghost.z);

        // Decidir dirección si aún no lo hicimos en esta casilla
        const alreadyDecided =
          ghost.lastDecisionTile &&
          ghost.lastDecisionTile.x === tileX &&
          ghost.lastDecisionTile.z === tileZ;

        if (!alreadyDecided) {
          ghost.targetTile = computeGhostTargetTile(
            ghost,
            this.pacman,
            this.ghosts.blinky,
          );
          ghost.dir = chooseGhostDirection(
            this.grid,
            tileX,
            tileZ,
            ghost.dir,
            ghost.mode,
            ghost.targetTile,
            this.rng,
          );
          ghost.lastDecisionTile = { x: tileX, z: tileZ };
        }

        const chosenVec = DIR_VECTORS[ghost.dir];
        const stepPast = Math.min(remaining, 0.45);
        ghost.x += chosenVec.x * stepPast;
        ghost.z += chosenVec.z * stepPast;
        remaining -= stepPast;
      } else {
        ghost.x += vec.x * remaining;
        ghost.z += vec.z * remaining;
        remaining = 0;
      }

      // Teletransporte limpio en túnel lateral
      if (Math.round(ghost.z) === TUNNEL_ROW) {
        const wrapped = wrapTunnelX(ghost.x);
        if (wrapped !== ghost.x) {
          ghost.x = wrapped;
          ghost.lastDecisionTile = null;
        }
      }
    }
  }

  private checkGhostCollisions(): void {
    const px = this.pacman.x;
    const pz = this.pacman.z;

    for (const ghost of Object.values(this.ghosts)) {
      if (ghost.mode === 'HOUSE' || ghost.mode === 'EATEN') continue;

      const dist = Math.hypot(px - ghost.x, pz - ghost.z);
      if (dist < 0.62) {
        if (ghost.mode === 'FRIGHTENED') {
          // Comer fantasma en cadena: 200, 400, 800, 1600
          const points = GHOST_CHAIN_BASE * Math.pow(2, Math.min(this.ghostCombo, 3));
          this.ghostCombo++;
          this.addScore(points);
          ghost.mode = 'EATEN';
          ghost.lastDecisionTile = null;
          this.hitstopTimer = 0.065;
          this.showBanner(`+${points} pts`, 'bonus', 1.1);
          this.emitEvent({
            type: 'ghostEaten',
            x: ghost.x,
            z: ghost.z,
            points,
            ghostName: ghost.name,
          });
        } else {
          // Pac-Man es atrapado
          this.lives = Math.max(0, this.lives - 1);
          this.hitstopTimer = 0.08;
          this.lifeLostTimer = this.lives === 0 ? 0.65 : 1.15;
          this.showBanner(
            this.lives === 0 ? 'Fin de la partida' : '¡Atrapado!',
            'danger',
            1.1,
          );
          this.emitEvent({
            type: 'lifeLost',
            x: this.pacman.x,
            z: this.pacman.z,
          });
          return;
        }
      }
    }
  }

  /** Instantánea ligera para sincronizar el HUD en React */
  public getHudSnapshot(): HudSnapshot {
    return {
      phase: this.phase,
      score: Math.round(this.score),
      highScore: Math.round(this.highScore),
      lives: this.lives,
      level: this.level,
      dotsRemaining: this.dotsRemaining,
      totalDots: this.totalDots,
      frightenedRemaining: Number(this.frightenedRemaining.toFixed(1)),
      frightenedDuration: this.frightenedDuration,
      globalGhostMode: this.globalGhostMode,
      bannerMessage: this.bannerMessage,
      bannerTone: this.bannerTone,
      ghostCombo: this.ghostCombo,
    };
  }
}
