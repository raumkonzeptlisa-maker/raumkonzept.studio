import { ExchangeError } from '@interior-studio/io';
import { ModelError } from '@interior-studio/render/model';
import { EXCHANGE_ERRORS } from '@/app/texts';
import { fileFailure } from '@/modules/projects/files';

const MODEL_ERRORS: Record<ModelError['code'], string> = {
  'not-glb': 'Das ist keine GLB-Datei.',
  external: 'Das Modell verweist auf andere Dateien. Nötig ist eine GLB-Datei, die alles enthält.',
  compressed: 'Das Modell ist komprimiert gespeichert. Bitte ohne Komprimierung ausgeben.',
  'too-detailed': 'Das Modell hat mehr als eine Million Dreiecke und würde die Ansicht ausbremsen.',
  empty: 'Das Modell enthält keine Körper.',
  damaged: 'Die Datei ist beschädigt.',
};

export function modelFailure(reason: unknown): string {
  if (reason instanceof ModelError) return MODEL_ERRORS[reason.code];
  if (reason instanceof ExchangeError) return EXCHANGE_ERRORS[reason.code];
  return fileFailure(reason);
}
