import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatAudioTime } from '../lib/player';

interface ExampleTrack {
  id: string;
  brand: string;
  title: string;
  style: string;
  voice: string;
  src: string;
  lyricsSnippet: string;
}

const EXAMPLE_TRACKS: ExampleTrack[] = [
  {
    id: 'cafe-aurora',
    brand: 'Café Aurora',
    title: 'Despierta con Aroma Real',
    style: 'Pop comercial',
    voice: 'Voz femenina',
    src: '/assets/samples/cafe-aurora-pop.mp3',
    lyricsSnippet: 'Cada mañana tiene otro color, Café Aurora enciende tu mejor sabor.',
  },
  {
    id: 'fitpulse',
    brand: 'FitPulse Studio',
    title: 'Supera Tu Ritmo',
    style: 'Electrónica',
    voice: 'Dúo vocal',
    src: '/assets/samples/fitpulse-electro.mp3',
    lyricsSnippet: 'Sube la energía, siente el compás, en FitPulse siempre puedes dar más.',
  },
  {
    id: 'mercado-sol',
    brand: 'Mercado del Sol',
    title: 'Fresco Cada Día',
    style: 'Cumbia',
    voice: 'Voz masculina',
    src: '/assets/samples/mercado-sol-cumbia.mp3',
    lyricsSnippet: 'Precios que alegran tu mesa y hogar, en Mercado del Sol te esperamos ya.',
  },
];

export function ExamplesShowcase() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const handleToggleTrack = (track: ExampleTrack) => {
    const audio = audioRef.current;
    if (!audio) return;

    if (activeId === track.id) {
      if (isPlaying) {
        audio.pause();
        setIsPlaying(false);
      } else {
        void audio.play();
        setIsPlaying(true);
      }
      return;
    }

    audio.src = track.src;
    audio.currentTime = 0;
    setActiveId(track.id);
    setCurrentTime(0);
    void audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  };

  return (
    <section
      id="ejemplos"
      className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
    >
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
      />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F8FAFF] mb-3">
            Escucha estilos y referencias sonoras
          </h2>
          <p className="text-base text-[#F8FAFF]/75">
            Muestras de referencia por estilo musical. Tu jingle se compondrá desde cero con tu
            marca y letra original.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {EXAMPLE_TRACKS.map((track) => {
          const isCurrent = activeId === track.id;
          const activePlaying = isCurrent && isPlaying;
          const progress = isCurrent && duration > 0 ? (currentTime / duration) * 100 : 0;

          return (
            <div
              key={track.id}
              className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/75 backdrop-blur-md p-6 flex flex-col justify-between gap-5"
            >
              <div>
                <div className="flex items-center gap-2 text-xs text-[#F8FAFF]/65 mb-2">
                  <span>{track.brand}</span>
                  <span aria-hidden="true">·</span>
                  <span>{track.style}</span>
                  <span aria-hidden="true">·</span>
                  <span>{track.voice}</span>
                </div>

                <h3 className="font-display text-xl font-semibold text-[#F8FAFF] mb-3">
                  {track.title}
                </h3>

                <p className="text-sm text-[#F8FAFF]/70 italic leading-relaxed">
                  “{track.lyricsSnippet}”
                </p>
              </div>

              <div>
                <div className="flex items-center gap-3 mb-3">
                  <button
                    type="button"
                    onClick={() => handleToggleTrack(track)}
                    aria-label={activePlaying ? `Pausar ${track.title}` : `Reproducir ${track.title}`}
                    className="w-11 h-11 rounded-full bg-gradient-to-br from-[#4338CA] to-[#8B5CF6] hover:brightness-110 flex items-center justify-center text-[#F8FAFF] shrink-0 transition-transform active:scale-95 cursor-pointer"
                  >
                    {activePlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="h-2 rounded-full bg-[#F8FAFF]/15 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] transition-all duration-150"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-xs font-mono text-[#F8FAFF]/60 mt-1.5">
                      <span>{isCurrent ? formatAudioTime(currentTime) : '00:00'}</span>
                      <span>{isCurrent && duration > 0 ? formatAudioTime(duration) : '00:18'}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
