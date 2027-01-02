import { Component, type ReactNode } from 'react';
import { Button } from '@/ui/button';

interface Props {
  /** Was ausfällt, etwa „Diese Ansicht“. */
  what: string;
  children: ReactNode;
}

/**
 * Fängt einen Fehler in der Darstellung ab. Ohne das bliebe das ganze Fenster leer, obwohl alles
 * gespeichert ist. Um ein Panel gelegt, arbeiten die übrigen weiter.
 */
export class CrashBoundary extends Component<Props, { failure: string | undefined }> {
  override state: { failure: string | undefined } = { failure: undefined };

  static getDerivedStateFromError(error: unknown) {
    return { failure: error instanceof Error ? error.message : String(error) };
  }

  override render() {
    const { failure } = this.state;
    if (failure === undefined) return this.props.children;
    return (
      <div role="alert" className="grid max-w-prose justify-items-start gap-3 p-6">
        <p>
          {this.props.what} hat einen Fehler und lässt sich nicht anzeigen. Was als gespeichert
          angezeigt wurde, ist erhalten.
        </p>
        <p className="text-muted-foreground wrap-anywhere">Meldung: {failure}</p>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => this.setState({ failure: undefined })}>
            Noch einmal versuchen
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
            Seite neu laden
          </Button>
        </div>
      </div>
    );
  }
}
