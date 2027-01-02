import { canUseRecord } from '@interior-studio/contracts';
import { PROJECT_RECORDS, type RecordKind } from '@interior-studio/core';
import type { RecordRegister } from '@interior-studio/io';
import { useMemo } from 'react';
import { DEVICE, DEVICE_LABEL, useStudios } from '@/app/studios';
import { RECORDS_MOVED } from '@/app/use-loaded';
import { studioRecords } from './registers';

/** Eine Bibliothek und was die angemeldete Person darin darf. */
export interface LibraryPlace {
  /** Steht auch in der Adresse. */
  id: string;
  /** Fehlt auf diesem Gerät. */
  orgId?: string;
  label: string;
  register: RecordRegister;
  can: (kind: RecordKind, action: 'read' | 'edit' | 'remove') => boolean;
}

/** Eine Bestellung ändert die Nachkalkulation daneben. Deshalb erfahren alle Ansichten davon. */
function announcing(register: RecordRegister): RecordRegister {
  const after = async (kind: RecordKind, work: Promise<void>) => {
    await work;
    if ((PROJECT_RECORDS as readonly RecordKind[]).includes(kind))
      window.dispatchEvent(new Event(RECORDS_MOVED));
  };
  return Object.assign(Object.create(register) as RecordRegister, {
    save: (...args: Parameters<RecordRegister['save']>) => after(args[0], register.save(...args)),
    remove: (...args: Parameters<RecordRegister['remove']>) =>
      after(args[0], register.remove(...args)),
  });
}

/** Immer zuerst dieses Gerät. Studios kommen dazu, sobald jemand angemeldet ist. */
export function useLibraryPlaces(device: RecordRegister): LibraryPlace[] {
  const studios = useStudios();
  return useMemo(
    () => [
      { id: DEVICE, label: DEVICE_LABEL, register: announcing(device), can: () => true },
      ...studios.map(({ orgId, label, role, canSeePurchasing }) => ({
        id: orgId,
        orgId,
        label,
        register: announcing(studioRecords(orgId)),
        can: (kind: RecordKind, action: 'read' | 'edit' | 'remove') =>
          canUseRecord({ role, canSeePurchasing }, kind, action),
      })),
    ],
    [device, studios],
  );
}
