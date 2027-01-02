import { can, clientsSchema } from '@interior-studio/contracts';
import { ConflictError, type ClientRecord, type ClientRegister } from '@interior-studio/io';
import { useMemo } from 'react';
import { api, ApiError } from '@/app/api';
import { DEVICE, DEVICE_LABEL, useStudios } from '@/app/studios';
import { API_ERRORS, messageOf } from '@/app/texts';
import { useLoaded } from '@/app/use-loaded';

/** Ein Kundenverzeichnis und was die angemeldete Person darin darf. */
export interface Place {
  /** Steht auch in der Adresse der Kundenseite. */
  id: string;
  /** Fehlt beim Verzeichnis auf diesem Gerät. */
  orgId?: string;
  label: string;
  register: ClientRegister;
  canEdit: boolean;
  canDelete: boolean;
}

function studioRegister(orgId: string): ClientRegister {
  const path = `orgs/${orgId}/clients`;
  return {
    list: async () => (await api.get(path, clientsSchema)).clients,
    create: (id, fields) => api.post(path, { id, fields }),
    update: (id, version, fields) => api.patch(`${path}/${id}`, { version, fields }),
    setArchived: (id, version, archived) => api.patch(`${path}/${id}`, { version, archived }),
    remove: (id, version) => api.remove(`${path}/${id}`, { version }),
  };
}

/** Immer zuerst dieses Gerät. Studios kommen dazu, sobald jemand angemeldet ist. */
export function usePlaces(device: ClientRegister): Place[] {
  const studios = useStudios();
  return useMemo(
    () => [
      { id: DEVICE, label: DEVICE_LABEL, register: device, canEdit: true, canDelete: true },
      ...studios.map(({ orgId, label, role }) => ({
        id: orgId,
        orgId,
        label,
        register: studioRegister(orgId),
        canEdit: can(role, 'client.edit'),
        canDelete: can(role, 'client.delete'),
      })),
    ],
    [device, studios],
  );
}

/** Liest ein Verzeichnis und liest neu, wenn das Fenster wieder nach vorn kommt. */
export function useClients(place: Place | undefined) {
  const load = useMemo(() => place && (() => place.register.list()), [place]);
  const { data: records, ...rest } = useLoaded<ClientRecord[]>(place?.id, load);
  return { records, ...rest };
}

/** Jemand anderes oder ein zweites Fenster war schneller. Geschrieben wurde nichts. */
export const isConflict = (error: unknown): boolean =>
  error instanceof ConflictError || (error instanceof ApiError && error.code === 'conflict');

export const registerFailure = (error: unknown): string =>
  isConflict(error) ? API_ERRORS.conflict : messageOf(error);
