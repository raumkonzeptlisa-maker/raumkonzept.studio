import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/ui/dialog';
import type { BuiltShow } from './build-show';
import { ShowPageView, ShowSender } from './ShowView';

/** Blättert eine Präsentation über das ganze Fenster, mit Schaltflächen und Pfeiltasten. */
export function ShowDialog({ built, onClose }: { built: BuiltShow; onClose: () => void }) {
  const { show, images } = built;
  const [at, setAt] = useState(0);
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    const created = new Map(
      [...images].map(([sha256, { content }]) => [sha256, URL.createObjectURL(content)]),
    );
    setUrls(created);
    return () => {
      for (const url of created.values()) URL.revokeObjectURL(url);
    };
  }, [images]);
  const last = show.pages.length;
  // Gesperrte Knöpfe verlören den Fokus, und die Pfeiltasten blieben ohne Wirkung.
  const go = (step: number) => setAt((before) => Math.min(last, Math.max(0, before + step)));
  const page = show.pages[at - 1];
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        className="flex h-[96vh] flex-col sm:max-w-[96vw]"
        onKeyDown={(event) => {
          const step = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[event.key];
          if (!step) return;
          event.preventDefault();
          go(step);
        }}
      >
        <DialogTitle className={page ? 'sr-only' : 'mt-[20vh] text-center text-3xl'}>
          {show.title}
        </DialogTitle>
        <DialogDescription className={page ? 'sr-only' : 'mx-auto max-w-prose whitespace-pre-line'}>
          {show.intro || 'Mit den Pfeiltasten blättern.'}
        </DialogDescription>
        <div className="min-h-0 flex-1 overflow-auto px-4">
          {page && <ShowPageView page={page} urlOf={(sha256) => urls.get(sha256)} />}
        </div>
        <div className="flex items-center justify-between gap-3">
          <ShowSender sender={show.sender} />
          <div className="ml-auto flex items-center gap-2">
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Zurück"
              aria-disabled={at === 0}
              className="aria-disabled:opacity-50"
              onClick={() => go(-1)}
            >
              <ChevronLeftIcon />
            </Button>
            <span className="tabular-nums" aria-live="polite">
              {at + 1} von {last + 1}
            </span>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Weiter"
              aria-disabled={at === last}
              className="aria-disabled:opacity-50"
              onClick={() => go(1)}
            >
              <ChevronRightIcon />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
