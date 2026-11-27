/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArcadeAudio } from './game/audio';
import { PacManEngine } from './game/engine';
import { PacManScene3D } from './game/scene3d';
import type {
  CameraMode,
  CardinalDirection,
  HudSnapshot,
  LeaderboardEntry,
} from './game/types';
import {
  fetchLeaderboard,
  submitLeaderboardScore,
} from './services/leaderboard';
import { TitleOverlay } from './components/TitleOverlay';
import { GameHud } from './components/GameHud';
import { GameOverModal, PauseModal } from './components/StatusModals';
import { LeaderboardModal } from './components/LeaderboardModal';

function hudChanged(a: HudSnapshot, b: HudSnapshot): boolean {
  return (
    a.phase !== b.phase ||
    a.score !== b.score ||
    a.highScore !== b.highScore ||
    a.lives !== b.lives ||
    a.level !== b.level ||
    a.dotsRemaining !== b.dotsRemaining ||
    a.frightenedRemaining !== b.frightenedRemaining ||
    a.bannerMessage !== b.bannerMessage ||
    a.bannerTone !== b.bannerTone
  );
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PacManEngine | null>(null);
  const sceneRef = useRef<PacManScene3D | null>(null);
  const audioRef = useRef<ArcadeAudio | null>(null);
  const lastHudRef = useRef<HudSnapshot | null>(null);
  const heldKeysRef = useRef<Set<string>>(new Set());
  const leaderboardOpenRef = useRef<boolean>(false);
  const pausedByLeaderboardRef = useRef<boolean>(false);

  // Inicializar motor lógico de forma síncrona una sola vez
  if (!engineRef.current) {
    engineRef.current = new PacManEngine();
  }
  if (!audioRef.current) {
    audioRef.current = new ArcadeAudio();
  }

  const [hud, setHud] = useState<HudSnapshot>(() =>
    engineRef.current!.getHudSnapshot(),
  );
  const [cameraMode, setCameraMode] = useState<CameraMode>('classic');
  const [muted, setMuted] = useState<boolean>(false);

  // Estado del modal de Top Global y envío de puntajes
  const [leaderboardOpen, setLeaderboardOpen] = useState<boolean>(false);
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [leaderboardSource, setLeaderboardSource] = useState<'supabase' | 'local'>('local');
  const [leaderboardWarning, setLeaderboardWarning] = useState<string | undefined>(undefined);
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(false);
  const [highlightEntryId, setHighlightEntryId] = useState<string | null>(null);

  // Estado del formulario de fin de partida
  const [submittingScore, setSubmittingScore] = useState<boolean>(false);
  const [submittedName, setSubmittedName] = useState<string | null>(null);
  const [submitFeedback, setSubmitFeedback] = useState<string | null>(null);

  const syncHudState = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = engine.getHudSnapshot();
    document.body.dataset.state = next.phase;
    if (!lastHudRef.current || hudChanged(lastHudRef.current, next)) {
      lastHudRef.current = next;
      setHud(next);
    }
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    const res = await fetchLeaderboard(15);
    setLeaderboardEntries(res.entries);
    setLeaderboardSource(res.source);
    setLeaderboardWarning(res.warning);
    setLeaderboardLoading(false);

    if (res.entries.length > 0 && engineRef.current) {
      engineRef.current.setHighScore(res.entries[0].score);
      syncHudState();
    }
  }, [syncHudState]);

  const handleStartGame = useCallback(() => {
    const engine = engineRef.current;
    const audio = audioRef.current;
    if (!engine) return;

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    heldKeysRef.current.clear();
    setSubmittedName(null);
    setSubmitFeedback(null);
    setHighlightEntryId(null);
    setLeaderboardOpen(false);
    leaderboardOpenRef.current = false;
    pausedByLeaderboardRef.current = false;

    engine.startNewGame();
    document.body.dataset.state = 'playing';
    syncHudState();

    audio?.unlock();
    audio?.playStartFanfare();
  }, [syncHudState]);

  const handleToggleCamera = useCallback((nextMode?: CameraMode) => {
    setCameraMode((prev) => {
      const target = nextMode ?? (prev === 'classic' ? 'thirdPerson' : 'classic');
      sceneRef.current?.setCameraMode(target);
      return target;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const nextMuted = audio.toggleMute();
    setMuted(nextMuted);
  }, []);

  const handlePause = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    heldKeysRef.current.clear();
    engine.setPaused(true);
    syncHudState();
  }, [syncHudState]);

  const handleResume = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    heldKeysRef.current.clear();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engine.setPaused(false);
    syncHudState();
  }, [syncHudState]);

  const handleReturnToTitle = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    heldKeysRef.current.clear();
    setSubmittedName(null);
    setSubmitFeedback(null);
    engine.returnToTitle();
    syncHudState();
  }, [syncHudState]);

  const handleOpenLeaderboard = useCallback(() => {
    const engine = engineRef.current;
    if (engine && engine.phase === 'playing') {
      engine.setPaused(true);
      pausedByLeaderboardRef.current = true;
      syncHudState();
    } else {
      pausedByLeaderboardRef.current = false;
    }
    leaderboardOpenRef.current = true;
    setLeaderboardOpen(true);
    void refreshLeaderboard();
  }, [refreshLeaderboard, syncHudState]);

  const handleCloseLeaderboard = useCallback(() => {
    leaderboardOpenRef.current = false;
    setLeaderboardOpen(false);
    if (pausedByLeaderboardRef.current && engineRef.current?.phase === 'paused') {
      pausedByLeaderboardRef.current = false;
      engineRef.current.setPaused(false);
      syncHudState();
    }
  }, [syncHudState]);

  const handleSubmitScore = useCallback(
    async (nickname: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      setSubmittingScore(true);
      const result = await submitLeaderboardScore(
        nickname,
        engine.finalScore,
        engine.finalLevel,
      );
      setSubmittingScore(false);

      if (result.ok && result.entry) {
        setSubmittedName(result.entry.player_name);
        setHighlightEntryId(result.entry.id);
        setLeaderboardEntries(result.leaderboard.entries);
        setLeaderboardSource(result.leaderboard.source);
        setLeaderboardWarning(result.leaderboard.warning);
        setSubmitFeedback(
          result.leaderboard.source === 'supabase'
            ? 'Sincronizado en Supabase.'
            : 'Guardado en el ranking local.',
        );
        if (result.leaderboard.entries.length > 0) {
          engine.setHighScore(result.leaderboard.entries[0].score);
          syncHudState();
        }
      }
    },
    [syncHudState],
  );

  const handleDirectionInput = useCallback((screenDir: CardinalDirection) => {
    const engine = engineRef.current;
    const scene = sceneRef.current;
    if (!engine || engine.phase !== 'playing') return;
    const mapped = scene
      ? scene.mapScreenInputToGridDirection(screenDir)
      : screenDir;
    engine.queueDirection(mapped);
  }, []);

  // Montar la escena Three.js una única vez fuera de las actualizaciones de React
  useEffect(() => {
    const mount = canvasMountRef.current;
    const engine = engineRef.current;
    const audio = audioRef.current;
    if (!mount || !engine) return;

    // Cargar ranking inicial y comprobar ?autostart=1
    void refreshLeaderboard();
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewGame();
    }
    document.body.dataset.state = engine.phase;
    lastHudRef.current = engine.getHudSnapshot();
    setHud(lastHudRef.current);

    const scene = new PacManScene3D(mount, engine, (dt) => {
      engine.step(dt);
      const events = engine.consumeEvents();
      if (events.length > 0) {
        scene.handleGameEvents(events);
        for (const ev of events) {
          switch (ev.type) {
            case 'dot':
              audio?.playDot();
              break;
            case 'pellet':
              audio?.playPowerPellet();
              break;
            case 'ghostEaten':
              audio?.playGhostEaten(engine.ghostCombo);
              break;
            case 'fruitEaten':
              audio?.playFruit();
              break;
            case 'lifeLost':
              audio?.playLifeLost();
              break;
            case 'levelClear':
              audio?.playStartFanfare();
              break;
          }
        }
      }
      syncHudState();
    });

    sceneRef.current = scene;

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [refreshLeaderboard, syncHudState]);

  // Gestión unificada de teclado y liberación de teclas al perder foco
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // No interceptar teclas mientras el usuario escribe en el formulario de apodo
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const engine = engineRef.current;
      if (!engine) return;

      // Cerrar modal de ranking con Escape
      if (e.code === 'Escape' && leaderboardOpenRef.current) {
        e.preventDefault();
        handleCloseLeaderboard();
        return;
      }

      if (leaderboardOpenRef.current) return;

      // Pantalla de título: Enter o Espacio inician el juego
      if (engine.phase === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStartGame();
        }
        return;
      }

      // Pantalla de pausa: Escape o P reanudan
      if (engine.phase === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          handleResume();
        } else if (e.code === 'KeyR') {
          e.preventDefault();
          handleStartGame();
        }
        return;
      }

      if (engine.phase !== 'playing') return;

      // Controles de movimiento con buffer de giro
      const dirMap: Record<string, CardinalDirection> = {
        ArrowUp: 'UP',
        KeyW: 'UP',
        ArrowDown: 'DOWN',
        KeyS: 'DOWN',
        ArrowLeft: 'LEFT',
        KeyA: 'LEFT',
        ArrowRight: 'RIGHT',
        KeyD: 'RIGHT',
      };

      const mappedScreenDir = dirMap[e.code];
      if (mappedScreenDir) {
        e.preventDefault();
        heldKeysRef.current.add(e.code);
        audioRef.current?.unlock();
        handleDirectionInput(mappedScreenDir);
        return;
      }

      // Acciones de un solo disparo (ignorar repetición de tecla)
      if (e.repeat) return;

      if (e.code === 'KeyC') {
        e.preventDefault();
        handleToggleCamera();
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        e.preventDefault();
        handlePause();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        handleStartGame();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      heldKeysRef.current.delete(e.code);
    };

    const clearHeldInputs = () => {
      heldKeysRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeldInputs);
    document.addEventListener('visibilitychange', clearHeldInputs);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeldInputs);
      document.removeEventListener('visibilitychange', clearHeldInputs);
    };
  }, [
    handleCloseLeaderboard,
    handleDirectionInput,
    handlePause,
    handleResume,
    handleStartGame,
    handleToggleCamera,
    handleToggleMute,
  ]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#060814]">
      {/* Contenedor aislado para el canvas WebGL de Three.js */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {/* Pantalla de título sobre el recorrido orbital 3D */}
      {hud.phase === 'title' && (
        <TitleOverlay
          highScore={hud.highScore}
          onStart={handleStartGame}
          onOpenLeaderboard={handleOpenLeaderboard}
        />
      )}

      {/* HUD limpio durante partida activa (o en pausa) */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <GameHud
          hud={hud}
          cameraMode={cameraMode}
          muted={muted}
          onCameraChange={handleToggleCamera}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onRestart={handleStartGame}
          onOpenLeaderboard={handleOpenLeaderboard}
          onTouchDirection={handleDirectionInput}
        />
      )}

      {/* Modal de pausa */}
      {hud.phase === 'paused' && !leaderboardOpen && (
        <PauseModal
          score={hud.score}
          level={hud.level}
          onResume={handleResume}
          onRestart={handleStartGame}
          onReturnToTitle={handleReturnToTitle}
        />
      )}

      {/* Modal de Fin de Partida con envío de apodo al Top Global */}
      {hud.phase === 'gameover' && !leaderboardOpen && (
        <GameOverModal
          finalScore={engineRef.current?.finalScore ?? hud.score}
          finalLevel={engineRef.current?.finalLevel ?? hud.level}
          highScore={hud.highScore}
          submitting={submittingScore}
          submittedName={submittedName}
          submitFeedback={submitFeedback}
          onSubmitScore={handleSubmitScore}
          onOpenLeaderboard={handleOpenLeaderboard}
          onPlayAgain={handleStartGame}
          onReturnToTitle={handleReturnToTitle}
        />
      )}

      {/* Modal de Top Global + Script SQL Supabase */}
      <LeaderboardModal
        open={leaderboardOpen}
        entries={leaderboardEntries}
        source={leaderboardSource}
        warning={leaderboardWarning}
        loading={leaderboardLoading}
        highlightId={highlightEntryId}
        onRefresh={refreshLeaderboard}
        onClose={handleCloseLeaderboard}
      />
    </div>
  );
}
