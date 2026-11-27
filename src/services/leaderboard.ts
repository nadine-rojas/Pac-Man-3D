/**
 * Servicio de tabla de clasificación global con Supabase (`@supabase/supabase-js`)
 * y respaldo automático en `localStorage` cuando aún no se han configurado
 * las credenciales de proyecto.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { LeaderboardEntry } from '../game/types';

// ============================================================================
// CONFIGURACIÓN DE SUPABASE
// Reemplaza estos valores o define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
// en tu entorno para activar la sincronización global en tiempo real.
// ============================================================================
export const SUPABASE_URL: string =
  import.meta.env?.VITE_SUPABASE_URL || 'TU_SUPABASE_URL_AQUI';
export const SUPABASE_ANON_KEY: string =
  import.meta.env?.VITE_SUPABASE_ANON_KEY || 'TU_SUPABASE_ANON_KEY_AQUI';

export const LEADERBOARD_TABLE = 'pacman_leaderboard';
const LOCAL_STORAGE_KEY = 'pacman_3d_arcade_leaderboard_v1';

/** Script SQL listo para copiar y ejecutar en el SQL Editor de Supabase */
export const SUPABASE_SQL_SCRIPT = `-- Tabla de clasificación global para Pac-Man 3D Arcade
create table if not exists public.pacman_leaderboard (
  id uuid primary key default gen_random_uuid(),
  player_name text not null check (char_length(trim(player_name)) between 2 and 15),
  score integer not null check (score >= 0 and score <= 9999999),
  level integer not null default 1 check (level >= 1 and level <= 256),
  created_at timestamptz not null default now()
);

-- Índice para consultar rápidamente el Top Global ordenado por puntaje
create index if not exists idx_pacman_leaderboard_score_desc
  on public.pacman_leaderboard (score desc, created_at asc);

-- Habilitar Row Level Security (RLS)
alter table public.pacman_leaderboard enable row level security;

-- Política de lectura pública para mostrar el ranking global
create policy "Lectura pública del ranking Pac-Man"
  on public.pacman_leaderboard
  for select
  to anon, authenticated
  using (true);

-- Política de inserción pública validada (apodo de 2 a 15 caracteres)
create policy "Inserción pública de puntajes Pac-Man"
  on public.pacman_leaderboard
  for insert
  to anon, authenticated
  with check (
    char_length(trim(player_name)) between 2 and 15
    and score >= 0
    and level >= 1
  );`;

const DEFAULT_SEED_ENTRIES: LeaderboardEntry[] = [
  {
    id: 'seed-1',
    player_name: 'NOVA_80',
    score: 14850,
    level: 4,
    created_at: '2026-10-18T19:40:00.000Z',
  },
  {
    id: 'seed-2',
    player_name: 'BLINKY_PRO',
    score: 11240,
    level: 3,
    created_at: '2026-10-22T14:15:00.000Z',
  },
  {
    id: 'seed-3',
    player_name: 'KAI_ARCADE',
    score: 8690,
    level: 3,
    created_at: '2026-11-02T21:05:00.000Z',
  },
  {
    id: 'seed-4',
    player_name: 'LUNA_3D',
    score: 6420,
    level: 2,
    created_at: '2026-11-11T16:30:00.000Z',
  },
  {
    id: 'seed-5',
    player_name: 'MATEO_PX',
    score: 4180,
    level: 2,
    created_at: '2026-11-19T11:20:00.000Z',
  },
];

let cachedClient: SupabaseClient | null = null;

/** Verifica si existen credenciales válidas de Supabase configuradas */
export function isSupabaseConfigured(): boolean {
  return (
    Boolean(SUPABASE_URL) &&
    Boolean(SUPABASE_ANON_KEY) &&
    SUPABASE_URL.startsWith('https://') &&
    !SUPABASE_URL.includes('TU_SUPABASE_URL') &&
    !SUPABASE_ANON_KEY.includes('TU_SUPABASE_ANON_KEY')
  );
}

function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
  }
  return cachedClient;
}

/** Valida el apodo del jugador (entre 2 y 15 caracteres útiles) */
export function validatePlayerNickname(rawName: string): {
  valid: boolean;
  sanitized: string;
  error?: string;
} {
  const sanitized = rawName.trim().replace(/\s+/g, ' ');
  if (sanitized.length < 2) {
    return {
      valid: false,
      sanitized,
      error: 'El apodo debe tener al menos 2 caracteres.',
    };
  }
  if (sanitized.length > 15) {
    return {
      valid: false,
      sanitized,
      error: 'El apodo no puede superar los 15 caracteres.',
    };
  }
  return { valid: true, sanitized };
}

function readLocalLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(
        LOCAL_STORAGE_KEY,
        JSON.stringify(DEFAULT_SEED_ENTRIES),
      );
      return [...DEFAULT_SEED_ENTRIES];
    }
    const parsed = JSON.parse(raw) as LeaderboardEntry[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [...DEFAULT_SEED_ENTRIES];
    }
    return parsed
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
  } catch {
    return [...DEFAULT_SEED_ENTRIES];
  }
}

function writeLocalLeaderboard(entries: LeaderboardEntry[]): void {
  try {
    const sorted = entries
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignorar errores de cuota en navegadores restringidos
  }
}

export interface LeaderboardResult {
  entries: LeaderboardEntry[];
  source: 'supabase' | 'local';
  warning?: string;
}

/** Obtiene el Top Global desde Supabase o recurre al respaldo local */
export async function fetchLeaderboard(limit = 15): Promise<LeaderboardResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      entries: readLocalLeaderboard().slice(0, limit),
      source: 'local',
    };
  }

  try {
    const { data, error } = await client
      .from(LEADERBOARD_TABLE)
      .select('id, player_name, score, level, created_at')
      .order('score', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error) {
      return {
        entries: readLocalLeaderboard().slice(0, limit),
        source: 'local',
        warning: `No se pudo leer Supabase (${error.message}). Mostrando ranking local.`,
      };
    }

    return {
      entries: (data ?? []) as LeaderboardEntry[],
      source: 'supabase',
    };
  } catch {
    return {
      entries: readLocalLeaderboard().slice(0, limit),
      source: 'local',
      warning: 'Sin conexión con Supabase. Mostrando ranking local.',
    };
  }
}

/** Guarda un nuevo puntaje en Supabase (o localStorage en modo local) y devuelve el ranking actualizado */
export async function submitLeaderboardScore(
  rawName: string,
  score: number,
  level: number,
): Promise<{
  ok: boolean;
  entry?: LeaderboardEntry;
  leaderboard: LeaderboardResult;
  error?: string;
}> {
  const validation = validatePlayerNickname(rawName);
  if (!validation.valid) {
    return {
      ok: false,
      error: validation.error,
      leaderboard: await fetchLeaderboard(),
    };
  }

  const safeScore = Math.max(0, Math.round(score));
  const safeLevel = Math.max(1, Math.round(level));
  const client = getSupabaseClient();

  if (client) {
    try {
      const { data, error } = await client
        .from(LEADERBOARD_TABLE)
        .insert({
          player_name: validation.sanitized,
          score: safeScore,
          level: safeLevel,
        })
        .select('id, player_name, score, level, created_at')
        .single();

      if (!error && data) {
        const refreshed = await fetchLeaderboard();
        return {
          ok: true,
          entry: data as LeaderboardEntry,
          leaderboard: refreshed,
        };
      }
    } catch {
      // Continuar al respaldo local para nunca perder el puntaje del jugador
    }
  }

  // Respaldo inmediato en localStorage
  const current = readLocalLeaderboard();
  const newEntry: LeaderboardEntry = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    player_name: validation.sanitized,
    score: safeScore,
    level: safeLevel,
    created_at: new Date().toISOString(),
  };
  const next = [...current, newEntry].sort((a, b) => b.score - a.score).slice(0, 20);
  writeLocalLeaderboard(next);

  return {
    ok: true,
    entry: newEntry,
    leaderboard: {
      entries: next.slice(0, 15),
      source: 'local',
    },
  };
}
