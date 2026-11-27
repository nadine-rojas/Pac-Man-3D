/**
 * Modal de Tabla de Clasificación Global (Supabase + respaldo localStorage)
 * con pestaña dedicada para copiar el script SQL de creación de `pacman_leaderboard` con RLS.
 */

import { useState } from 'react';
import type { LeaderboardEntry } from '../game/types';
import { SUPABASE_SQL_SCRIPT } from '../services/leaderboard';

interface LeaderboardModalProps {
  open: boolean;
  entries: LeaderboardEntry[];
  source: 'supabase' | 'local';
  warning?: string;
  loading: boolean;
  highlightId?: string | null;
  onRefresh: () => void;
  onClose: () => void;
}

function formatDate(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

export function LeaderboardModal({
  open,
  entries,
  source,
  warning,
  loading,
  highlightId,
  onRefresh,
  onClose,
}: LeaderboardModalProps) {
  const [activeTab, setActiveTab] = useState<'ranking' | 'sql'>('ranking');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SQL_SCRIPT);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback para entornos sin API de portapapeles
      const area = document.createElement('textarea');
      area.value = SUPABASE_SQL_SCRIPT;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#040612]/84"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#0b1128] border border-indigo-400/35 rounded-2xl shadow-[0_24px_64px_rgba(2,4,14,0.92)] overflow-hidden">
        {/* Cabecera */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-indigo-400/20">
          <div>
            <h2
              id="leaderboard-modal-title"
              className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white"
            >
              Top Global · Pac-Man 3D
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {source === 'supabase'
                ? 'Conectado a Supabase · Tabla pacman_leaderboard'
                : 'Modo local (localStorage) · Configura Supabase para ranking compartido'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar tabla de clasificación"
            className="w-9 h-9 flex items-center justify-center text-slate-300 hover:text-white bg-[#141d42] hover:bg-[#1f2c61] rounded-xl transition-colors cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Navegación por pestañas */}
        <div className="flex items-center justify-between gap-3 px-6 py-3 border-b border-indigo-400/15 bg-[#080d20]">
          <div className="flex items-center gap-1 p-1 bg-[#0f1736] rounded-lg" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ranking'}
              onClick={() => setActiveTab('ranking')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'ranking'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Clasificación
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'sql'}
              onClick={() => setActiveTab('sql')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'sql'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Script SQL Supabase
            </button>
          </div>

          {activeTab === 'ranking' && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:text-white bg-[#141d42] hover:bg-[#1e2a5c] border border-indigo-400/25 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Actualizando...' : 'Actualizar'}
            </button>
          )}
        </div>

        {/* Contenido scrollable */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {activeTab === 'ranking' ? (
            <>
              {warning && (
                <p className="mb-3 text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2">
                  {warning}
                </p>
              )}

              {entries.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">
                  Aún no hay puntajes registrados. Completa una partida para estrenar el ranking.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-indigo-400/20 text-[11px] font-semibold tracking-wider uppercase text-slate-400">
                        <th className="py-2.5 pr-3 w-12">Pos.</th>
                        <th className="py-2.5 px-3">Jugador</th>
                        <th className="py-2.5 px-3 text-right">Puntaje</th>
                        <th className="py-2.5 px-3 text-right">Nivel</th>
                        <th className="py-2.5 pl-3 text-right hidden sm:table-cell">Fecha</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-indigo-400/12 text-sm">
                      {entries.map((entry, idx) => {
                        const isHighlighted = highlightId === entry.id;
                        const rankColor =
                          idx === 0
                            ? 'text-amber-300 font-bold'
                            : idx === 1
                              ? 'text-slate-200 font-bold'
                              : idx === 2
                                ? 'text-orange-300 font-bold'
                                : 'text-slate-400';

                        return (
                          <tr
                            key={entry.id}
                            className={
                              isHighlighted
                                ? 'bg-indigo-500/22 text-white'
                                : 'hover:bg-indigo-500/8'
                            }
                          >
                            <td className={`py-2.5 pr-3 font-mono-num ${rankColor}`}>
                              #{idx + 1}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-100">
                              {entry.player_name}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num font-bold text-amber-300">
                              {entry.score.toLocaleString('es-ES')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-cyan-300">
                              Nv. {entry.level}
                            </td>
                            <td className="py-2.5 pl-3 text-right text-xs text-slate-400 hidden sm:table-cell">
                              {formatDate(entry.created_at)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-4">
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Ejecuta este SQL en el <strong>SQL Editor</strong> de tu proyecto Supabase y define{' '}
                  <code className="text-amber-300">SUPABASE_URL</code> y{' '}
                  <code className="text-amber-300">SUPABASE_ANON_KEY</code> en{' '}
                  <code className="text-cyan-300">src/services/leaderboard.ts</code> (o como variables{' '}
                  <code className="text-cyan-300">VITE_SUPABASE_*</code>).
                </p>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? '¡Copiado!' : 'Copiar SQL'}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono-num text-indigo-100 bg-[#060917] border border-indigo-400/25 rounded-xl overflow-x-auto leading-relaxed">
                <code>{SUPABASE_SQL_SCRIPT}</code>
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
