import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getAudioDurationSeconds } from './audioProcessor.ts';

const execFileAsync = promisify(execFile);

const OPENROUTER_MODEL = process.env.OPENROUTER_VIDEO_MODEL || 'google/veo-3.1';
const OPENROUTER_ORIGIN = process.env.OPENROUTER_API_ORIGIN || 'https://openrouter.ai';
const CLIPS = Math.min(Math.max(Number(process.env.VIDEO_CLIPS) || 2, 1), 4);
const CLIP_SECONDS = Number(process.env.VIDEO_CLIP_SECONDS) || 6; // Veo 3.1: 4, 6 u 8
const VIDEO_RESOLUTION = process.env.VIDEO_RESOLUTION || '720p';
const VIDEO_TIMEOUT_MS = Number(process.env.VIDEO_TIMEOUT_MS) || 8 * 60 * 1000;

function getOpenRouterKey(): string | null {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key || key === 'MY_OPENROUTER_API_KEY') return null;
  return key;
}

export function isAiVideoEnabled(): boolean {
  if (process.env.ENABLE_AI_VIDEO === 'false') return false;
  return Boolean(getOpenRouterKey());
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function scenePrompts(params: {
  brandName: string;
  businessDescription: string;
  musicStyle: string;
  mood: string;
}): string[] {
  const base = `Cinematic commercial footage for the brand "${params.brandName}": ${params.businessDescription}. Music style: ${params.musicStyle}, mood: ${params.mood}. No text, no logos, no subtitles, no watermarks.`;
  return [
    `${base} Opening shot: wide, vibrant establishing shot of the business and its environment, smooth camera movement.`,
    `${base} Middle shot: close-ups of the product or service in action, happy customers, dynamic handheld motion.`,
    `${base} Energetic shot: lifestyle montage with rhythm and movement matching the music, warm professional lighting.`,
    `${base} Final shot: aspirational hero shot, slow push-in, polished advertising look.`,
  ].slice(0, CLIPS);
}

async function generateOneClip(prompt: string, outPath: string): Promise<boolean> {
  const apiKey = getOpenRouterKey();
  if (!apiKey) return false;
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  const allowedPrefix = `${OPENROUTER_ORIGIN}/api/v1/videos/`;

  const submit = await fetch(`${OPENROUTER_ORIGIN}/api/v1/videos`, {
    method: 'POST',
    headers,
    redirect: 'error',
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      prompt,
      duration: CLIP_SECONDS,
      resolution: VIDEO_RESOLUTION,
      aspect_ratio: '16:9',
      generate_audio: false, // el audio es el MP3 del jingle; así se paga menos
    }),
  });
  if (!submit.ok) {
    console.error('OpenRouter video: no se pudo crear el trabajo', submit.status, await submit.text());
    return false;
  }
  const job = (await submit.json()) as { id: string; polling_url?: string };
  const pollingUrl = job.polling_url;
  if (!pollingUrl?.startsWith(allowedPrefix)) return false;

  const deadline = Date.now() + VIDEO_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(15_000);
    const poll = await fetch(pollingUrl, { headers, redirect: 'error' });
    if (!poll.ok) {
      if (poll.status === 429 || poll.status >= 500) continue;
      return false;
    }
    const data = (await poll.json()) as {
      status: string;
      unsigned_urls?: string[];
      error?: string;
    };
    if (data.status === 'completed') {
      const contentUrl = data.unsigned_urls?.[0];
      if (!contentUrl?.startsWith(allowedPrefix)) return false;
      const video = await fetch(contentUrl, { headers, redirect: 'error' });
      if (!video.ok) return false;
      fs.writeFileSync(outPath, Buffer.from(await video.arrayBuffer()));
      return true;
    }
    if (['failed', 'cancelled', 'expired'].includes(data.status)) {
      console.error('OpenRouter video terminó con', data.status, data.error || '');
      return false;
    }
  }
  return false;
}

/**
 * Genera clips de video con IA vía OpenRouter (por defecto google/veo-3.1) a partir del brief y los une con el MP3 completo.
 * Devuelve false si algo falla para que el servidor use el video de respaldo.
 */
export async function renderAiVideoWithAudio(params: {
  fullMp3Path: string;
  outputMp4Path: string;
  brandName: string;
  businessDescription: string;
  musicStyle: string;
  mood: string;
}): Promise<boolean> {
  if (!isAiVideoEnabled()) return false;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aivid-'));
  try {
    const prompts = scenePrompts(params);
    const results = await Promise.allSettled(
      prompts.map(async (p, i) => {
        const file = path.join(tmp, `clip${i}.mp4`);
        return (await generateOneClip(p, file)) ? file : null;
      }),
    );
    const clips = results
      .map((r) => (r.status === 'fulfilled' ? r.value : null))
      .filter((f): f is string => Boolean(f));
    if (clips.length === 0) return false;

    // Normaliza cada clip (mismo tamaño y fps, sin audio propio) para poder concatenar.
    const normalized: string[] = [];
    for (let i = 0; i < clips.length; i++) {
      const out = path.join(tmp, `n${i}.mp4`);
      await execFileAsync('ffmpeg', [
        '-y', '-i', clips[i], '-an',
        '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=30,format=yuv420p',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', out,
      ]);
      normalized.push(out);
    }

    // Repite los clips en ciclo hasta cubrir toda la canción.
    const audioSeconds = await getAudioDurationSeconds(params.fullMp3Path);
    const clipSeconds = CLIP_SECONDS * normalized.length;
    const cycles = Math.max(1, Math.ceil(audioSeconds / clipSeconds) + 1);
    const list = Array.from({ length: cycles }, () => normalized)
      .flat()
      .map((f) => `file '${f.replace(/'/g, "'\\''")}'`)
      .join('\n');
    const listPath = path.join(tmp, 'list.txt');
    fs.writeFileSync(listPath, list);

    await execFileAsync('ffmpeg', [
      '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-i', params.fullMp3Path,
      '-map', '0:v:0', '-map', '1:a:0', '-shortest',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', params.outputMp4Path,
    ], { maxBuffer: 1024 * 1024 * 16 });
    return fs.existsSync(params.outputMp4Path) && fs.statSync(params.outputMp4Path).size > 0;
  } catch (err) {
    console.error('Video con IA (OpenRouter) falló, se usa respaldo:', err instanceof Error ? err.message : err);
    return false;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
