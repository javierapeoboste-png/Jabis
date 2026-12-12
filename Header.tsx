export const OFFICIAL_LOGO_SRC =
  '/assets/aistudio/file_0000000037d8820eb7d332a905a96370_f3653883.png';

export type AppView = 'landing' | 'wizard' | 'studio' | 'library';

interface HeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView, anchorId?: string) => void;
}

export function Header({ activeView, onNavigate }: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#F8FAFF]/10 bg-[#111329]/70 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Official brand logo only */}
        <a
          href="#inicio"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('landing', 'inicio');
          }}
          className="flex items-center shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8B5CF6] rounded-lg"
        >
          <img
            src={OFFICIAL_LOGO_SRC}
            alt="Jingle Studio AI"
            referrerPolicy="no-referrer"
            className="h-9 sm:h-10 w-auto object-contain"
          />
        </a>

        {/* Zone 2: Single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#F8FAFF]/80">
          <button
            type="button"
            onClick={() => onNavigate('landing', 'inicio')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#F8FAFF] ${
              activeView === 'landing' ? 'text-[#F8FAFF] underline underline-offset-8 decoration-[#8B5CF6]' : ''
            }`}
          >
            Inicio
          </button>
          <button
            type="button"
            onClick={() => onNavigate('landing', 'como-funciona')}
            className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#F8FAFF]"
          >
            Cómo funciona
          </button>
          <button
            type="button"
            onClick={() => onNavigate('landing', 'ejemplos')}
            className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#F8FAFF]"
          >
            Ejemplos
          </button>
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#F8FAFF] ${
              activeView === 'library' ? 'text-[#F8FAFF] underline underline-offset-8 decoration-[#8B5CF6]' : ''
            }`}
          >
            Mis jingles
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('wizard')}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4338CA] via-[#6366F1] to-[#8B5CF6] hover:brightness-110 active:scale-[0.98] text-sm font-semibold text-[#F8FAFF] shadow-lg shadow-[#4338CA]/35 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Crear mi jingle
          </button>
        </div>
      </div>

      {/* Compact single-row mobile links */}
      <nav className="md:hidden border-t border-[#F8FAFF]/10 px-4 py-2 flex items-center justify-between gap-3 text-xs font-medium text-[#F8FAFF]/80 overflow-x-auto">
        <button
          type="button"
          onClick={() => onNavigate('landing', 'inicio')}
          className="whitespace-nowrap shrink-0 cursor-pointer hover:text-[#F8FAFF]"
        >
          Inicio
        </button>
        <button
          type="button"
          onClick={() => onNavigate('landing', 'como-funciona')}
          className="whitespace-nowrap shrink-0 cursor-pointer hover:text-[#F8FAFF]"
        >
          Cómo funciona
        </button>
        <button
          type="button"
          onClick={() => onNavigate('landing', 'ejemplos')}
          className="whitespace-nowrap shrink-0 cursor-pointer hover:text-[#F8FAFF]"
        >
          Ejemplos
        </button>
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="whitespace-nowrap shrink-0 cursor-pointer hover:text-[#F8FAFF]"
        >
          Mis jingles
        </button>
      </nav>
    </header>
  );
}
