import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Warning } from '@phosphor-icons/react';

interface Props {
  children: ReactNode;
  /** Change de clé pour réinitialiser la frontière (ex. route courante). */
  resetKey?: string;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidUpdate(prev: Props): void {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ai-radar-hub] Erreur de rendu', error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card mx-auto my-12 max-w-xl px-6 py-8 text-center">
        <Warning size={28} weight="duotone" className="mx-auto text-warn" />
        <h2 className="font-display mt-3 text-lg font-semibold">Ce module a rencontré une erreur</h2>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
          Les autres pages restent accessibles. Détail technique :{' '}
          <code className="font-mono text-[11.5px] text-crit">{this.state.error.message}</code>
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" className="btn btn-primary" onClick={() => this.setState({ error: null })}>
            Réessayer
          </button>
          <a className="btn" href="#/">
            Retour à l’accueil
          </a>
        </div>
      </div>
    );
  }
}
