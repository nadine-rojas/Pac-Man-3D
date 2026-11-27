/**
 * Modales enfocados de Pausa y Fin de Partida (Game Over)
 * con envío validado de apodo (2 a 15 caracteres) al ranking global de Supabase.
 */

import { useState, type FormEvent } from 'react';
import { validatePlayerNickname } from '../services/leaderboard';

interface PauseModalProps {
  score: number;
  level: number;
  onResume: () => void;
  onRestart: () => void;
  onReturnToTitle: () => void;
}

export function PauseModal({
  score,
  level,
  onResume,
  onRestart,
  onReturnToTitle,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#040612]/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-modal-title"
    >
      <div className="w-full max-w-sm bg-[#0b1128] border border-indigo-400/35 rounded-2xl p-6 shadow-[0_24px_60px_rgba(2,4,14,0.85)]">
        <h2
          id="pause-modal-title"
          className="font-display text-2xl font-bold tracking-wide text-white text-center mb-1"
        >
          Juego en pausa
        </h2>
        <p className="text-xs text-slate-400 text-center mb-5">
          Puntaje actual: <span className="font-mono-num text-amber-300 font-semibold">{score.toLocaleString('es-ES')}</span> · Nivel{' '}
          <span className="font-mono-num text-cyan-300 font-semibold">{level}</span>
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 px-4 font-display font-bold tracking-wider uppercase text-sm text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors cursor-pointer"
          >
            Reanudar
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 px-4 text-sm font-semibold text-indigo-100 bg-[#141d42] hover:bg-[#1c2859] border border-indigo-400/30 rounded-xl transition-colors cursor-pointer"
          >
            Reiniciar partida
          </button>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="w-full py-2.5 px-4 text-sm font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            Menú principal
          </button>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  finalScore: number;
  finalLevel: number;
  highScore: number;
  submitting: boolean;
  submittedName: string | null;
  submitFeedback: string | null;
  onSubmitScore: (nickname: string) => Promise<void>;
  onOpenLeaderboard: () => void;
  onPlayAgain: () => void;
  onReturnToTitle: () => void;
}

export function GameOverModal({
  finalScore,
  finalLevel,
  highScore,
  submitting,
  submittedName,
  submitFeedback,
  onSubmitScore,
  onOpenLeaderboard,
  onPlayAgain,
  onReturnToTitle,
}: GameOverModalProps) {
  const [nickname, setNickname] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const check = validatePlayerNickname(nickname);
    if (!check.valid) {
      setValidationError(check.error ?? 'Apodo inválido.');
      return;
    }
    setValidationError(null);
    await onSubmitScore(check.sanitized);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#040612]/82"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-modal-title"
    >
      <div className="w-full max-w-md bg-[#0b1128] border border-indigo-400/35 rounded-2xl p-6 sm:p-7 shadow-[0_24px_60px_rgba(2,4,14,0.9)]">
        <h2
          id="gameover-modal-title"
          className="font-display text-3xl font-bold tracking-wide text-white text-center mb-1"
        >
          Fin de la partida
        </h2>
        <p className="text-sm text-slate-400 text-center mb-6">
          Registra tu apodo para aparecer en el Top Global.
        </p>

        {/* Resumen congelado de estadísticas */}
        <div className="grid grid-cols-3 gap-3 mb-6 py-3.5 px-3 bg-[#070b1c] border border-indigo-500/20 rounded-xl text-center">
          <div>
            <div className="text-[10px] font-semibold tracking-[0.14em] text-slate-400 uppercase mb-1">
              Puntaje
            </div>
            <div className="font-mono-num text-xl font-bold text-amber-300">
              {finalScore.toLocaleString('es-ES')}
            </div>
          </div>
          <div className="border-x border-indigo-500/20">
            <div className="text-[10px] font-semibold tracking-[0.14em] text-slate-400 uppercase mb-1">
              Nivel
            </div>
            <div className="font-mono-num text-xl font-bold text-cyan-300">
              {finalLevel}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold tracking-[0.14em] text-slate-400 uppercase mb-1">
              Récord
            </div>
            <div className="font-mono-num text-xl font-bold text-slate-100">
              {Math.max(highScore, finalScore).toLocaleString('es-ES')}
            </div>
          </div>
        </div>

        {/* Formulario de envío al ranking global */}
        {!submittedName ? (
          <form onSubmit={handleSubmit} className="mb-5" noValidate>
            <label
              htmlFor="player-nickname-input"
              className="block text-xs font-semibold text-indigo-200 mb-1.5"
            >
              Tu apodo (2 a 15 caracteres)
            </label>
            <div className="flex gap-2">
              <input
                id="player-nickname-input"
                type="text"
                value={nickname}
                onChange={(e) => {
                  setNickname(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                maxLength={15}
                placeholder="Ej. ALEX_3D"
                autoComplete="off"
                className="flex-1 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 bg-[#070b1c] border border-indigo-400/35 focus:border-amber-400 focus:outline-none rounded-xl"
              />
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {submitting ? 'Enviando...' : 'Guardar'}
              </button>
            </div>
            {validationError && (
              <p role="alert" className="mt-2 text-xs text-rose-400">
                {validationError}
              </p>
            )}
          </form>
        ) : (
          <div className="mb-5 px-4 py-3 bg-emerald-950/55 border border-emerald-500/35 rounded-xl text-sm text-emerald-200">
            Puntaje guardado como <span className="font-semibold text-white">{submittedName}</span>.{' '}
            {submitFeedback ?? ''}
          </div>
        )}

        {/* Acciones principales */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="w-full py-3 px-4 font-display font-bold tracking-wider uppercase text-sm text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors cursor-pointer"
          >
            Jugar de nuevo
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="py-2.5 px-3 text-sm font-semibold text-indigo-100 bg-[#141d42] hover:bg-[#1c2859] border border-indigo-400/30 rounded-xl transition-colors cursor-pointer"
            >
              Ver Top Global
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="py-2.5 px-3 text-sm font-medium text-slate-300 hover:text-white bg-[#0d1430] hover:bg-[#151e44] border border-slate-700/60 rounded-xl transition-colors cursor-pointer"
            >
              Menú principal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
