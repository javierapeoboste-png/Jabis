export interface WizardAnswers {
  promoType: string;
  brandName: string;
  slogan: string;
  businessDescription: string;
  musicStyle: string;
  customStyle: string;
  voiceType: 'femenina' | 'masculina' | 'duo' | 'automatica';
  mood: string;
  keyPhrases: string;
}

export const INITIAL_WIZARD_ANSWERS: WizardAnswers = {
  promoType: '',
  brandName: '',
  slogan: '',
  businessDescription: '',
  musicStyle: '',
  customStyle: '',
  voiceType: 'automatica',
  mood: '',
  keyPhrases: '',
};

export const PROMO_TYPE_OPTIONS = [
  'Empresa o negocio',
  'Producto',
  'Tienda o emprendimiento',
  'Servicio profesional',
  'Marca personal',
  'Evento o campaña',
] as const;

export const MUSIC_STYLE_OPTIONS = [
  'Pop comercial',
  'Rock',
  'Reggaetón',
  'Cumbia',
  'Electrónica',
  'Funk / Disco',
  'Balada pop',
  'Otro estilo',
] as const;

export const VOICE_OPTIONS: {
  id: WizardAnswers['voiceType'];
  label: string;
  detail: string;
}[] = [
  { id: 'automatica', label: 'Automática', detail: 'La IA elige la voz óptima para el estilo' },
  { id: 'femenina', label: 'Femenina', detail: 'Voz solista femenina brillante' },
  { id: 'masculina', label: 'Masculina', detail: 'Voz solista masculina cálida' },
  { id: 'duo', label: 'Dúo', detail: 'Armonías vocales hombre y mujer' },
];

export const MOOD_OPTIONS = [
  'Confianza y profesionalismo',
  'Alegría y diversión',
  'Calidad y exclusividad',
  'Ofertas y precios económicos',
  'Innovación y modernidad',
  'Cercanía y familiaridad',
  'Energía y entusiasmo',
] as const;

export function validateStep(step: number, answers: WizardAnswers): string | null {
  if (step === 1 && !answers.promoType) {
    return 'Selecciona qué quieres promocionar para continuar.';
  }
  if (step === 2) {
    if (!answers.brandName.trim()) {
      return 'Ingresa el nombre de tu marca o producto.';
    }
    if (!answers.businessDescription.trim() || answers.businessDescription.trim().length < 8) {
      return 'Describe brevemente tu negocio o producto (mínimo 8 caracteres).';
    }
  }
  if (step === 3) {
    if (!answers.musicStyle) {
      return 'Selecciona un estilo musical para tu jingle.';
    }
    if (answers.musicStyle === 'Otro estilo' && !answers.customStyle.trim()) {
      return 'Especifica el estilo musical personalizado que deseas.';
    }
  }
  if (step === 4 && !answers.mood) {
    return 'Elige qué emoción principal quieres transmitir a tus clientes.';
  }
  return null;
}
