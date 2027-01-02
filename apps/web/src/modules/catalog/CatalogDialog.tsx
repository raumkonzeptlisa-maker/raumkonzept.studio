import { SearchIcon } from 'lucide-react';
import { useState } from 'react';
import type { LibraryPlace } from '@/modules/library/places';
import type { ProductRecord } from '@/modules/library/project-library';
import { Button } from '@/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/ui/dialog';
import { CatalogSearch } from './CatalogSearch';

interface Props {
  place: LibraryPlace;
  /** Ohne Geschoss lässt sich nichts aufstellen. Dann landet der Fund nur in der Bibliothek. */
  onTaken?: ((record: ProductRecord) => Promise<string | undefined>) | undefined;
}

/** Die Möbelsuche, ohne das Modell zu verlassen. */
export function CatalogDialog({ place, onTaken }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="justify-self-start">
          <SearchIcon /> Möbel suchen
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100%-4rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Möbel suchen</DialogTitle>
          <DialogDescription>
            Was übernommen wird, liegt danach in der Bibliothek: {place.label}
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-2 overflow-auto px-2 pb-1">
          <CatalogSearch place={place} onTaken={onTaken} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
