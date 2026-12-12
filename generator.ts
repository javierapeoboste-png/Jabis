import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, type SongRecord } from './firebase';
import type { WizardAnswers } from './questions';

export interface GenerateJingleResponse {
  songId: string;
  title: string;
  lyrics: string;
  previewDuration: number;
  fullDuration: number;
  hasVideo?: boolean;
  videoPreviewDuration?: number;
  previewUrl: string;
  videoPreviewUrl?: string;
}

export async function generateJingleWithAI(
  answers: WizardAnswers,
): Promise<SongRecord> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión con Google antes de generar tu jingle.');
  }

  const idToken = await user.getIdToken();
  const response = await fetch('/api/jingles/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(answers),
  });

  const payload = (await response.json()) as Partial<GenerateJingleResponse> & {
    error?: string;
  };

  if (!response.ok || !payload.songId) {
    throw new Error(
      payload.error || 'Ocurrió un problema al generar la música con inteligencia artificial.',
    );
  }

  const songRecord: SongRecord = {
    id: payload.songId,
    userId: user.uid,
    brandName: answers.brandName.trim().slice(0, 120),
    slogan: answers.slogan.trim().slice(0, 180),
    businessDescription: answers.businessDescription.trim().slice(0, 800),
    promoType: answers.promoType.slice(0, 80),
    musicStyle: answers.musicStyle.slice(0, 80),
    customStyle: answers.customStyle.trim().slice(0, 80),
    mood: answers.mood.slice(0, 80),
    keyPhrases: answers.keyPhrases.trim().slice(0, 600),
    voiceType: answers.voiceType,
    title: (payload.title || `Jingle ${answers.brandName}`).slice(0, 160),
    lyrics: (payload.lyrics || '').slice(0, 4000),
    status: 'ready',
    isUnlocked: false,
    previewDuration: Number(payload.previewDuration || 50),
    fullDuration: Number(payload.fullDuration || 60),
    hasVideo: Boolean(payload.hasVideo ?? true),
    videoPreviewDuration: Number(payload.videoPreviewDuration || 40),
  };

  const songPath = `songs/${songRecord.id}`;
  try {
    await setDoc(doc(db, 'songs', songRecord.id), {
      ...songRecord,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, songPath);
  }

  return songRecord;
}
