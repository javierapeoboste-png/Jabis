import { Play, Music2 } from 'lucide-react';
import { OFFICIAL_LOGO_SRC } from './Header';

interface LandingHeroProps {
  onCreateClick: () => void;
  onListenExamplesClick: () => void;
}

const WAVE_BARS = [
  0.45, 0.72, 0.95, 0.6, 0.85, 0.5, 0.98, 0.78, 0.42, 0.9, 0.68, 0.88, 0.52, 0.76, 0.94, 0.64,
  0.48, 0.82, 0.91, 0.56, 0.7, 0.86, 0.44, 0.74,
];

export function LandingHero({
  onCreateClick,
  onListenExamplesClick,
}: LandingHeroProps) {
  return (
    <section
      id="inicio"
      className="relative pt-14 pb-20 sm:pt-20 sm:pb-28 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
    >
      <div className="max-w-4xl mx-auto text-center">
        <div className="flex justify-center mb-8">
          <img
            src={OFFICIAL_LOGO_SRC}
            alt="Jingle Studio AI"
            referrerPolicy="no-referrer"
            className="h-16 sm:h-24 w-auto object-contain drop-shadow-[0_12px_36px_rgba(99,102,241,0.45)]"
          />
        </div>

        <h1
          className="font-display font-bold tracking-tight text-[#F8FAFF] leading-[1.08] mb-6 mx-auto max-w-3xl"
          style={{
            fontSize: 'clamp(2.25rem, 4.4vw, 3.85rem)',
            textWrap: 'balance',
          }}
        >
          Tu marca merece tener su propia canción.
        </h1>

        <p className="text-base sm:text-xl text-[#F8FAFF]/80 leading-relaxed max-w-2xl mx-auto mb-10">
          Crea un jingle publicitario original con inteligencia artificial y convierte tu marca en
          una melodía inolvidable.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-14">
          <button
            type="button"
            onClick={onCreateClick}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-xl bg-gradient-to-r from-[#4338CA] via-[#6366F1] to-[#8B5CF6] hover:brightness-110 active:scale-[0.98] text-base font-semibold text-[#F8FAFF] shadow-xl shadow-[#6366F1]/35 transition-all duration-150 whitespace-nowrap cursor-pointer"
          >
            <Music2 className="w-5 h-5" />
            Crear mi jingle
          </button>

          <button
            type="button"
            onClick={onListenExamplesClick}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-xl border border-[#F8FAFF]/20 bg-[#111329]/55 hover:bg-[#F8FAFF]/10 hover:border-[#8B5CF6]/60 text-base font-medium text-[#F8FAFF] backdrop-blur-md transition-all duration-150 whitespace-nowrap cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Escuchar ejemplos
          </button>
        </div>

        {/* Kinetic Soundwave Visual Bar Strip */}
        <div
          aria-hidden="true"
          className="max-w-xl mx-auto rounded-2xl border border-[#F8FAFF]/10 bg-[#111329]/55 backdrop-blur-md px-6 py-5"
        >
          <div className="flex items-end justify-center gap-1.5 h-12">
            {WAVE_BARS.map((heightRatio, idx) => (
              <span
                key={idx}
                className="eq-bar w-1.5 sm:w-2 rounded-full bg-gradient-to-t from-[#4338CA] via-[#6366F1] to-[#8B5CF6]"
                style={{
                  height: `${Math.round(heightRatio * 100)}%`,
                  animationDelay: `${(idx * 75) % 900}ms`,
                  animationDuration: `${950 + ((idx * 130) % 500)}ms`,
                }}
              />
            ))}
          </div>
          <p className="mt-3 text-xs text-[#F8FAFF]/60 font-medium">
            Letra original · Voz cantada e instrumentación profesional · Vista previa de 50 segundos
          </p>
        </div>
      </div>
    </section>
  );
}
