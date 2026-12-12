import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { getAudioDurationSeconds } from './audioProcessor.ts';

const execFileAsync = promisify(execFile);

export const VIDEO_PREVIEW_MAX_SECONDS = 40;

const FONT_PATH = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf';
const STUDIO_BG_VIDEO = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'AaJnpYlQxXJ92cLNhMDmcw-AaJnpYlQe9MjRVojXcJQuw_9d4810a4.mp4',
);
const STUDIO_LOGO_PNG = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'file_0000000037d8820eb7d332a905a96370_f3653883.png',
);

function escapeDrawtext(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

export async function renderStudioCommercialVideo(params: {
  fullMp3Path: string;
  outputFullMp4Path: string;
  brandName: string;
  title: string;
  styleLabel: string;
  slogan?: string;
}): Promise<number> {
  const safeBrand = escapeDrawtext(params.brandName.slice(0, 42) || 'Tu Marca');
  const safeTitle = escapeDrawtext(params.title.slice(0, 56) || 'Jingle Original');
  const safeStyle = escapeDrawtext(params.styleLabel.slice(0, 38) || 'Pop comercial');
  const safeSlogan = escapeDrawtext((params.slogan || '').slice(0, 64));

  const hasBgVideo = fs.existsSync(STUDIO_BG_VIDEO);
  const hasLogo = fs.existsSync(STUDIO_LOGO_PNG);
  const hasFont = fs.existsSync(FONT_PATH);
  const fontArg = hasFont ? `fontfile=${FONT_PATH}:` : '';

  const inputs: string[] = [];
  if (hasBgVideo) {
    inputs.push('-stream_loop', '-1', '-i', STUDIO_BG_VIDEO);
  } else {
    inputs.push('-f', 'lavfi', '-i', 'color=c=#111329:s=1280x720:r=24');
  }
  // Input 1: master MP3 audio
  inputs.push('-i', params.fullMp3Path);
  if (hasLogo) {
    // Input 2: official logo badge
    inputs.push('-i', STUDIO_LOGO_PNG);
  }

  const filterParts: string[] = [];
  if (hasBgVideo) {
    filterParts.push(
      '[0:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,eq=brightness=-0.18:saturation=1.18,drawbox=x=0:y=0:w=iw:h=ih:color=#111329@0.48:t=fill[bg]',
    );
  } else {
    filterParts.push('[0:v]format=yuv420p[bg]');
  }

  filterParts.push(
    '[1:a]showwaves=s=1120x150:mode=cline:colors=#6366F1|#8B5CF6|#F8FAFF:rate=24,format=yuva420p[waves]',
  );
  filterParts.push('[bg][waves]overlay=(W-w)/2:H-205[withwaves]');

  let currentLabel = '[withwaves]';
  if (hasLogo) {
    filterParts.push('[2:v]scale=170:-1[logo]');
    filterParts.push(`${currentLabel}[logo]overlay=44:34[withlogo]`);
    currentLabel = '[withlogo]';
  }

  const drawCommands: string[] = [
    `drawtext=${fontArg}text='${safeBrand}':fontcolor=#F8FAFF:fontsize=56:shadowcolor=#090B1A@0.9:shadowx=2:shadowy=3:x=(w-text_w)/2:y=165`,
    `drawtext=${fontArg}text='${safeTitle}':fontcolor=#E0E7FF:fontsize=28:shadowcolor=#090B1A@0.85:shadowx=1:shadowy=2:x=(w-text_w)/2:y=242`,
    `drawtext=${fontArg}text='${safeStyle}':fontcolor=#A78BFA:fontsize=22:shadowcolor=#090B1A@0.85:shadowx=1:shadowy=2:x=(w-text_w)/2:y=292`,
  ];

  if (safeSlogan) {
    drawCommands.push(
      `drawtext=${fontArg}text='${safeSlogan}':fontcolor=#CBD5E1:fontsize=22:shadowcolor=#090B1A@0.85:shadowx=1:shadowy=2:x=(w-text_w)/2:y=338`,
    );
  }

  filterParts.push(`${currentLabel}${drawCommands.join(',')}[v]`);

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      ...inputs,
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[v]',
      '-map',
      '1:a',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '44100',
      '-movflags',
      '+faststart',
      '-shortest',
      params.outputFullMp4Path,
    ],
    { maxBuffer: 20 * 1024 * 1024 },
  );

  return getAudioDurationSeconds(params.outputFullMp4Path);
}

/**
 * Cuts the first 40 seconds of the video and stamps a full-frame tiled watermark
 * across the entire video frame ("marca de agua por todo el vídeo").
 */
export async function createWatermarkedPreviewVideo(params: {
  fullMp4Path: string;
  previewMp4Path: string;
  maxSeconds?: number;
}): Promise<number> {
  const clampedMax = Math.max(
    10,
    Math.min(VIDEO_PREVIEW_MAX_SECONDS, Math.round(params.maxSeconds ?? VIDEO_PREVIEW_MAX_SECONDS)),
  );
  const fullDuration = await getAudioDurationSeconds(params.fullMp4Path);
  const effectiveDuration =
    fullDuration > 0 ? Math.min(clampedMax, fullDuration) : clampedMax;
  const fadeStart = Math.max(0, effectiveDuration - 1.5).toFixed(2);

  const hasFont = fs.existsSync(FONT_PATH);
  const fontArg = hasFont ? `fontfile=${FONT_PATH}:` : '';

  const wmText = escapeDrawtext('JINGLE STUDIO AI · VISTA PREVIA');
  const centerBanner = escapeDrawtext('VISTA PREVIA 40S · SIN LICENCIA COMERCIAL');

  // 3 columns x 4 rows tiled watermark covering the entire frame dynamically via w & h
  const xPositions = ['w*0.04', 'w*0.36', 'w*0.68'];
  const yPositions = ['h*0.08', 'h*0.31', 'h*0.56', 'h*0.80'];

  const wmDraws: string[] = [];
  for (let row = 0; row < yPositions.length; row++) {
    for (let col = 0; col < xPositions.length; col++) {
      const xOffset = row % 2 === 1 ? `${xPositions[col]}+w*0.03` : xPositions[col];
      wmDraws.push(
        `drawtext=${fontArg}text='${wmText}':fontcolor=white@0.28:fontsize=h*0.034:shadowcolor=black@0.35:shadowx=1:shadowy=1:x=${xOffset}:y=${yPositions[row]}`,
      );
    }
  }

  // Prominent center translucent band so watermark protection is unmistakable
  wmDraws.push(
    `drawtext=${fontArg}text='${centerBanner}':fontcolor=white@0.68:fontsize=h*0.038:box=1:boxcolor=#111329@0.55:boxborderw=14:x=(w-text_w)/2:y=(h-text_h)/2`,
  );

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-i',
      params.fullMp4Path,
      '-t',
      String(clampedMax),
      '-vf',
      wmDraws.join(','),
      '-af',
      `afade=t=out:st=${fadeStart}:d=1.5`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '24',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      params.previewMp4Path,
    ],
    { maxBuffer: 20 * 1024 * 1024 },
  );

  const previewDur = await getAudioDurationSeconds(params.previewMp4Path);
  return previewDur || effectiveDuration;
}
