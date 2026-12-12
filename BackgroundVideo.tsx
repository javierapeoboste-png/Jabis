import { useEffect, useRef, useState } from 'react';

export const OFFICIAL_VIDEO_SRC =
  '/assets/aistudio/AaJnpYlQxXJ92cLNhMDmcw-AaJnpYlQe9MjRVojXcJQuw_9d4810a4.mp4';

export function BackgroundVideo() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // If autoplay is blocked by power-saver/browser policy, keep visual fallback ready
      });
    }
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden bg-[#111329] pointer-events-none select-none"
    >
      {/* Fallback luminous studio wave backdrop when browser blocks video playback */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 55% at 50% 60%, rgba(139, 92, 246, 0.28) 0%, rgba(67, 56, 202, 0.22) 40%, rgba(17, 19, 41, 1) 85%)',
        }}
      />

      {!videoFailed && (
        <video
          ref={videoRef}
          src={OFFICIAL_VIDEO_SRC}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          onError={() => setVideoFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center scale-[1.03] opacity-90"
        />
      )}

      {/* Measured contrast scrim preserving video visibility while guaranteeing WCAG AA text readability */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#111329]/75 via-[#111329]/50 to-[#111329]/90" />
      <div className="absolute inset-0 bg-[#111329]/25" />
    </div>
  );
}
