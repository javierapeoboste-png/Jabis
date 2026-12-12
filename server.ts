import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import {
  isVerifiedAdmin,
  requireAdmin,
  requireAuth,
  type AuthenticatedRequest,
} from './server/authMiddleware.ts';
import {
  convertAudioBufferToMp3,
  createTruncatedPreviewMp3,
  ensureShowcaseSampleFiles,
} from './server/audioProcessor.ts';
import { generateOriginalJingleMusic, type JingleBrief } from './server/geminiMusic.ts';
import {
  generateJingleWithKieAi,
  isKieConfigured,
  KieApiError,
  recordKieCallback,
  runKieMinimalTest,
  tryGenerateKieMusicVideo,
  type KieCallbackPayload,
} from './server/kieMusic.ts';
import {
  createWatermarkedPreviewVideo,
  renderStudioCommercialVideo,
  VIDEO_PREVIEW_MAX_SECONDS,
} from './server/videoProcessor.ts';
import { renderAiVideoWithAudio } from './server/aiVideo.ts';
import {
  addAdminEmail,
  FULL_AUDIO_DIR,
  PREVIEW_AUDIO_DIR,
  findActivePromotion,
  findOrderByBuyOrder,
  findOrderByToken,
  getOrderRecord,
  getSettings,
  getSongRecord,
  listOrders,
  listSongs,
  markOrderPaidAndUnlockSong,
  markOrderStatus,
  removeAdminEmail,
  resolveSafeAudioPath,
  sanitizeId,
  saveOrderRecord,
  saveSongRecord,
  syncPromotions,
  updateSettings,
} from './server/store.ts';
import {
  commitWebpayTransaction,
  createWebpayTransaction,
  getWebpayTransactionStatus,
} from './server/webpay.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

function getAppBaseUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function streamMediaWithRanges(
  req: Request,
  res: Response,
  filePath: string,
  contentType = 'audio/mpeg',
  downloadFilename?: string,
): void {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Archivo multimedia no encontrado.' });
    return;
  }
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;

  if (downloadFilename) {
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${downloadFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
    );
  }

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = Number.parseInt(parts[0], 10);
    const end = parts[1] ? Number.parseInt(parts[1], 10) : fileSize - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start >= fileSize || end >= fileSize) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': fileSize,
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(res);
}

async function startServer() {
  await ensureShowcaseSampleFiles();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Public health & storefront settings
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'jingle-studio-ai' });
  });

  app.get('/api/settings/public', (_req, res) => {
    const s = getSettings();
    res.json({
      priceClp: s.priceClp,
      salesEnabled: s.salesEnabled,
      discountPercent: s.discountPercent,
      previewDurationSeconds: s.previewDurationSeconds,
      unlockHeadline: s.unlockHeadline,
      unlockDescription: s.unlockDescription,
      musicProvider: s.musicProvider,
      webpayEnvironment: s.webpayEnvironment,
    });
  });

  // Generate AI lyrics + full music via Gemini & Lyria Pro, and physically cut 50s preview on server
  app.post('/api/jingles/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Usuario no autenticado.' });
        return;
      }

      const body = req.body as Partial<JingleBrief>;
      const brandName = String(body.brandName || '').trim();
      const businessDescription = String(body.businessDescription || '').trim();
      const promoType = String(body.promoType || '').trim();
      const musicStyle = String(body.musicStyle || '').trim();
      const mood = String(body.mood || '').trim();

      if (!brandName || !businessDescription || !promoType || !musicStyle || !mood) {
        res.status(400).json({
          error: 'Completa las 4 preguntas del generador antes de crear tu jingle.',
        });
        return;
      }

      const voiceRaw = String(body.voiceType || 'automatica');
      const voiceType: JingleBrief['voiceType'] =
        voiceRaw === 'femenina' ||
        voiceRaw === 'masculina' ||
        voiceRaw === 'duo' ||
        voiceRaw === 'automatica'
          ? voiceRaw
          : 'automatica';

      const brief: JingleBrief = {
        promoType: promoType.slice(0, 80),
        brandName: brandName.slice(0, 120),
        slogan: String(body.slogan || '').trim().slice(0, 180),
        businessDescription: businessDescription.slice(0, 800),
        musicStyle: musicStyle.slice(0, 80),
        customStyle: String(body.customStyle || '').trim().slice(0, 80),
        mood: mood.slice(0, 80),
        keyPhrases: String(body.keyPhrases || '').trim().slice(0, 600),
        voiceType,
      };

      const settings = getSettings();
      const useLyria = settings.musicProvider.toLowerCase().includes('lyria');

      const generated = useLyria
        ? await generateOriginalJingleMusic(brief)
        : await generateJingleWithKieAi(
            brief,
            `${getAppBaseUrl(req)}/api/jingles/kie-callback`,
          );

      const songId = `jng_${crypto.randomBytes(10).toString('hex')}`;
      const fullFilename = `${songId}_full.mp3`;
      const previewFilename = `${songId}_preview.mp3`;
      const fullVideoFilename = `${songId}_full.mp4`;
      const previewVideoFilename = `${songId}_preview.mp4`;
      const fullPath = resolveSafeAudioPath(FULL_AUDIO_DIR, fullFilename);
      const previewPath = resolveSafeAudioPath(PREVIEW_AUDIO_DIR, previewFilename);
      const fullVideoPath = resolveSafeAudioPath(FULL_AUDIO_DIR, fullVideoFilename);
      const previewVideoPath = resolveSafeAudioPath(PREVIEW_AUDIO_DIR, previewVideoFilename);

      await convertAudioBufferToMp3(generated.audioBuffer, generated.ext, fullPath);

      const { fullDuration, previewDuration } = await createTruncatedPreviewMp3(
        fullPath,
        previewPath,
        settings.previewDurationSeconds,
      );

      const styleDisplay =
        brief.musicStyle === 'Otro estilo' && brief.customStyle ? brief.customStyle : brief.musicStyle;

      // Generate synchronized full HD MP4 video + 40s full-frame watermarked preview MP4
      // 1) Video con IA (OpenRouter) + MP3 completo; 2) video de Kie.ai; 3) video de estudio con ffmpeg.
      const aiVideoOk = await renderAiVideoWithAudio({
        fullMp3Path: fullPath,
        outputMp4Path: fullVideoPath,
        brandName: brief.brandName,
        businessDescription: brief.businessDescription,
        musicStyle: styleDisplay,
        mood: brief.mood,
      });

      let kieVideoBuffer: Buffer | null = null;
      if (!aiVideoOk && !useLyria && 'taskId' in generated && 'audioId' in generated && generated.audioId) {
        kieVideoBuffer = await tryGenerateKieMusicVideo({
          taskId: generated.taskId,
          audioId: generated.audioId,
          brandName: brief.brandName,
        });
      }

      if (aiVideoOk) {
        // Ya generado con IA.
      } else if (kieVideoBuffer && kieVideoBuffer.byteLength > 0) {
        fs.writeFileSync(fullVideoPath, kieVideoBuffer);
      } else {
        await renderStudioCommercialVideo({
          fullMp3Path: fullPath,
          outputFullMp4Path: fullVideoPath,
          brandName: brief.brandName,
          title: generated.title,
          styleLabel: styleDisplay,
          slogan: brief.slogan,
        });
      }

      const videoPreviewDuration = await createWatermarkedPreviewVideo({
        fullMp4Path: fullVideoPath,
        previewMp4Path: previewVideoPath,
        maxSeconds: VIDEO_PREVIEW_MAX_SECONDS,
      });

      const createdAt = new Date().toISOString();
      saveSongRecord({
        id: songId,
        userId: uid,
        brandName: brief.brandName,
        title: generated.title,
        musicStyle: styleDisplay,
        voiceType: brief.voiceType,
        fullFilename,
        previewFilename,
        fullVideoFilename,
        previewVideoFilename,
        fullDuration,
        previewDuration,
        videoPreviewDuration,
        isUnlocked: false,
        unlockedOrderId: null,
        unlockedAt: null,
        createdAt,
      });

      res.json({
        songId,
        title: generated.title,
        lyrics: generated.lyrics,
        previewDuration,
        fullDuration,
        hasVideo: true,
        videoPreviewDuration,
        previewUrl: `/api/audio/preview/${songId}`,
        videoPreviewUrl: `/api/video/preview/${songId}`,
      });
    } catch (err) {
      if (err instanceof KieApiError) {
        const status = err.httpStatus >= 400 && err.httpStatus < 600 ? err.httpStatus : 502;
        res.status(status).json({
          error: err.message,
          kieHttpStatus: err.httpStatus,
          kieResponse: err.responseBody,
        });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Error generando el jingle con IA.';
      const status = msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY') ? 403 : 500;
      res.status(status).json({ error: msg });
    }
  });

  // Kie.ai asynchronous webhook callback
  app.post('/api/jingles/kie-callback', (req: Request, res: Response) => {
    try {
      recordKieCallback(req.body as KieCallbackPayload);
      res.status(200).json({ received: true });
    } catch {
      res.status(200).json({ received: false });
    }
  });

  // Physically truncated 50-second preview stream
  app.get('/api/audio/preview/:songId', (req: Request, res: Response) => {
    try {
      const songId = sanitizeId(String(req.params.songId || ''));
      const song = getSongRecord(songId);
      if (!song) {
        res.status(404).json({ error: 'Vista previa no encontrada.' });
        return;
      }
      const previewPath = resolveSafeAudioPath(PREVIEW_AUDIO_DIR, song.previewFilename);
      streamMediaWithRanges(req, res, previewPath, 'audio/mpeg');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Solicitud inválida' });
    }
  });

  // Physically truncated 40-second watermarked video preview stream
  app.get('/api/video/preview/:songId', (req: Request, res: Response) => {
    try {
      const songId = sanitizeId(String(req.params.songId || ''));
      const song = getSongRecord(songId);
      if (!song || !song.previewVideoFilename) {
        res.status(404).json({ error: 'Vista previa de video no encontrada.' });
        return;
      }
      const previewVideoPath = resolveSafeAudioPath(PREVIEW_AUDIO_DIR, song.previewVideoFilename);
      streamMediaWithRanges(req, res, previewVideoPath, 'video/mp4');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Solicitud inválida' });
    }
  });

  // Protected full MP3 stream (requires Firebase Bearer token + ownership/admin + Webpay paid status)
  app.get('/api/audio/full/:songId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const songId = sanitizeId(String(req.params.songId || ''));
      const song = getSongRecord(songId);
      if (!song) {
        res.status(404).json({ error: 'Jingle no encontrado.' });
        return;
      }
      const isOwner = song.userId === req.authUser?.uid;
      if (!isOwner && !isVerifiedAdmin(req.authUser)) {
        res.status(403).json({ error: 'No tienes permiso para acceder a este audio.' });
        return;
      }
      if (!song.isUnlocked && !isVerifiedAdmin(req.authUser)) {
        res.status(402).json({
          error: 'Este jingle aún no ha sido desbloqueado mediante pago verificado en Webpay.',
        });
        return;
      }
      const fullPath = resolveSafeAudioPath(FULL_AUDIO_DIR, song.fullFilename);
      streamMediaWithRanges(req, res, fullPath, 'audio/mpeg');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Solicitud inválida' });
    }
  });

  // Protected full MP4 video stream (clean, no watermark, requires Webpay verified payment)
  app.get('/api/video/full/:songId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const songId = sanitizeId(String(req.params.songId || ''));
      const song = getSongRecord(songId);
      if (!song || !song.fullVideoFilename) {
        res.status(404).json({ error: 'Video completo no encontrado.' });
        return;
      }
      const isOwner = song.userId === req.authUser?.uid;
      if (!isOwner && !isVerifiedAdmin(req.authUser)) {
        res.status(403).json({ error: 'No tienes permiso para acceder a este video.' });
        return;
      }
      if (!song.isUnlocked && !isVerifiedAdmin(req.authUser)) {
        res.status(402).json({
          error: 'Este video aún no ha sido desbloqueado mediante pago verificado en Webpay.',
        });
        return;
      }
      const fullVideoPath = resolveSafeAudioPath(FULL_AUDIO_DIR, song.fullVideoFilename);
      streamMediaWithRanges(req, res, fullVideoPath, 'video/mp4');
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Solicitud inválida' });
    }
  });

  // Protected full MP3 download
  app.get('/api/audio/download/:songId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const songId = sanitizeId(String(req.params.songId || ''));
      const song = getSongRecord(songId);
      if (!song) {
        res.status(404).json({ error: 'Jingle no encontrado.' });
        return;
      }
      const isOwner = song.userId === req.authUser?.uid;
      if (!isOwner && !isVerifiedAdmin(req.authUser)) {
        res.status(403).json({ error: 'No tienes permiso para descargar este archivo.' });
        return;
      }
      if (!song.isUnlocked && !isVerifiedAdmin(req.authUser)) {
        res.status(402).json({
          error: 'Debes completar el pago verificado para descargar el MP3 completo.',
        });
        return;
      }
      const fullPath = resolveSafeAudioPath(FULL_AUDIO_DIR, song.fullFilename);
      const filename = `${song.brandName}_${song.title}.mp3`;
      streamMediaWithRanges(req, res, fullPath, 'audio/mpeg', filename);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Solicitud inválida' });
    }
  });

  // Protected full MP4 video download (clean, without watermark)
  app.get('/api/video/download/:songId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const songId = sanitizeId(String(req.params.songId || ''));
      const song = getSongRecord(songId);
      if (!song || !song.fullVideoFilename) {
        res.status(404).json({ error: 'Video completo no encontrado.' });
        return;
      }
      const isOwner = song.userId === req.authUser?.uid;
      if (!isOwner && !isVerifiedAdmin(req.authUser)) {
        res.status(403).json({ error: 'No tienes permiso para descargar este video.' });
        return;
      }
      if (!song.isUnlocked && !isVerifiedAdmin(req.authUser)) {
        res.status(402).json({
          error: 'Debes completar el pago verificado para descargar el video MP4 completo sin marca de agua.',
        });
        return;
      }
      const fullVideoPath = resolveSafeAudioPath(FULL_AUDIO_DIR, song.fullVideoFilename);
      const filename = `${song.brandName}_${song.title}_video.mp4`;
      streamMediaWithRanges(req, res, fullVideoPath, 'video/mp4', filename);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Solicitud inválida' });
    }
  });

  // Create Webpay Plus Transaction (authoritative server pricing)
  app.post('/api/payments/webpay/create', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.authUser?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Debes iniciar sesión para comprar.' });
        return;
      }
      const settings = getSettings();
      if (!settings.salesEnabled) {
        res.status(403).json({ error: 'Las ventas están pausadas temporalmente por el administrador.' });
        return;
      }

      const songId = sanitizeId(String(req.body?.songId || ''));
      const promoCodeInput = String(req.body?.promotionCode || '').trim().slice(0, 40);
      const song = getSongRecord(songId);
      if (!song) {
        res.status(404).json({ error: 'El jingle seleccionado no existe en el servidor.' });
        return;
      }
      if (song.userId !== uid && !isVerifiedAdmin(req.authUser)) {
        res.status(403).json({ error: 'Solo el propietario del jingle puede comprarlo.' });
        return;
      }
      if (song.isUnlocked) {
        res.status(400).json({ error: 'Este jingle ya se encuentra desbloqueado.' });
        return;
      }

      let discountApplied = settings.discountPercent;
      let appliedCode = '';
      if (promoCodeInput) {
        const promo = findActivePromotion(promoCodeInput);
        if (!promo) {
          res.status(400).json({ error: 'El código promocional ingresado no es válido o está inactivo.' });
          return;
        }
        discountApplied = Math.max(discountApplied, promo.discountPercent);
        appliedCode = promo.code;
      }

      const finalAmount = Math.max(
        50,
        Math.round(settings.priceClp * (1 - discountApplied / 100)),
      );

      const orderId = `ord_${crypto.randomBytes(8).toString('hex')}`;
      // Transbank buyOrder max 26 chars
      const buyOrder = `JSA-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`.slice(0, 26);
      const sessionId = `usr_${uid.slice(0, 20)}`;
      const returnUrl = `${getAppBaseUrl(req)}/api/payments/webpay/return`;

      const webpay = await createWebpayTransaction({
        buyOrder,
        sessionId,
        amount: finalAmount,
        returnUrl,
      });

      const now = new Date().toISOString();
      saveOrderRecord({
        id: orderId,
        buyOrder,
        userId: uid,
        songId: song.id,
        brandName: song.brandName,
        songTitle: song.title,
        amount: finalAmount,
        discountApplied,
        promotionCode: appliedCode,
        status: 'pending',
        webpayToken: webpay.token,
        webpayUrl: webpay.url,
        authorizationCode: null,
        cardLast4: null,
        paymentTypeCode: null,
        receiptSignature: null,
        createdAt: now,
        updatedAt: now,
      });

      res.json({
        orderId,
        buyOrder,
        amount: finalAmount,
        discountApplied,
        promotionCode: appliedCode,
        webpayUrl: webpay.url,
        webpayToken: webpay.token,
        environment: webpay.environment,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'No se pudo iniciar la transacción con Webpay Plus.',
      });
    }
  });

  // Transbank Webpay Plus return handler (accepts both POST and GET callbacks from Transbank)
  const handleWebpayReturn = async (req: Request, res: Response) => {
    const tokenWs = String(req.body?.token_ws || req.query?.token_ws || '').trim();
    const tbkToken = String(req.body?.TBK_TOKEN || req.query?.TBK_TOKEN || '').trim();
    const tbkOrdenCompra = String(req.body?.TBK_ORDEN_COMPRA || req.query?.TBK_ORDEN_COMPRA || '').trim();

    try {
      // User aborted/cancelled inside Transbank flow
      if (!tokenWs && tbkToken) {
        const cancelledOrder =
          findOrderByToken(tbkToken) ||
          (tbkOrdenCompra ? findOrderByBuyOrder(tbkOrdenCompra) : null);
        if (cancelledOrder) {
          markOrderStatus(cancelledOrder.id, 'cancelled');
          res.redirect(
            `/?paymentStatus=cancelled&orderId=${encodeURIComponent(cancelledOrder.id)}&songId=${encodeURIComponent(cancelledOrder.songId)}`,
          );
          return;
        }
        res.redirect('/?paymentStatus=cancelled');
        return;
      }

      if (!tokenWs) {
        res.redirect('/?paymentStatus=error&reason=missing_token');
        return;
      }

      const existingOrder = findOrderByToken(tokenWs);
      if (!existingOrder) {
        res.redirect('/?paymentStatus=error&reason=order_not_found');
        return;
      }

      // Already committed idempotently
      if (existingOrder.status === 'paid') {
        res.redirect(
          `/?paymentStatus=success&orderId=${encodeURIComponent(existingOrder.id)}&songId=${encodeURIComponent(existingOrder.songId)}`,
        );
        return;
      }

      const commitResult = await commitWebpayTransaction(tokenWs);
      const isAuthorized =
        commitResult.response_code === 0 && commitResult.status === 'AUTHORIZED';

      if (isAuthorized) {
        const authCode = commitResult.authorization_code || 'AUTH';
        const cardLast4 = commitResult.card_detail?.card_number || '';
        const paymentTypeCode = commitResult.payment_type_code || '';
        const { order } = markOrderPaidAndUnlockSong({
          orderId: existingOrder.id,
          authorizationCode: authCode,
          cardLast4,
          paymentTypeCode,
        });

        res.redirect(
          `/?paymentStatus=success&orderId=${encodeURIComponent(order.id)}&songId=${encodeURIComponent(order.songId)}`,
        );
        return;
      }

      markOrderStatus(existingOrder.id, 'failed');
      res.redirect(
        `/?paymentStatus=rejected&orderId=${encodeURIComponent(existingOrder.id)}&songId=${encodeURIComponent(existingOrder.songId)}`,
      );
    } catch {
      res.redirect('/?paymentStatus=error&reason=commit_failed');
    }
  };

  app.post('/api/payments/webpay/return', handleWebpayReturn);
  app.get('/api/payments/webpay/return', handleWebpayReturn);

  // Query purchase & unlock status (and sync verified Webpay receipt to client Firestore)
  app.get('/api/payments/webpay/status/:orderId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const orderId = sanitizeId(String(req.params.orderId || ''));
      let order = getOrderRecord(orderId);
      if (!order) {
        res.status(404).json({ error: 'Orden no encontrada.' });
        return;
      }
      if (order.userId !== req.authUser?.uid && !isVerifiedAdmin(req.authUser)) {
        res.status(403).json({ error: 'No autorizado para consultar esta orden.' });
        return;
      }

      let liveTransbankStatus: unknown = null;
      if (order.webpayToken && order.status === 'pending') {
        try {
          const tbkStatus = await getWebpayTransactionStatus(order.webpayToken);
          liveTransbankStatus = tbkStatus;
          if (tbkStatus.response_code === 0 && tbkStatus.status === 'AUTHORIZED') {
            const committed = markOrderPaidAndUnlockSong({
              orderId: order.id,
              authorizationCode: tbkStatus.authorization_code || 'AUTH',
              cardLast4: tbkStatus.card_detail?.card_number || '',
              paymentTypeCode: tbkStatus.payment_type_code || '',
            });
            order = committed.order;
          }
        } catch {
          // Transaction may still be awaiting card entry in Transbank
        }
      }

      const song = getSongRecord(order.songId);
      res.json({
        order,
        songUnlocked: Boolean(song?.isUnlocked),
        liveTransbankStatus,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error consultando orden' });
    }
  });

  // Check current user's server-verified song ownership & unlock status
  app.get('/api/jingles/:songId/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const songId = sanitizeId(String(req.params.songId || ''));
      const song = getSongRecord(songId);
      if (!song) {
        res.status(404).json({ error: 'Jingle no encontrado.' });
        return;
      }
      if (song.userId !== req.authUser?.uid && !isVerifiedAdmin(req.authUser)) {
        res.status(403).json({ error: 'No autorizado.' });
        return;
      }
      res.json({
        songId: song.id,
        isUnlocked: song.isUnlocked,
        previewDuration: song.previewDuration,
        fullDuration: song.fullDuration,
        unlockedOrderId: song.unlockedOrderId,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Solicitud inválida' });
    }
  });

  // Admin API endpoints
  app.get('/api/admin/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const songs = listSongs();
    const orders = listOrders();
    const paidOrders = orders.filter((o) => o.status === 'paid');
    const pendingOrders = orders.filter((o) => o.status === 'pending');
    const revenueClp = paidOrders.reduce((sum, o) => sum + o.amount, 0);
    const uniqueUsers = new Set([...songs.map((s) => s.userId), ...orders.map((o) => o.userId)]);

    res.json({
      metrics: {
        totalSongs: songs.length,
        totalClients: uniqueUsers.size,
        completedSales: paidOrders.length,
        revenueClp,
        pendingOrders: pendingOrders.length,
      },
      songs,
      orders,
      settings: getSettings(),
    });
  });

  app.post('/api/admin/settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const updated = updateSettings({
      priceClp: typeof body.priceClp === 'number' ? body.priceClp : undefined,
      salesEnabled: typeof body.salesEnabled === 'boolean' ? body.salesEnabled : undefined,
      discountPercent: typeof body.discountPercent === 'number' ? body.discountPercent : undefined,
      previewDurationSeconds:
        typeof body.previewDurationSeconds === 'number' ? body.previewDurationSeconds : undefined,
      unlockHeadline: typeof body.unlockHeadline === 'string' ? body.unlockHeadline.slice(0, 160) : undefined,
      unlockDescription:
        typeof body.unlockDescription === 'string' ? body.unlockDescription.slice(0, 400) : undefined,
      musicProvider: typeof body.musicProvider === 'string' ? body.musicProvider.slice(0, 80) : undefined,
      webpayEnvironment:
        body.webpayEnvironment === 'production' || body.webpayEnvironment === 'integration'
          ? body.webpayEnvironment
          : undefined,
    });

    if (Array.isArray(body.promotions)) {
      syncPromotions(body.promotions);
    }

    res.json({ settings: updated });
  });

  app.post('/api/admin/promotions/sync', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const promos = Array.isArray(req.body?.promotions) ? req.body.promotions : [];
    syncPromotions(promos);
    res.json({ ok: true });
  });

  app.post('/api/admin/admins/sync', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const action = req.body?.action;
    const email = String(req.body?.email || '').trim();
    if (action === 'add' && email) addAdminEmail(email);
    if (action === 'remove' && email) removeAdminEmail(email);
    res.json({ ok: true });
  });

  app.get('/api/admin/tech-status', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const settings = getSettings();
    const hasKieKey = isKieConfigured();
    const hasGeminiKey = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    );
    const hasWebpayProdCreds = Boolean(
      process.env.WEBPAY_COMMERCE_CODE && process.env.WEBPAY_API_KEY,
    );

    let firebaseProjectId = '';
    let firestoreDatabaseId = '';
    try {
      const cfg = JSON.parse(
        fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8'),
      ) as { projectId?: string; firestoreDatabaseId?: string };
      firebaseProjectId = cfg.projectId || '';
      firestoreDatabaseId = cfg.firestoreDatabaseId || '';
    } catch {
      // ignore
    }

    const useLyria = settings.musicProvider.toLowerCase().includes('lyria');

    res.json({
      musicProvider: {
        name: settings.musicProvider,
        models: useLyria
          ? ['gemini-4-hydrogen', 'lyria-3-pro-preview']
          : ['ai-music-api/generate', 'internal:V6', 'gemini-4-hydrogen'],
        configured: useLyria ? hasGeminiKey : hasKieKey,
        kieConfigured: hasKieKey,
        geminiConfigured: hasGeminiKey,
      },
      webpay: {
        environment:
          process.env.WEBPAY_ENV === 'production' && hasWebpayProdCreds
            ? 'production'
            : 'integration',
        productionCredentialsPresent: hasWebpayProdCreds,
        integrationReady: true,
      },
      firebase: {
        projectId: firebaseProjectId,
        firestoreDatabaseId,
        configured: Boolean(firebaseProjectId),
      },
    });
  });

  app.post('/api/admin/kie-minimal-test', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await runKieMinimalTest();
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error ejecutando prueba mínima de Kie.ai.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // Never serve /storage directly
  app.use('/storage', (_req, res) => {
    res.status(403).json({ error: 'Acceso directo denegado.' });
  });

  // Cliente y admin son HTML autocontenidos (JS y CSS incluidos): sin Vite en ejecución.
  const publicDir = path.resolve(process.cwd(), 'public');
  app.use(express.static(publicDir));
  app.get(['/admin', '/admin/', '/admin/admin.html'], (_req, res) => {
    res.sendFile(path.resolve(process.cwd(), 'admin', 'admin.html'));
  });
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.resolve(process.cwd(), 'index.html'));
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Jingle Studio AI escuchando en http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error fatal al iniciar servidor:', err);
  process.exit(1);
});
