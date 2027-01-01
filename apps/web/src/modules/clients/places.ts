import { can, clientsSchema, needsSecondFactor } from '@interior-studio/contracts';
import { ConflictError, type ClientRecord, type ClientRegister } from '@interior-studio/io';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAccount } from '@/app/account';
import { api, ApiError } from '@/app/api';
import { API_ERRORS, messageOf } from '@/app/texts';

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

export const DEVICE = 'geraet';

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
  const account = useAccount();
  const me = account.status === 'signed-in' ? account.me : undefined;
  return useMemo(
    () => [
      {
        id: DEVICE,
        label: 'Auf diesem Gerät',
        register: device,
        canEdit: true,
        canDelete: true,
      },
      // Ohne den Pflichtfaktor lehnt der Server alles ab.
      ...(me?.memberships ?? [])
        .filter(({ role }) => !needsSecondFactor(role) || me?.user.secondFactor)
        .map(({ orgId, orgName, role }) => ({
          id: orgId,
          orgId,
          label: /studio/i.test(orgName) ? orgName : `Studio ${orgName}`,
          register: studioRegister(orgId),
          canEdit: can(role, 'client.edit'),
          canDelete: can(role, 'client.delete'),
        })),
    ],
    [device, me],
  );
}

interface Loaded {
  place: string;
  records?: ClientRecord[] | undefined;
  failure?: string | undefined;
}

/** Liest ein Verzeichnis und liest neu, wenn das Fenster wieder nach vorn kommt. */
export function useClients(place: Place | undefined) {
  const [loaded, setLoaded] = useState<Loaded>();
  const requests = useRef(0);

  const refresh = useCallback(async (): Promise<ClientRecord[] | undefined> => {
    if (!place) return undefined;
    const request = ++requests.current;
    try {
      const records = await place.register.list();
      if (request === requests.current) setLoaded({ place: place.id, records });
      return records;
    } catch (error) {
      const failure = messageOf(error);
      // Was schon zu sehen war, bleibt stehen. Sonst ginge eine begonnene Eingabe verloren.
      if (request === requests.current) {
        setLoaded((before) => ({
          place: place.id,
          records: before?.place === place.id ? before.records : undefined,
          failure,
        }));
      }
      return undefined;
    }
  }, [place]);

  useEffect(() => {
    const update = () => void refresh();
    update();
    window.addEventListener('focus', update);
    return () => window.removeEventListener('focus', update);
  }, [refresh]);

  const current = loaded?.place === place?.id ? loaded : undefined;
  return { records: current?.records, failure: current?.failure, refresh };
}

/** Jemand anderes oder ein zweites Fenster war schneller. Geschrieben wurde nichts. */
export const isConflict = (error: unknown): boolean =>
  error instanceof ConflictError || (error instanceof ApiError && error.code === 'conflict');

export const registerFailure = (error: unknown): string =>
  isConflict(error) ? API_ERRORS.conflict : messageOf(error);
