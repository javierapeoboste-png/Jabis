import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { BackgroundVideo } from './components/BackgroundVideo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExamplesShowcase } from './components/ExamplesShowcase';
import { Header, OFFICIAL_LOGO_SRC, type AppView } from './components/Header';
import { HowItWorks } from './components/HowItWorks';
import { JinglePlayerAndCheckout } from './components/JinglePlayerAndCheckout';
import { JingleWizard } from './components/JingleWizard';
import { LandingHero } from './components/LandingHero';
import { MyJinglesView } from './components/MyJinglesView';
import {
  db,
  formatFriendlyError,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  syncUserProfile,
  type CommercialSettings,
  type SongRecord,
} from './lib/firebase';
import { generateJingleWithAI } from './lib/generator';
import { verifyAndSyncOrderStatus } from './lib/payment';
import { INITIAL_WIZARD_ANSWERS, type WizardAnswers } from './lib/questions';

const DEFAULT_COMMERCIAL_SETTINGS: CommercialSettings = {
  priceClp: 19900,
  salesEnabled: true,
  discountPercent: 0,
  previewDurationSeconds: 50,
  unlockHeadline: '¡Tu jingle está listo!',
  unlockDescription:
    'Ya puedes escuchar una parte de tu canción. Desbloquea la versión completa y haz que tu marca suene en todas partes.',
  musicProvider: 'Kie.ai ai-music-api/generate (V6)',
  webpayEnvironment: 'integration',
};

function StudioShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [view, setView] = useState<AppView>('landing');
  const [answers, setAnswers] = useState<WizardAnswers>(INITIAL_WIZARD_ANSWERS);
  const [activeSong, setActiveSong] = useState<SongRecord | null>(null);
  const [settings, setSettings] = useState<CommercialSettings>(DEFAULT_COMMERCIAL_SETTINGS);

  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [paymentBanner, setPaymentBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Load commercial settings (Firestore first, fallback to server API)
  const loadSettings = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'settings', 'commercial'));
      if (snap.exists()) {
        setSettings((prev) => ({ ...prev, ...(snap.data() as Partial<CommercialSettings>) }));
        return;
      }
    } catch {
      // Fallback to server API
    }
    try {
      const res = await fetch('/api/settings/public');
      if (res.ok) {
        const data = (await res.json()) as Partial<CommercialSettings>;
        setSettings((prev) => ({ ...prev, ...data }));
      }
    } catch {
      // keep defaults
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  // Auth listener
  useEffect(() => {
    const unsub = subscribeToAuth((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void syncUserProfile(nextUser).catch(() => undefined);
      }
    });
    return unsub;
  }, []);

  // Handle Webpay Plus return query params (?paymentStatus=...&orderId=...&songId=...)
  useEffect(() => {
    if (!authReady) return;
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get('paymentStatus');
    const orderId = params.get('orderId');
    const songId = params.get('songId');
    if (!paymentStatus) return;

    const cleanUrl = () => {
      window.history.replaceState({}, document.title, window.location.pathname);
    };

    if (!user) {
      setView('library');
      setPaymentBanner({
        type: 'warning',
        text: 'Inicia sesión con tu cuenta de Google para verificar y desbloquear tu compra.',
      });
      return;
    }

    const syncAfterWebpay = async () => {
      try {
        if (orderId) {
          await verifyAndSyncOrderStatus(orderId);
        }
        if (songId) {
          const songSnap = await getDoc(doc(db, 'songs', songId));
          if (songSnap.exists()) {
            const loaded = songSnap.data() as SongRecord;
            setActiveSong(loaded);
            setView('studio');
          }
        }
        if (paymentStatus === 'success') {
          setPaymentBanner({
            type: 'success',
            text: 'Pago confirmado por Transbank Webpay Plus. Tu jingle completo ya está desbloqueado para escuchar y descargar en MP3.',
          });
        } else if (paymentStatus === 'cancelled') {
          setPaymentBanner({
            type: 'warning',
            text: 'Cancelaste el proceso de pago en Webpay. Tu vista previa sigue disponible cuando quieras desbloquearla.',
          });
        } else {
          setPaymentBanner({
            type: 'error',
            text: 'El pago fue rechazado o no pudo completarse en Webpay Plus. Intenta nuevamente con otro medio de pago.',
          });
        }
      } catch (err) {
        setPaymentBanner({
          type: 'error',
          text: err instanceof Error ? err.message : 'Error verificando el resultado de Webpay.',
        });
      } finally {
        cleanUrl();
      }
    };

    void syncAfterWebpay();
  }, [authReady, user]);

  const handleNavigate = (targetView: AppView, anchorId?: string) => {
    setGenerationError(null);
    setView(targetView);
    if (anchorId) {
      window.setTimeout(() => {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSignIn = async (): Promise<User | null> => {
    try {
      setGenerationError(null);
      return await signInWithGoogle();
    } catch (err) {
      setGenerationError(
        formatFriendlyError(err, 'No se pudo completar el inicio de sesión.'),
      );
      return null;
    }
  };

  const handleGenerate = async () => {
    setGenerationError(null);
    setPaymentBanner(null);
    setIsGenerating(true);
    try {
      const createdSong = await generateJingleWithAI(answers);
      setActiveSong(createdSong);
      setView('studio');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setGenerationError(
        formatFriendlyError(
          err,
          'Ocurrió un error al generar el jingle. Revisa los datos e intenta nuevamente.',
        ),
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col text-[#F8FAFF]">
      {/* Video mounted once at root level so it NEVER stops across navigation, forms, generation, or audio */}
      <BackgroundVideo />

      <div className="relative z-10 flex-1 flex flex-col">
        <Header activeView={view} onNavigate={handleNavigate} />

        <main className="flex-1">
          {view === 'landing' && (
            <>
              <LandingHero
                onCreateClick={() => handleNavigate('wizard')}
                onListenExamplesClick={() => handleNavigate('landing', 'ejemplos')}
              />
              <HowItWorks onStartClick={() => handleNavigate('wizard')} />
              <ExamplesShowcase />
            </>
          )}

          {view === 'wizard' && (
            <JingleWizard
              answers={answers}
              user={user}
              isGenerating={isGenerating}
              errorMessage={generationError}
              onChangeAnswers={setAnswers}
              onSignInRequest={handleSignIn}
              onSubmitGenerate={handleGenerate}
              onBackHome={() => handleNavigate('landing', 'inicio')}
            />
          )}

          {view === 'studio' && activeSong && (
            <JinglePlayerAndCheckout
              song={activeSong}
              settings={settings}
              paymentBanner={paymentBanner}
              onCreateAnother={() => {
                setAnswers(INITIAL_WIZARD_ANSWERS);
                setPaymentBanner(null);
                handleNavigate('wizard');
              }}
            />
          )}

          {view === 'library' && (
            <MyJinglesView
              user={user}
              authReady={authReady}
              onSignIn={handleSignIn}
              onSignOut={signOutUser}
              onOpenSong={(song) => {
                setPaymentBanner(null);
                setActiveSong(song);
                setView('studio');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onCreateNew={() => handleNavigate('wizard')}
            />
          )}
        </main>

        <footer className="border-t border-[#F8FAFF]/10 bg-[#111329]/70 backdrop-blur-md py-8 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src={OFFICIAL_LOGO_SRC}
                alt="Jingle Studio AI"
                referrerPolicy="no-referrer"
                className="h-7 w-auto object-contain"
              />
              <span className="text-xs text-[#F8FAFF]/55">
                © {new Date().getFullYear()} Jingle Studio AI · Creación musical publicitaria
              </span>
            </div>
            <div className="flex items-center gap-6 text-xs text-[#F8FAFF]/65">
              <button
                type="button"
                onClick={() => handleNavigate('wizard')}
                className="hover:text-[#F8FAFF] cursor-pointer"
              >
                Crear jingle
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('library')}
                className="hover:text-[#F8FAFF] cursor-pointer"
              >
                Mis jingles
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioShell />
    </ErrorBoundary>
  );
}
