import { CircleAlertIcon, InfoIcon, XIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './button';

interface NoticeProps {
  kind: 'info' | 'error';
  children: ReactNode;
  actions?: ReactNode;
  onClose?: () => void;
}

/** Hinweisband. Fehler werden von Bildschirmleseprogrammen sofort vorgelesen. */
export function Notice({ kind, children, actions, onClose }: NoticeProps) {
  const Icon = kind === 'error' ? CircleAlertIcon : InfoIcon;
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className="flex flex-wrap items-center gap-3 border-b bg-surface px-4 py-2"
    >
      <Icon
        aria-hidden
        className={`size-4 shrink-0 ${kind === 'error' ? 'text-destructive' : 'text-primary'}`}
      />
      <div className="min-w-0 flex-1">{children}</div>
      {actions}
      {onClose && (
        <Button variant="ghost" size="icon-xs" aria-label="Hinweis schließen" onClick={onClose}>
          <XIcon />
        </Button>
      )}
    </div>
  );
}
