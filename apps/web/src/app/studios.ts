import { needsSecondFactor, type Role } from '@interior-studio/contracts';
import { useMemo } from 'react';
import { useAccount } from './account';

/** Steht in Adressen an der Stelle, an der sonst die Kennung eines Studios steht. */
export const DEVICE = 'geraet';
export const DEVICE_LABEL = 'Auf diesem Gerät';

export interface Studio {
  orgId: string;
  label: string;
  role: Role;
  canSeePurchasing: boolean;
  /** Die angemeldete Person. */
  userId: string;
}

/** Die Studios, mit denen sich gerade arbeiten lässt. Ohne den Pflichtfaktor lehnt der Server ab. */
export function useStudios(): Studio[] {
  const account = useAccount();
  const me = account.status === 'signed-in' ? account.me : undefined;
  return useMemo(
    () =>
      (me?.memberships ?? [])
        .filter(({ role }) => !needsSecondFactor(role) || me?.user.secondFactor)
        .map(({ orgId, orgName, role, canSeePurchasing }) => ({
          orgId,
          label: /studio/i.test(orgName) ? orgName : `Studio ${orgName}`,
          role,
          canSeePurchasing,
          userId: me?.user.id ?? '',
        })),
    [me],
  );
}
