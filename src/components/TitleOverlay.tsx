/**
 * Pantalla de título sobre el recorrido 3D en vivo del laberinto.
 * Mantiene amplio espacio negativo, emblema SVG a medida, un CTA principal
 * (`data-start="true"`) y una única línea plana de controles en el margen inferior.
 */

interface TitleOverlayProps {
  highScore: number;
  onStart: () => void;
  onOpenLeaderboard: () => void;
}

export function TitleOverlay({
  highScore,
  onStart,
  onOpenLeaderboard,
}: TitleOverlayProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none select-none">
      {/* Velo radial medido para asegurar contraste WCAG AA sobre el laberinto 3D */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 68% 62% at 50% 46%, rgba(6, 8, 20, 0.78) 0%, rgba(6, 8, 20, 0.45) 56%, rgba(6, 8, 20, 0.72) 100%)',
        }}
      />

      {/* Margen superior: récord actual discreto sin cajas ni cápsulas */}
      <header className="relative z-10 flex items-center justify-between px-6 pt-5 sm:px-10 sm:pt-7">
        <div className="flex items-baseline gap-2.5 hud-text-stroke">
          <span className="text-[11px] font-semibold tracking-[0.18em] text-indigo-300/80 uppercase">
            Récord
          </span>
          <span className="font-mono-num text-xl font-bold text-amber-300">
            {Math.round(highScore).toLocaleString('es-ES')}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="pointer-events-auto px-3.5 py-2 text-sm font-medium text-indigo-100 bg-[#0d132b]/90 hover:bg-[#17214a] border border-indigo-400/35 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 cursor-pointer"
        >
          Top Global
        </button>
      </header>

      {/* Bloque central de marca y acción principal */}
      <main className="relative z-10 flex flex-col items-center justify-center px-6 text-center">
        {/* Emblema SVG personalizado de Pac-Man 3D */}
        <div className="w-full max-w-[460px] mb-5" aria-label="Pac-Man 3D">
          <svg
            viewBox="0 0 460 148"
            className="w-full h-auto drop-shadow-[0_12px_28px_rgba(6,8,20,0.85)]"
            role="img"
            aria-label="Emblema Pac-Man 3D"
          >
            {/* Marco arcade con doble riel azul/violeta */}
            <rect
              x="14"
              y="14"
              width="432"
              height="118"
              rx="22"
              fill="#0a0f24"
              fillOpacity="0.92"
              stroke="#3b82f6"
              strokeWidth="3.5"
            />
            <rect
              x="22"
              y="22"
              width="416"
              height="102"
              rx="16"
              fill="none"
              stroke="#6366f1"
              strokeWidth="1.5"
              strokeOpacity="0.7"
            />

            {/* Silueta icónica de Pac-Man a la izquierda */}
            <g transform="translate(68, 73)">
              <path
                d="M 0 0 L 23 -15 A 28 28 0 1 0 23 15 Z"
                fill="#facc15"
                stroke="#0a0f24"
                strokeWidth="2.5"
              />
              <circle cx="3" cy="-12" r="3.4" fill="#0a0f24" />
            </g>

            {/* Puntos arcade alineados */}
            <circle cx="106" cy="73" r="3.5" fill="#fef08a" />
            <circle cx="122" cy="73" r="3.5" fill="#fef08a" />

            {/* Tipografía principal del título */}
            <text
              x="140"
              y="84"
              fill="#f8fafc"
              fontFamily="'Chakra Petch', system-ui, sans-serif"
              fontWeight="700"
              fontSize="44"
              letterSpacing="2.5"
            >
              PAC-MAN
            </text>
            <text
              x="356"
              y="84"
              fill="#facc15"
              fontFamily="'Chakra Petch', system-ui, sans-serif"
              fontWeight="700"
              fontSize="44"
              letterSpacing="1.5"
            >
              3D
            </text>

            {/* Cuatro micro-siluetas de los fantasmas en el borde inferior del emblema */}
            <g transform="translate(182, 102)">
              {[
                { cx: 0, fill: '#ef4444' },
                { cx: 30, fill: '#f472b6' },
                { cx: 60, fill: '#22d3ee' },
                { cx: 90, fill: '#fb923c' },
              ].map((ghost) => (
                <g key={ghost.cx} transform={`translate(${ghost.cx}, 0)`}>
                  <path
                    d="M -7 6 L -7 -2 A 7 7 0 0 1 7 -2 L 7 6 L 4 3.5 L 1.5 6 L -1.5 3.5 L -4 6 Z"
                    fill={ghost.fill}
                  />
                  <circle cx="-2.4" cy="-2" r="1.4" fill="#ffffff" />
                  <circle cx="2.4" cy="-2" r="1.4" fill="#ffffff" />
                </g>
              ))}
            </g>
          </svg>
        </div>

        <p className="max-w-md mb-7 text-sm sm:text-base text-slate-200/90 leading-relaxed hud-text-stroke">
          Laberinto arcade clásico 28×31 con los 4 fantasmas originales, cámara
          dual y tabla de clasificación global.
        </p>

        {/* Único CTA principal de alto contraste */}
        <div className="flex flex-wrap items-center justify-center gap-3 pointer-events-auto">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-8 py-3.5 text-base font-display font-bold tracking-wider uppercase text-slate-950 bg-amber-400 hover:bg-amber-300 active:translate-y-0.5 rounded-xl shadow-[0_8px_24px_rgba(250,204,21,0.28)] transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
          >
            Jugar ahora
          </button>
        </div>
      </main>

      {/* Margen inferior: línea plana y limpia de controles */}
      <footer className="relative z-10 flex items-center justify-center px-6 pb-5 sm:pb-7">
        <p className="text-xs sm:text-sm text-slate-300/85 tracking-wide text-center hud-text-stroke">
          WASD / Flechas Mover · C Cambiar cámara · P / Esc Pausa · M Sonido ·
          Enter Iniciar
        </p>
      </footer>
    </div>
  );
}
