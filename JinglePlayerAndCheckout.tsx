import {
  CheckCircle2,
  Download,
  FileText,
  Film,
  Loader2,
  Lock,
  Music,
  Pause,
  Play,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  db,
  type CommercialSettings,
  type SongRecord,
} from '../lib/firebase';
import {
  downloadProtectedFullMp3,
  downloadProtectedFullMp4,
  fetchProtectedFullAudioBlobUrl,
  fetchProtectedFullVideoBlobUrl,
  formatAudioTime,
  getPreviewAudioUrl,
  getPreviewVideoUrl,
} from '../lib/player';
import { initiateWebpayCheckout, submitWebpayRedirectForm } from '../lib/payment';

interface JinglePlayerAndCheckoutProps {
  song: SongRecord;
  settings: CommercialSettings;
  paymentBanner?: { type: 'success' | 'warning' | 'error'; text: string } | null;
  onCreateAnother: () => void;
  onRefreshSong?: (songId: string) => Promise<void>;
}

const VISUALIZER_BARS = [
  0.35, 0.55, 0.85, 0.48, 0.95, 0.72, 0.4, 0.88, 0.62, 0.98, 0.52, 0.78, 0.9, 0.44, 0.68, 0.92,
  0.58, 0.82, 0.46, 0.74, 0.86, 0.5, 0.66, 0.94, 0.42, 0.76, 0.6, 0.84,
];

function formatClp(amount: number): string {
  return `$${Math.round(amount).toLocaleString('es-CL')} CLP`;
}

export function JinglePlayerAndCheckout({
  song,
  settings,
  paymentBanner,
  onCreateAnother,
}: JinglePlayerAndCheckoutProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [mediaMode, setMediaMode] = useState<'video' | 'audio'>(
    song.hasVideo === false ? 'audio' : 'video',
  );

  const [audioSrc, setAudioSrc] = useState<string>('');
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const [videoSrc, setVideoSrc] = useState<string>('');
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoUnavailable, setVideoUnavailable] = useState(song.hasVideo === false);
  const [videoError, setVideoError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showLyrics, setShowLyrics] = useState(true);

  const [promoCode, setPromoCode] = useState('');
  const [promoApplied, setPromoApplied] = useState<{ code: string; discountPercent: number } | null>(
    null,
  );
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);

  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [downloadingAudio, setDownloadingAudio] = useState(false);
  const [downloadingVideo, setDownloadingVideo] = useState(false);

  // Load preview or verified protected full audio
  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;

    setIsPlaying(false);
    setCurrentTime(0);
    setAudioError(null);

    if (!song.isUnlocked) {
      setAudioSrc(getPreviewAudioUrl(song.id));
      setDuration(song.previewDuration || settings.previewDurationSeconds || 50);
    } else {
      setAudioLoading(true);
      void fetchProtectedFullAudioBlobUrl(song.id)
        .then((blobUrl) => {
          if (cancelled) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          revokedUrl = blobUrl;
          setAudioSrc(blobUrl);
          setDuration(song.fullDuration || 60);
        })
        .catch((err) => {
          if (!cancelled) {
            setAudioError(err instanceof Error ? err.message : 'No se pudo cargar el audio completo.');
          }
        })
        .finally(() => {
          if (!cancelled) setAudioLoading(false);
        });
    }

    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [song.id, song.isUnlocked, song.previewDuration, song.fullDuration, settings.previewDurationSeconds]);

  // Load 40s watermarked preview video or verified protected full clean MP4 video
  useEffect(() => {
    let revokedVideoUrl: string | null = null;
    let cancelled = false;

    setVideoError(null);
    if (song.hasVideo === false) {
      setVideoSrc('');
      setVideoUnavailable(true);
      setMediaMode('audio');
      return () => {
        cancelled = true;
      };
    }

    setVideoUnavailable(false);
    setMediaMode('video');

    if (!song.isUnlocked) {
      setVideoSrc(getPreviewVideoUrl(song.id));
    } else {
      setVideoLoading(true);
      void fetchProtectedFullVideoBlobUrl(song.id)
        .then((blobUrl) => {
          if (cancelled) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          revokedVideoUrl = blobUrl;
          setVideoSrc(blobUrl);
        })
        .catch((err) => {
          if (!cancelled) {
            const msg = err instanceof Error ? err.message : 'No se pudo cargar el video completo.';
            setVideoError(msg);
          }
        })
        .finally(() => {
          if (!cancelled) setVideoLoading(false);
        });
    }

    return () => {
      cancelled = true;
      if (revokedVideoUrl) URL.revokeObjectURL(revokedVideoUrl);
    };
  }, [song.id, song.isUnlocked, song.hasVideo]);

  const switchMediaMode = (nextMode: 'video' | 'audio') => {
    if (nextMode === 'video') {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    } else if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    setMediaMode(nextMode);
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      void audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setAudioError('El navegador bloqueó la reproducción automática. Pulsa reproducir nuevamente.'));
    }
  };

  const handleSeek = (nextSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = nextSec;
    setCurrentTime(nextSec);
  };

  const handleApplyPromo = async () => {
    const code = promoCode.trim().toUpperCase();
    if (!code) {
      setPromoApplied(null);
      setPromoFeedback(null);
      return;
    }
    setPromoFeedback(null);
    try {
      const q = query(
        collection(db, 'promotions'),
        where('active', '==', true),
        limit(25),
      );
      const snap = await getDocs(q);
      const match = snap.docs
        .map((d) => d.data() as { code: string; discountPercent: number })
        .find((p) => p.code.trim().toUpperCase() === code);
      if (!match) {
        setPromoApplied(null);
        setPromoFeedback('Código promocional no encontrado o inactivo.');
        return;
      }
      setPromoApplied({ code: match.code, discountPercent: match.discountPercent });
      setPromoFeedback(`Descuento aplicado: ${match.discountPercent}%`);
    } catch {
      setPromoFeedback('No se pudo validar el código en este momento.');
    }
  };

  const effectiveDiscount = Math.max(
    settings.discountPercent || 0,
    promoApplied?.discountPercent || 0,
  );
  const finalPriceClp = Math.max(
    50,
    Math.round(settings.priceClp * (1 - effectiveDiscount / 100)),
  );

  const handleCheckout = async () => {
    setCheckoutError(null);
    setCheckoutLoading(true);
    try {
      const order = await initiateWebpayCheckout(song, promoApplied?.code || '');
      submitWebpayRedirectForm(order.webpayUrl, order.webpayToken);
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'No fue posible iniciar el pago en Webpay Plus.',
      );
      setCheckoutLoading(false);
    }
  };

  const handleDownloadAudio = async () => {
    setAudioError(null);
    setDownloadingAudio(true);
    try {
      await downloadProtectedFullMp3(song.id, `${song.brandName}_${song.title}`);
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Error descargando el archivo MP3.');
    } finally {
      setDownloadingAudio(false);
    }
  };

  const handleDownloadVideo = async () => {
    setVideoError(null);
    setDownloadingVideo(true);
    try {
      await downloadProtectedFullMp4(song.id, `${song.brandName}_${song.title}`);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Error descargando el archivo MP4.');
    } finally {
      setDownloadingVideo(false);
    }
  };

  const displayDuration = duration > 0 ? duration : song.isUnlocked ? song.fullDuration : song.previewDuration;
  const styleLabel =
    song.musicStyle === 'Otro estilo' && song.customStyle ? song.customStyle : song.musicStyle;

  return (
    <section className="py-10 sm:py-16 px-4 sm:px-6 max-w-5xl mx-auto space-y-8">
      <audio
        ref={audioRef}
        src={audioSrc || undefined}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
        }}
      />

      {paymentBanner && (
        <div
          role="status"
          className={`rounded-2xl border px-5 py-4 text-sm font-medium backdrop-blur-md ${
            paymentBanner.type === 'success'
              ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
              : paymentBanner.type === 'warning'
                ? 'border-amber-400/40 bg-amber-500/15 text-amber-100'
                : 'border-red-400/40 bg-red-500/15 text-red-100'
          }`}
        >
          {paymentBanner.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Custom Studio Video & Audio Player */}
        <div className="lg:col-span-7 rounded-3xl border border-[#F8FAFF]/15 bg-[#111329]/82 backdrop-blur-xl p-6 sm:p-8 shadow-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#F8FAFF]/65 mb-2">
            <span>{song.brandName}</span>
            <span aria-hidden="true">·</span>
            <span>{styleLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{song.voiceType}</span>
            <span aria-hidden="true">·</span>
            <span>
              {song.isUnlocked
                ? 'Versión completa (Audio + Video)'
                : `Vista previa: ${Math.round(song.videoPreviewDuration || 40)}s video / ${Math.round(song.previewDuration || 50)}s audio`}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFF]">
              {song.title}
            </h1>

            {!videoUnavailable && (
              <div className="inline-flex rounded-xl border border-[#F8FAFF]/15 bg-[#0A0C1D]/70 p-1 shrink-0 self-start">
                <button
                  type="button"
                  onClick={() => switchMediaMode('video')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mediaMode === 'video'
                      ? 'bg-gradient-to-r from-[#4338CA] to-[#8B5CF6] text-[#F8FAFF]'
                      : 'text-[#F8FAFF]/70 hover:text-[#F8FAFF]'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  Video MP4
                </button>
                <button
                  type="button"
                  onClick={() => switchMediaMode('audio')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mediaMode === 'audio'
                      ? 'bg-gradient-to-r from-[#4338CA] to-[#8B5CF6] text-[#F8FAFF]'
                      : 'text-[#F8FAFF]/70 hover:text-[#F8FAFF]'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  Audio MP3
                </button>
              </div>
            )}
          </div>

          {mediaMode === 'video' && !videoUnavailable ? (
            <div className="space-y-4">
              <div className="relative rounded-2xl overflow-hidden border border-[#8B5CF6]/30 bg-[#090B1A] aspect-video flex items-center justify-center">
                {videoLoading ? (
                  <div className="flex flex-col items-center gap-3 text-xs text-[#F8FAFF]/75">
                    <Loader2 className="w-7 h-7 animate-spin text-[#8B5CF6]" />
                    <span>Cargando video HD completo...</span>
                  </div>
                ) : videoSrc ? (
                  <video
                    ref={videoRef}
                    src={videoSrc}
                    controls
                    playsInline
                    preload="metadata"
                    controlsList={!song.isUnlocked ? 'nodownload' : undefined}
                    onPlay={() => {
                      if (audioRef.current && !audioRef.current.paused) {
                        audioRef.current.pause();
                        setIsPlaying(false);
                      }
                    }}
                    onError={() => {
                      setVideoUnavailable(true);
                      setMediaMode('audio');
                    }}
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <div className="text-xs text-[#F8FAFF]/60">Video no disponible</div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#8B5CF6]/25 bg-[#4338CA]/15 px-4 py-2.5 text-xs text-[#F8FAFF]/85">
                <span className="font-medium">
                  {song.isUnlocked
                    ? `Video promocional HD completo (${formatAudioTime(song.fullDuration)}) sin marca de agua`
                    : `Vista previa de ${Math.round(song.videoPreviewDuration || 40)} segundos con marca de agua en todo el video`}
                </span>
                {!song.isUnlocked && (
                  <span className="text-[#A78BFA] font-semibold">
                    Desbloquea para quitar marca de agua
                  </span>
                )}
              </div>

              {videoError && (
                <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-sm text-red-100">
                  {videoError}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Studio Visualizer Cover */}
              <div className="rounded-2xl border border-[#8B5CF6]/25 bg-gradient-to-br from-[#4338CA]/35 via-[#111329]/90 to-[#8B5CF6]/25 p-6 mb-6">
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#4338CA] to-[#8B5CF6] flex items-center justify-center">
                      <Music className="w-5 h-5 text-[#F8FAFF]" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-[#F8FAFF]">{song.brandName}</div>
                      <div className="text-xs text-[#F8FAFF]/60">
                        {song.isUnlocked
                          ? 'Master completo desbloqueado'
                          : `Recorte gratuito de ${Math.round(song.previewDuration || 50)} segundos`}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-[#F8FAFF]/75">
                    {formatAudioTime(currentTime)} / {formatAudioTime(displayDuration)}
                  </span>
                </div>

                <div className="flex items-end justify-between gap-1 h-16">
                  {VISUALIZER_BARS.map((ratio, idx) => {
                    const progressRatio = displayDuration > 0 ? currentTime / displayDuration : 0;
                    const activeBar = idx / VISUALIZER_BARS.length <= progressRatio;
                    return (
                      <span
                        key={idx}
                        className={`flex-1 rounded-full transition-colors ${
                          isPlaying ? 'eq-bar' : 'eq-bar-paused'
                        } ${
                          activeBar
                            ? 'bg-gradient-to-t from-[#6366F1] to-[#F8FAFF]'
                            : 'bg-gradient-to-t from-[#4338CA]/50 to-[#8B5CF6]/60'
                        }`}
                        style={{
                          height: `${Math.round(ratio * 100)}%`,
                          animationDelay: `${(idx * 60) % 700}ms`,
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Player Controls */}
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={togglePlay}
                  disabled={audioLoading || !audioSrc}
                  aria-label={isPlaying ? 'Pausar jingle' : 'Reproducir jingle'}
                  className="w-14 h-14 rounded-full bg-gradient-to-r from-[#4338CA] via-[#6366F1] to-[#8B5CF6] hover:brightness-110 active:scale-95 disabled:opacity-50 flex items-center justify-center text-[#F8FAFF] shadow-lg shadow-[#6366F1]/40 shrink-0 transition-all cursor-pointer"
                >
                  {audioLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>

                <div className="flex-1">
                  <input
                    type="range"
                    aria-label="Progreso del audio"
                    min={0}
                    max={displayDuration > 0 ? displayDuration : 50}
                    step={0.1}
                    value={Math.min(currentTime, displayDuration || 50)}
                    onChange={(e) => handleSeek(Number.parseFloat(e.target.value))}
                    className="studio-range w-full"
                  />
                  <div className="flex justify-between text-xs font-mono text-[#F8FAFF]/60 mt-1">
                    <span>{formatAudioTime(currentTime)}</span>
                    <span>{formatAudioTime(displayDuration)}</span>
                  </div>
                </div>
              </div>
            </>
          )}

          {audioError && (
            <div className="mt-4 rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-sm text-red-100">
              {audioError}
            </div>
          )}

          {/* Lyrics Toggle & Display */}
          <div className="mt-6 pt-6 border-t border-[#F8FAFF]/10">
            <button
              type="button"
              onClick={() => setShowLyrics((v) => !v)}
              className="inline-flex items-center gap-2 text-sm font-medium text-[#F8FAFF]/80 hover:text-[#F8FAFF] cursor-pointer"
            >
              <FileText className="w-4 h-4 text-[#8B5CF6]" />
              {showLyrics ? 'Ocultar letra generada' : 'Ver letra generada'}
            </button>
            {showLyrics && (
              <pre className="mt-4 whitespace-pre-wrap font-sans text-sm text-[#F8FAFF]/80 leading-relaxed bg-[#111329]/60 border border-[#F8FAFF]/10 rounded-xl p-4 max-h-64 overflow-y-auto">
                {song.lyrics}
              </pre>
            )}
          </div>
        </div>

        {/* Right: Unlock & Webpay Plus Checkout OR Full MP4 + MP3 Download */}
        <div className="lg:col-span-5 rounded-3xl border border-[#8B5CF6]/30 bg-[#111329]/85 backdrop-blur-xl p-6 sm:p-8 shadow-2xl">
          {song.isUnlocked ? (
            <div>
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5 text-emerald-300" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[#F8FAFF]">
                    Jingle desbloqueado
                  </h2>
                  <p className="text-xs text-[#F8FAFF]/65">Pago verificado con Webpay Plus</p>
                </div>
              </div>

              <p className="text-sm text-[#F8FAFF]/80 leading-relaxed mb-6">
                Ya tienes acceso completo a la pista masterizada y al video HD sin marca de agua de{' '}
                <strong className="text-[#F8FAFF]">{song.brandName}</strong> ({formatAudioTime(song.fullDuration)}).
              </p>

              <div className="space-y-3">
                {!videoUnavailable && (
                  <button
                    type="button"
                    onClick={handleDownloadVideo}
                    disabled={downloadingVideo}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-xl bg-gradient-to-r from-[#4338CA] via-[#6366F1] to-[#8B5CF6] hover:brightness-110 text-base font-semibold text-[#F8FAFF] shadow-lg shadow-[#6366F1]/35 transition-all cursor-pointer disabled:opacity-60"
                  >
                    {downloadingVideo ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Film className="w-5 h-5" />
                    )}
                    Descargar video MP4 completo (sin marca)
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDownloadAudio}
                  disabled={downloadingAudio}
                  className={`w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl text-sm font-semibold text-[#F8FAFF] transition-all cursor-pointer disabled:opacity-60 ${
                    videoUnavailable
                      ? 'bg-gradient-to-r from-[#4338CA] via-[#6366F1] to-[#8B5CF6] hover:brightness-110 shadow-lg shadow-[#6366F1]/35'
                      : 'border border-[#F8FAFF]/20 hover:bg-[#F8FAFF]/10'
                  }`}
                >
                  {downloadingAudio ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  Descargar audio MP3 completo
                </button>
              </div>

              {song.unlockedOrderId && (
                <p className="mt-4 text-xs font-mono text-[#F8FAFF]/55">
                  Orden verificada: {song.unlockedOrderId}
                </p>
              )}

              <div className="mt-6 pt-5 border-t border-[#F8FAFF]/10">
                <button
                  type="button"
                  onClick={onCreateAnother}
                  className="w-full px-5 py-3 rounded-xl border border-[#F8FAFF]/20 hover:bg-[#F8FAFF]/10 text-sm font-medium text-[#F8FAFF] transition-colors cursor-pointer"
                >
                  Crear otro jingle
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#8B5CF6] mb-2">
                <Lock className="w-3.5 h-3.5" />
                <span>Versión completa protegida</span>
              </div>

              <h2 className="font-display text-2xl font-bold text-[#F8FAFF] mb-2">
                {settings.unlockHeadline}
              </h2>
              <p className="text-sm text-[#F8FAFF]/75 leading-relaxed mb-6">
                {settings.unlockDescription}
              </p>

              {/* Price Display */}
              <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#F8FAFF]/[0.03] p-5 mb-6">
                <div className="flex items-baseline justify-between gap-4">
                  <div>
                    <div className="text-xs text-[#F8FAFF]/60 mb-1">Pago único por licencia</div>
                    <div className="font-mono text-3xl font-bold text-[#F8FAFF]">
                      {formatClp(finalPriceClp)}
                    </div>
                  </div>
                  {effectiveDiscount > 0 && (
                    <div className="text-right">
                      <div className="font-mono text-sm text-[#F8FAFF]/50 line-through">
                        {formatClp(settings.priceClp)}
                      </div>
                      <div className="text-xs font-semibold text-emerald-300">
                        -{effectiveDiscount}% descuento
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Benefits */}
              <ul className="space-y-2.5 text-sm text-[#F8FAFF]/85 mb-6">
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                  <span>Reproducción completa ({formatAudioTime(song.fullDuration)}) sin cortes</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                  <span>Video promocional HD completo sin marca de agua (MP4)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                  <span>Descarga inmediata en MP3 estéreo y MP4 de alta calidad</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                  <span>Uso comercial para radio, redes sociales y campañas</span>
                </li>
              </ul>

              {/* Promo Code Input */}
              <div className="mb-6">
                <label htmlFor="promoInput" className="block text-xs text-[#F8FAFF]/70 mb-1.5">
                  ¿Tienes un código de descuento?
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="w-4 h-4 text-[#F8FAFF]/40 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="promoInput"
                      type="text"
                      maxLength={40}
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value)}
                      placeholder="Código promocional"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329]/80 text-sm text-[#F8FAFF] placeholder:text-[#F8FAFF]/35 focus:outline-none focus:border-[#8B5CF6]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="px-4 py-2.5 rounded-xl border border-[#F8FAFF]/20 hover:bg-[#F8FAFF]/10 text-xs font-semibold text-[#F8FAFF] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Aplicar
                  </button>
                </div>
                {promoFeedback && (
                  <p className="mt-1.5 text-xs text-[#F8FAFF]/75">{promoFeedback}</p>
                )}
              </div>

              {checkoutError && (
                <div className="mb-4 rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-sm text-red-100">
                  {checkoutError}
                </div>
              )}

              {!settings.salesEnabled ? (
                <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 px-4 py-3 text-sm text-amber-100">
                  Las compras están deshabilitadas temporalmente desde el panel comercial.
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleCheckout}
                  disabled={checkoutLoading}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-xl bg-gradient-to-r from-[#4338CA] via-[#6366F1] to-[#8B5CF6] hover:brightness-110 active:scale-[0.98] text-base font-semibold text-[#F8FAFF] shadow-xl shadow-[#6366F1]/35 transition-all cursor-pointer disabled:opacity-60"
                >
                  {checkoutLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-5 h-5" />
                  )}
                  Comprar y desbloquear
                </button>
              )}

              <p className="mt-3 text-center text-xs text-[#F8FAFF]/55">
                Pago procesado de forma segura mediante Webpay Plus de Transbank (Chile)
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
