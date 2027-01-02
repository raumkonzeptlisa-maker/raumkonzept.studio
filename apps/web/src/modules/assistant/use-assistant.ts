import {
  assistantAnswerSchema,
  assistantStateSchema,
  can,
  type AskAssistant,
  type AssistantAnswer,
} from '@interior-studio/contracts';
import { useCallback } from 'react';
import { api } from '@/app/api';
import { useLoaded } from '@/app/use-loaded';
import { useOpenProject } from '@/modules/projects/project-context';

const MONEY = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** Die Anbieter rechnen in US-Dollar ab. Umgerechnet wird nicht, der Kurs ist hier unbekannt. */
export const dollars = (cents: number): string => `${MONEY.format(cents / 100)} US-$`;

export const assistantPath = (orgId: string): string => `orgs/${orgId}/assistant`;

/** Der Assistent des Studios, in dem das Projekt liegt. Auf dem Gerät allein gibt es ihn nicht. */
export function useAssistant() {
  const { studio } = useOpenProject();
  const orgId = studio?.orgId;
  const allowed = !!studio?.studio && can(studio.studio.role, 'assistant.use');
  const load = useCallback(() => api.get(assistantPath(orgId!), assistantStateSchema), [orgId]);
  const { data, failure, refresh } = useLoaded(
    allowed ? orgId : undefined,
    allowed ? load : undefined,
  );
  const ask = useCallback(
    (question: AskAssistant): Promise<AssistantAnswer> =>
      api.ask(`${assistantPath(orgId!)}/questions`, question, assistantAnswerSchema),
    [orgId],
  );
  return {
    state: data,
    failure,
    refresh,
    ask,
    provider: data?.provider,
    ready: data?.enabled === true && data.provider !== undefined,
  };
}
