/**
 * Firebase Cloud Functions reference module for deploying JINGLE STUDIO AI
 * backend endpoints directly to Google Cloud Functions / Firebase Functions v2.
 *
 * In AI Studio preview & Node runtime, these exact handlers run inside server.ts.
 */
export const cloudFunctionsArchitecture = {
  runtime: 'nodejs22',
  region: 'southamerica-east1',
  endpoints: [
    'generateJingle (Gemini 4 Hydrogen + Lyria 3 Pro + FFmpeg 50s preview cutter)',
    'streamPreviewAudio (serves 50-second truncated preview from Storage)',
    'streamFullAudio (verifies Firebase ID Token + Webpay AUTHORIZED order before streaming)',
    'createWebpayTransaction (Transbank Webpay Plus SDK tx.create)',
    'commitWebpayTransaction (Transbank Webpay Plus SDK tx.commit + Firestore Atomic Unlock)',
  ],
};
