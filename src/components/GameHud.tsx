/**
 * HUD perimetral mínimo y coherente con el mundo arcade 3D.
 * Mantiene >= 85% del tablero libre, sin `backdrop-filter` sobre el canvas WebGL,
 * con numeración tabular, íconos SVG de vidas, selector de cámara y controles táctiles en móvil.
 */

import type { CameraMode, CardinalDirection, HudSnapshot } from '../game/types';
import { INITIAL_LIVES } from '../game/engine';

interface GameHudProps {
  hud: HudSnapshot;
  cameraMode: CameraMode;
  muted: boolean;
  onCameraChange: (mode: CameraMode) => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  onOpenLeaderboard: () => void;
  onTouchDirection: (dir: CardinalDirection) => void;
}

/** Ícono SVG de Pac-Man para los indicadores discretos de vidas */
function LifeIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6 shrink-0"
      aria-hidden="true"
    >
      {active ? (
        <>
          <path
            d="M 12 12 L 20.5 6.8 A 10 10 0 1 0 20.5 17.2 Z"
            fill="#facc15"
            stroke="#090d1f"
            strokeWidth="1.6"
          />
          <circle cx="13.2" cy="7.3" r="1.4" fill="#090d1f" />
        </>
      ) : (
        <circle
          cx="12"
          cy="12"
          r="8.8"
          fill="#0a0f24"
          fillOpacity="0.6"
          stroke="#334155"
          strokeWidth="1.5"
          strokeDasharray="3 2.5"
        />
      )}
    </svg>
  );
}

export function GameHud({
  hud,
  cameraMode,
  muted,
  onCameraChange,
  onToggleMute,
  onPause,
  onRestart,
  onOpenLeaderboard,
  onTouchDirection,
}: GameHudProps) {
  const frightenedPct =
    hud.frightenedDuration > 0
      ? Math.max(0, Math.min(100, (hud.frightenedRemaining / hud.frightenedDuration) * 100))
      : 0;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none flex flex-col justify-between p-3 sm:p-5">
      {/* Fila superior: marcador compacto a la izquierda + selector de cámara y utilidades a la derecha */}
      <div className="flex items-start justify-between gap-3">
        {/* Clúster superior izquierdo: Puntaje, Récord, Nivel */}
        <section
          aria-label="Marcador de partida"
          className="bg-[#090e24]/88 border border-indigo-400/25 rounded-xl px-4 py-2.5 shadow-[0_6px_18px_rgba(2,4,14,0.65)]"
        >
          <div className="flex items-end gap-5 sm:gap-6">
            <div>
              <div className="text-[10px] font-semibold tracking-[0.16em] text-indigo-300/80 uppercase leading-none mb-1">
                Puntaje
              </div>
              <div
                data-testid="hud-score"
                className="font-mono-num text-2xl sm:text-3xl font-bold text-amber-300 leading-none hud-text-stroke"
              >
                {hud.score.toLocaleString('es-ES')}
              </div>
            </div>

            <div className="hidden sm:block border-l border-indigo-400/20 pl-5">
              <div className="text-[10px] font-semibold tracking-[0.16em] text-slate-400 uppercase leading-none mb-1">
                Récord
              </div>
              <div
                data-testid="hud-highscore"
                className="font-mono-num text-lg font-bold text-slate-100 leading-none"
              >
                {hud.highScore.toLocaleString('es-ES')}
              </div>
            </div>

            <div className="border-l border-indigo-400/20 pl-4 sm:pl-5">
              <div className="text-[10px] font-semibold tracking-[0.16em] text-slate-400 uppercase leading-none mb-1">
                Nivel
              </div>
              <div
                data-testid="hud-level"
                className="font-mono-num text-lg sm:text-xl font-bold text-cyan-300 leading-none"
              >
                {hud.level}
              </div>
            </div>
          </div>
        </section>

        {/* Clúster superior derecho: Selector de cámara + Top Global + botones de utilidad */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
          {/* Selector segmentado de cámara */}
          <div
            role="group"
            aria-label="Selector de cámara 3D"
            className="flex items-center p-1 bg-[#090e24]/92 border border-indigo-400/25 rounded-xl shadow-[0_6px_18px_rgba(2,4,14,0.65)]"
          >
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onCameraChange('classic');
              }}
              aria-pressed={cameraMode === 'classic'}
              className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cameraMode === 'classic'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Clásica 3D
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onCameraChange('thirdPerson');
              }}
              aria-pressed={cameraMode === 'thirdPerson'}
              className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cameraMode === 'thirdPerson'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Dinámica 3P
            </button>
          </div>

          {/* Botón Top Global */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenLeaderboard();
            }}
            className="px-3 py-2 text-xs font-semibold text-amber-200 bg-[#090e24]/92 hover:bg-[#151e44] border border-amber-400/30 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Top Global
          </button>

          {/* Utilidades compactas: Sonido, Pausa, Reiniciar */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label={muted ? 'Activar sonido (M)' : 'Silenciar sonido (M)'}
              title={muted ? 'Activar sonido (M)' : 'Silenciar sonido (M)'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-9 h-9 flex items-center justify-center bg-[#090e24]/92 hover:bg-[#151e44] border border-indigo-400/25 rounded-xl text-slate-200 transition-colors cursor-pointer"
            >
              {muted ? (
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <line x1="22" y1="9" x2="16" y2="15" />
                  <line x1="16" y1="9" x2="22" y2="15" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pausar juego (P)"
              title="Pausar juego (P)"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-9 h-9 flex items-center justify-center bg-[#090e24]/92 hover:bg-[#151e44] border border-indigo-400/25 rounded-xl text-slate-200 transition-colors cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Reiniciar partida (R)"
              title="Reiniciar partida (R)"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="w-9 h-9 flex items-center justify-center bg-[#090e24]/92 hover:bg-[#151e44] border border-indigo-400/25 rounded-xl text-slate-200 transition-colors cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Aviso breve flotante arriba del centro (no bloquea el centro del laberinto) */}
      {hud.bannerMessage && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
          <div
            className={`px-4 py-1.5 rounded-lg text-sm font-display font-bold tracking-wider uppercase shadow-[0_6px_16px_rgba(2,4,14,0.75)] ${
              hud.bannerTone === 'bonus'
                ? 'bg-amber-400 text-slate-950'
                : hud.bannerTone === 'danger'
                  ? 'bg-rose-600 text-white'
                  : 'bg-[#0c1330]/95 text-indigo-100 border border-indigo-400/40'
            }`}
          >
            {hud.bannerMessage}
          </div>
        </div>
      )}

      {/* Fila inferior: Vidas + barra de Power Pellet a la izquierda; cruceta táctil solo en pantallas pequeñas */}
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          {/* Barra de cuenta atrás cuando los fantasmas están asustados */}
          {hud.frightenedRemaining > 0 && (
            <div className="bg-[#090e24]/90 border border-cyan-400/40 rounded-xl px-3.5 py-2 w-56 shadow-[0_6px_18px_rgba(2,4,14,0.65)]">
              <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider uppercase text-cyan-300 mb-1.5">
                <span>Fantasmas vulnerables</span>
                <span className="font-mono-num">{hud.frightenedRemaining.toFixed(1)}s</span>
              </div>
              <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-[width] duration-100"
                  style={{ width: `${frightenedPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Vidas y progreso de puntos restantes */}
          <section
            aria-label="Vidas restantes"
            className="flex items-center gap-4 bg-[#090e24]/88 border border-indigo-400/25 rounded-xl px-3.5 py-2 shadow-[0_6px_18px_rgba(2,4,14,0.65)]"
          >
            <div className="flex items-center gap-1.5" data-testid="hud-lives">
              {Array.from({ length: INITIAL_LIVES }).map((_, i) => (
                <LifeIcon key={i} active={i < hud.lives} />
              ))}
            </div>
            <div className="border-l border-indigo-400/20 pl-3 text-xs text-slate-300 font-mono-num">
              {hud.dotsRemaining}/{hud.totalDots} pts
            </div>
          </section>
        </div>

        {/* Cruceta táctil para dispositivos móviles/tablets */}
        <div
          className="md:hidden pointer-events-auto grid grid-cols-3 gap-1.5 p-2 bg-[#090e24]/88 border border-indigo-400/25 rounded-2xl"
          aria-label="Controles táctiles"
        >
          <div />
          <button
            type="button"
            aria-label="Mover arriba"
            onPointerDown={() => onTouchDirection('UP')}
            className="w-11 h-11 flex items-center justify-center bg-[#17214a] active:bg-amber-400 active:text-slate-950 rounded-xl text-white font-bold"
          >
            ▲
          </button>
          <div />
          <button
            type="button"
            aria-label="Mover izquierda"
            onPointerDown={() => onTouchDirection('LEFT')}
            className="w-11 h-11 flex items-center justify-center bg-[#17214a] active:bg-amber-400 active:text-slate-950 rounded-xl text-white font-bold"
          >
            ◀
          </button>
          <button
            type="button"
            aria-label="Mover abajo"
            onPointerDown={() => onTouchDirection('DOWN')}
            className="w-11 h-11 flex items-center justify-center bg-[#17214a] active:bg-amber-400 active:text-slate-950 rounded-xl text-white font-bold"
          >
            ▼
          </button>
          <button
            type="button"
            aria-label="Mover derecha"
            onPointerDown={() => onTouchDirection('RIGHT')}
            className="w-11 h-11 flex items-center justify-center bg-[#17214a] active:bg-amber-400 active:text-slate-950 rounded-xl text-white font-bold"
          >
            ▶
          </button>
        </div>
      </div>
    </div>
  );
}
