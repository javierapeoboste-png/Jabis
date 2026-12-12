import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles, Volume2 } from 'lucide-react';
import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  MOOD_OPTIONS,
  MUSIC_STYLE_OPTIONS,
  PROMO_TYPE_OPTIONS,
  VOICE_OPTIONS,
  validateStep,
  type WizardAnswers,
} from '../lib/questions';

interface JingleWizardProps {
  answers: WizardAnswers;
  user: User | null;
  isGenerating: boolean;
  errorMessage: string | null;
  onChangeAnswers: (next: WizardAnswers) => void;
  onSignInRequest: () => Promise<User | null>;
  onSubmitGenerate: () => Promise<void>;
  onBackHome: () => void;
}

const GENERATION_STAGES = [
  'Escribiendo letra publicitaria original con el nombre de tu marca...',
  'Componiendo melodía, armonías e instrumentación en el estilo elegido...',
  'Sintetizando voz cantada y masterizando tu pista completa...',
  'Creando vista previa de 50 segundos en el servidor seguro...',
];

export function JingleWizard({
  answers,
  user,
  isGenerating,
  errorMessage,
  onChangeAnswers,
  onSignInRequest,
  onSubmitGenerate,
  onBackHome,
}: JingleWizardProps) {
  const [step, setStep] = useState(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [stageIndex, setStageIndex] = useState(0);

  const handleNext = () => {
    const err = validateStep(step, answers);
    if (err) {
      setStepError(err);
      return;
    }
    setStepError(null);
    setStep((s) => Math.min(4, s + 1));
  };

  const handlePrev = () => {
    setStepError(null);
    if (step === 1) {
      onBackHome();
      return;
    }
    setStep((s) => Math.max(1, s - 1));
  };

  const handleGenerate = async () => {
    const err = validateStep(4, answers);
    if (err) {
      setStepError(err);
      return;
    }
    setStepError(null);

    if (!user) {
      const logged = await onSignInRequest();
      if (!logged) {
        setStepError('Necesitas iniciar sesión con Google para guardar y generar tu jingle.');
        return;
      }
    }

    setStageIndex(0);
    const timer = window.setInterval(() => {
      setStageIndex((prev) => (prev < GENERATION_STAGES.length - 1 ? prev + 1 : prev));
    }, 5500);

    try {
      await onSubmitGenerate();
    } finally {
      window.clearInterval(timer);
    }
  };

  if (isGenerating) {
    return (
      <section className="py-16 sm:py-24 px-4 sm:px-6 max-w-2xl mx-auto">
        <div className="rounded-3xl border border-[#8B5CF6]/35 bg-[#111329]/85 backdrop-blur-xl p-8 sm:p-12 text-center shadow-2xl shadow-[#4338CA]/30">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#4338CA] to-[#8B5CF6] flex items-center justify-center mx-auto mb-6">
            <Loader2 className="w-8 h-8 text-[#F8FAFF] animate-spin" />
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFF] mb-3">
            Produciendo el jingle de {answers.brandName}
          </h2>
          <p className="text-sm sm:text-base text-[#F8FAFF]/75 mb-8">
            {GENERATION_STAGES[stageIndex]}
          </p>

          <div className="flex items-end justify-center gap-1.5 h-10 mb-6">
            {[0.4, 0.8, 0.6, 1, 0.7, 0.9, 0.5, 0.85, 0.55, 0.75].map((h, i) => (
              <span
                key={i}
                className="eq-bar w-2 rounded-full bg-gradient-to-t from-[#4338CA] to-[#8B5CF6]"
                style={{ height: `${h * 100}%`, animationDelay: `${i * 90}ms` }}
              />
            ))}
          </div>

          <p className="text-xs text-[#F8FAFF]/55">
            Este proceso genera audio musical real con voz e instrumentos y puede tardar entre 25 y
            60 segundos. No cierres esta ventana.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="py-10 sm:py-16 px-4 sm:px-6 max-w-3xl mx-auto">
      <div className="rounded-3xl border border-[#F8FAFF]/15 bg-[#111329]/80 backdrop-blur-xl p-6 sm:p-10 shadow-2xl shadow-[#111329]/60">
        {/* Progress Indicator */}
        <div className="mb-8">
          <div className="flex items-center justify-between text-xs font-medium text-[#F8FAFF]/70 mb-3">
            <span>Paso {step} de 4</span>
            <span className="font-mono">{Math.round((step / 4) * 100)}%</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 3, 4].map((num) => (
              <div
                key={num}
                className={`h-1.5 rounded-full transition-colors duration-200 ${
                  num <= step
                    ? 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6]'
                    : 'bg-[#F8FAFF]/15'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step 1 */}
        {step === 1 && (
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFF] mb-2">
              ¿Qué quieres promocionar?
            </h2>
            <p className="text-sm text-[#F8FAFF]/70 mb-6">
              Adaptamos la estructura y el tono publicitario según tu tipo de proyecto.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PROMO_TYPE_OPTIONS.map((option) => {
                const selected = answers.promoType === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      setStepError(null);
                      onChangeAnswers({ ...answers, promoType: option });
                    }}
                    className={`flex items-center justify-between px-5 py-4 rounded-xl border text-left text-sm sm:text-base font-medium transition-all duration-150 cursor-pointer ${
                      selected
                        ? 'border-[#8B5CF6] bg-[#4338CA]/35 text-[#F8FAFF] shadow-lg shadow-[#4338CA]/25'
                        : 'border-[#F8FAFF]/15 bg-[#F8FAFF]/[0.03] text-[#F8FAFF]/85 hover:border-[#6366F1]/55 hover:bg-[#F8FAFF]/[0.06]'
                    }`}
                  >
                    <span>{option}</span>
                    {selected && <Check className="w-4 h-4 text-[#8B5CF6] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 2 */}
        {step === 2 && (
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFF] mb-2">
              ¿Cómo se llama tu marca o producto?
            </h2>
            <p className="text-sm text-[#F8FAFF]/70 mb-6">
              Incluiremos el nombre de manera natural y memorable dentro de la melodía.
            </p>

            <div className="space-y-5">
              <div>
                <label
                  htmlFor="brandName"
                  className="block text-sm font-medium text-[#F8FAFF]/90 mb-2"
                >
                  Nombre de la marca *
                </label>
                <input
                  id="brandName"
                  type="text"
                  maxLength={120}
                  value={answers.brandName}
                  onChange={(e) => onChangeAnswers({ ...answers, brandName: e.target.value })}
                  placeholder="Ej: Pastelería Dulce Sur"
                  className="w-full px-4 py-3.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329]/90 text-[#F8FAFF] placeholder:text-[#F8FAFF]/35 focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>

              <div>
                <label
                  htmlFor="slogan"
                  className="block text-sm font-medium text-[#F8FAFF]/90 mb-2"
                >
                  Eslogan (opcional)
                </label>
                <input
                  id="slogan"
                  type="text"
                  maxLength={180}
                  value={answers.slogan}
                  onChange={(e) => onChangeAnswers({ ...answers, slogan: e.target.value })}
                  placeholder="Ej: El sabor artesanal de cada día"
                  className="w-full px-4 py-3.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329]/90 text-[#F8FAFF] placeholder:text-[#F8FAFF]/35 focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>

              <div>
                <label
                  htmlFor="businessDescription"
                  className="block text-sm font-medium text-[#F8FAFF]/90 mb-2"
                >
                  Descripción del negocio o producto *
                </label>
                <textarea
                  id="businessDescription"
                  rows={4}
                  maxLength={800}
                  value={answers.businessDescription}
                  onChange={(e) =>
                    onChangeAnswers({ ...answers, businessDescription: e.target.value })
                  }
                  placeholder="Cuéntanos qué ofreces, quiénes son tus clientes y qué te hace único."
                  className="w-full px-4 py-3.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329]/90 text-[#F8FAFF] placeholder:text-[#F8FAFF]/35 focus:outline-none focus:border-[#8B5CF6] resize-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 3 */}
        {step === 3 && (
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFF] mb-2">
              ¿Qué estilo musical tendrá tu jingle?
            </h2>
            <p className="text-sm text-[#F8FAFF]/70 mb-6">
              Selecciona el género principal y, si deseas, el tipo de voz para cantar tu jingle.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              {MUSIC_STYLE_OPTIONS.map((style) => {
                const selected = answers.musicStyle === style;
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => {
                      setStepError(null);
                      onChangeAnswers({ ...answers, musicStyle: style });
                    }}
                    className={`px-4 py-3.5 rounded-xl border text-center text-sm font-medium transition-all duration-150 cursor-pointer ${
                      selected
                        ? 'border-[#8B5CF6] bg-[#4338CA]/35 text-[#F8FAFF]'
                        : 'border-[#F8FAFF]/15 bg-[#F8FAFF]/[0.03] text-[#F8FAFF]/85 hover:border-[#6366F1]/55'
                    }`}
                  >
                    {style}
                  </button>
                );
              })}
            </div>

            {answers.musicStyle === 'Otro estilo' && (
              <div className="mb-6">
                <label
                  htmlFor="customStyle"
                  className="block text-sm font-medium text-[#F8FAFF]/90 mb-2"
                >
                  Especifica el estilo musical
                </label>
                <input
                  id="customStyle"
                  type="text"
                  maxLength={80}
                  value={answers.customStyle}
                  onChange={(e) => onChangeAnswers({ ...answers, customStyle: e.target.value })}
                  placeholder="Ej: Salsa tropical, Jazz acústico, Indie folk..."
                  className="w-full px-4 py-3 rounded-xl border border-[#F8FAFF]/15 bg-[#111329]/90 text-[#F8FAFF] placeholder:text-[#F8FAFF]/35 focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>
            )}

            <div className="pt-5 border-t border-[#F8FAFF]/10">
              <div className="flex items-center gap-2 text-sm font-medium text-[#F8FAFF]/90 mb-3">
                <Volume2 className="w-4 h-4 text-[#8B5CF6]" />
                <span>Selección de voz (opcional)</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {VOICE_OPTIONS.map((v) => {
                  const selected = answers.voiceType === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onChangeAnswers({ ...answers, voiceType: v.id })}
                      className={`p-3 rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                        selected
                          ? 'border-[#8B5CF6] bg-[#4338CA]/35 text-[#F8FAFF]'
                          : 'border-[#F8FAFF]/12 bg-[#F8FAFF]/[0.02] text-[#F8FAFF]/80 hover:border-[#6366F1]/45'
                      }`}
                    >
                      <div className="text-sm font-semibold">{v.label}</div>
                      <div className="text-xs text-[#F8FAFF]/55 mt-0.5 leading-snug">{v.detail}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Step 4 */}
        {step === 4 && (
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFF] mb-2">
              ¿Qué quieres transmitir a tus clientes?
            </h2>
            <p className="text-sm text-[#F8FAFF]/70 mb-6">
              Define la emoción dominante y agrega frases, promociones o beneficios clave para la
              letra.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
              {MOOD_OPTIONS.map((mood) => {
                const selected = answers.mood === mood;
                return (
                  <button
                    key={mood}
                    type="button"
                    onClick={() => {
                      setStepError(null);
                      onChangeAnswers({ ...answers, mood });
                    }}
                    className={`flex items-center justify-between px-4 py-3.5 rounded-xl border text-left text-sm font-medium transition-all duration-150 cursor-pointer ${
                      selected
                        ? 'border-[#8B5CF6] bg-[#4338CA]/35 text-[#F8FAFF]'
                        : 'border-[#F8FAFF]/15 bg-[#F8FAFF]/[0.03] text-[#F8FAFF]/85 hover:border-[#6366F1]/55'
                    }`}
                  >
                    <span>{mood}</span>
                    {selected && <Check className="w-4 h-4 text-[#8B5CF6] shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div>
              <label
                htmlFor="keyPhrases"
                className="block text-sm font-medium text-[#F8FAFF]/90 mb-2"
              >
                Información, beneficios, promociones o frases obligatorias (opcional)
              </label>
              <textarea
                id="keyPhrases"
                rows={3}
                maxLength={600}
                value={answers.keyPhrases}
                onChange={(e) => onChangeAnswers({ ...answers, keyPhrases: e.target.value })}
                placeholder="Ej: Envíos gratis en Santiago, 20% de descuento todo el mes, visítanos en..."
                className="w-full px-4 py-3 rounded-xl border border-[#F8FAFF]/15 bg-[#111329]/90 text-[#F8FAFF] placeholder:text-[#F8FAFF]/35 focus:outline-none focus:border-[#8B5CF6] resize-none"
              />
            </div>

            {!user && (
              <div className="mt-5 rounded-xl border border-[#6366F1]/35 bg-[#4338CA]/20 px-4 py-3 text-xs sm:text-sm text-[#F8FAFF]/85">
                Al presionar «Generar mi jingle» te pediremos iniciar sesión con Google para guardar
                tu canción y proteger tu acceso.
              </div>
            )}
          </div>
        )}

        {(stepError || errorMessage) && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-sm text-red-100 break-words [overflow-wrap:anywhere]"
          >
            {stepError || errorMessage}
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="mt-8 pt-6 border-t border-[#F8FAFF]/10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={handlePrev}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#F8FAFF]/20 hover:bg-[#F8FAFF]/10 text-sm font-medium text-[#F8FAFF] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {step === 1 ? 'Volver al inicio' : 'Anterior'}
          </button>

          {step < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#6366F1] hover:brightness-110 text-sm font-semibold text-[#F8FAFF] transition-all cursor-pointer"
            >
              Siguiente
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGenerate}
              className="inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-gradient-to-r from-[#4338CA] via-[#6366F1] to-[#8B5CF6] hover:brightness-110 text-sm font-semibold text-[#F8FAFF] shadow-lg shadow-[#6366F1]/35 transition-all cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Generar mi jingle
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
