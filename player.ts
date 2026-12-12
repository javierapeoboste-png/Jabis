import { auth } from './firebase';

export function getPreviewAudioUrl(songId: string): string {
  return `/api/audio/preview/${encodeURIComponent(songId)}`;
}

export async function fetchProtectedFullAudioBlobUrl(songId: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión para reproducir la versión completa.');
  }
  const idToken = await user.getIdToken();
  const res = await fetch(`/api/audio/full/${encodeURIComponent(songId)}`, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!res.ok) {
    let message = 'No se pudo cargar el audio completo.';
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function downloadProtectedFullMp3(
  songId: string,
  suggestedName: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión para descargar el MP3 completo.');
  }
  const idToken = await user.getIdToken();
  const res = await fetch(`/api/audio/download/${encodeURIComponent(songId)}`, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!res.ok) {
    let message = 'No fue posible descargar el MP3 completo.';
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${suggestedName.replace(/[^a-zA-Z0-9_-]+/g, '_')}.mp3`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function getPreviewVideoUrl(songId: string): string {
  return `/api/video/preview/${encodeURIComponent(songId)}`;
}

export async function fetchProtectedFullVideoBlobUrl(songId: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión para reproducir el video completo.');
  }
  const idToken = await user.getIdToken();
  const res = await fetch(`/api/video/full/${encodeURIComponent(songId)}`, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!res.ok) {
    let message = 'No se pudo cargar el video completo.';
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function downloadProtectedFullMp4(
  songId: string,
  suggestedName: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión para descargar el video MP4 completo.');
  }
  const idToken = await user.getIdToken();
  const res = await fetch(`/api/video/download/${encodeURIComponent(songId)}`, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!res.ok) {
    let message = 'No fue posible descargar el video MP4 completo.';
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${suggestedName.replace(/[^a-zA-Z0-9_-]+/g, '_')}_video.mp4`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
