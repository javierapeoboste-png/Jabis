import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ocurrió un error inesperado en la interfaz.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary capturó:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string };
        if (parsed.error) {
          friendly = `Error de permisos o datos en Firestore: ${parsed.error}`;
        }
      } catch {
        // plain string message
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#111329] text-[#F8FAFF]">
          <div className="max-w-lg w-full rounded-2xl border border-[#6366F1]/30 bg-[#111329]/90 p-8 backdrop-blur-xl">
            <h2 className="font-display text-2xl font-semibold text-[#F8FAFF] mb-3">
              Algo salió mal al procesar tu solicitud
            </h2>
            <p className="text-sm text-[#F8FAFF]/75 leading-relaxed mb-6">{friendly}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.href = '/';
              }}
              className="px-5 py-2.5 rounded-xl bg-[#6366F1] hover:bg-[#4338CA] text-sm font-semibold text-[#F8FAFF] transition-colors cursor-pointer"
            >
              Volver al inicio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
