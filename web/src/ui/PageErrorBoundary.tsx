import { Component, type ErrorInfo, type ReactNode } from 'react';
import { isChunkLoadError } from './AppErrorBoundary';
import { Button } from './Button';
import { Card } from './Card';
import { EmptyState } from './EmptyState';
import { IconWarning } from './icons';

interface Props {
  /** Key the boundary by the pathname so navigation resets it. */
  children: ReactNode;
}

interface State {
  /** Separate from `error`, as a component may throw a falsy value (`throw undefined`). */
  crashed: boolean;
  error: unknown;
}

/**
 * What a crashed page shows in its place: a failed chunk (the console was updated while the tab was open) offers a
 * reload, anything else a retry. Shared by this boundary and the per-page ExtensionBoundary.
 */
export function PageCrash({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const chunk = isChunkLoadError(error);
  const detail = error instanceof Error ? error.message : String(error);
  return (
    <Card role="alert">
      <EmptyState
        icon={<IconWarning size={18} />}
        title={chunk ? 'No se pudo cargar esta página' : 'Esta página tuvo un problema'}
        action={
          chunk ? (
            <Button variant="primary" size="lg" onClick={() => window.location.reload()}>
              Recargar
            </Button>
          ) : (
            <Button variant="primary" size="lg" onClick={onRetry}>
              Reintentar
            </Button>
          )
        }
      >
        {chunk
          ? 'Es probable que la consola se haya actualizado mientras esta pestaña estaba abierta. Recarga para obtener la versión actual.'
          : import.meta.env.DEV
            ? detail
            : 'El resto de la consola sigue funcionando. Reintenta o recarga la página.'}
      </EmptyState>
    </Card>
  );
}

/**
 * Wraps the page inside AppShell (keyed by pathname): a crash or a failed page chunk replaces only the page, so
 * the sidebar and navigation keep working.
 */
export class PageErrorBoundary extends Component<Props, State> {
  state: State = { crashed: false, error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { crashed: true, error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('page crashed', error, info.componentStack);
  }

  render() {
    const { crashed, error } = this.state;
    if (!crashed) return this.props.children;
    return <PageCrash error={error} onRetry={() => this.setState({ crashed: false, error: null })} />;
  }
}
