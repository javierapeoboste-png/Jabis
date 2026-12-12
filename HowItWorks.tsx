const STEPS = [
  {
    number: '01',
    title: 'Cuéntanos sobre tu negocio.',
    detail:
      'Responde cuatro preguntas clave sobre tu marca, producto, eslogan y lo que deseas transmitir.',
  },
  {
    number: '02',
    title: 'Personaliza tu estilo musical.',
    detail:
      'Elige entre Pop comercial, Rock, Reggaetón, Cumbia, Electrónica, Funk / Disco o Balada, junto al tipo de voz.',
  },
  {
    number: '03',
    title: 'Generamos tu jingle.',
    detail:
      'Nuestra IA compone la letra publicitaria original, la melodía, la instrumentación y la voz cantada.',
  },
  {
    number: '04',
    title: 'Escucha 50 segundos gratis.',
    detail:
      'Evalúa la calidad de tu canción con una vista previa real de 50 segundos procesada en estudio.',
  },
  {
    number: '05',
    title: 'Desbloquea y descarga tu canción completa.',
    detail:
      'Paga de forma segura con Webpay Plus y obtén reproducción ilimitada y descarga inmediata en MP3.',
  },
];

interface HowItWorksProps {
  onStartClick: () => void;
}

export function HowItWorks({ onStartClick }: HowItWorksProps) {
  return (
    <section
      id="como-funciona"
      className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
    >
      <div className="max-w-2xl mb-12">
        <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F8FAFF] mb-3">
          De tu idea a una canción publicitaria en cinco pasos
        </h2>
        <p className="text-base text-[#F8FAFF]/75 leading-relaxed">
          Un proceso claro y guiado para que cualquier negocio o emprendimiento suene profesional.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {STEPS.map((step) => (
          <div
            key={step.number}
            className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/70 backdrop-blur-md p-6 flex flex-col justify-between transition-colors hover:border-[#8B5CF6]/50"
          >
            <div>
              <span className="font-mono text-sm font-semibold text-[#8B5CF6] block mb-4">
                {step.number}.
              </span>
              <h3 className="font-display text-lg font-semibold text-[#F8FAFF] leading-snug mb-2.5">
                {step.title}
              </h3>
              <p className="text-sm text-[#F8FAFF]/70 leading-relaxed">{step.detail}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-10 flex justify-start">
        <button
          type="button"
          onClick={onStartClick}
          className="px-6 py-3 rounded-xl border border-[#6366F1]/50 bg-[#4338CA]/30 hover:bg-[#6366F1]/40 text-sm font-semibold text-[#F8FAFF] transition-colors cursor-pointer"
        >
          Comenzar ahora con el asistente
        </button>
      </div>
    </section>
  );
}
