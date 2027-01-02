import { useState } from 'react';
import { Button } from '@/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/ui/dialog';

/** Die Texte entstehen beim Bauen der App, siehe `tools/lizenztexte.js`. */
export function LicensesDialog() {
  const [text, setText] = useState<string>();
  const load = async () => {
    try {
      const response = await fetch('lizenzen.txt');
      if (!response.ok) throw new Error(String(response.status));
      setText(await response.text());
    } catch {
      setText('Die Texte lassen sich gerade nicht laden.');
    }
  };
  return (
    <Dialog onOpenChange={(open) => open && text === undefined && void load()}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="xs" className="ml-auto">
          Lizenzen
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Lizenzen</DialogTitle>
          <DialogDescription>
            Diese App nutzt freie Software, darunter Open CASCADE Technology (LGPL 2.1 mit Ausnahme)
            und web-ifc (MPL 2.0). Hier stehen alle Lizenztexte.
          </DialogDescription>
        </DialogHeader>
        <pre
          tabIndex={0}
          aria-label="Lizenztexte"
          className="max-h-[60vh] overflow-auto rounded-md border p-3 text-xs whitespace-pre-wrap"
        >
          {text ?? 'Wird geladen …'}
        </pre>
      </DialogContent>
    </Dialog>
  );
}
