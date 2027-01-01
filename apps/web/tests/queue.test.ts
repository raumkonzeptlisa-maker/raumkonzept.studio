import { expect, it } from 'vitest';
import { createQueue } from '../src/app/queue';

const after = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it('eine verspätete ältere Antwort überschreibt keine neuere', async () => {
  const server = { role: 'designer', purchasing: false };
  let shown = { ...server };
  const delays = [40, 0];
  const change = (changes: Partial<typeof server>) => async () => {
    Object.assign(server, changes);
    // Der Server antwortet mit dem Stand von jetzt, die erste Antwort bleibt lange unterwegs.
    const answer = { ...server };
    await after(delays.shift() ?? 0);
    shown = answer;
  };
  const enqueue = createQueue();
  await Promise.all([
    enqueue(change({ role: 'contributor' })),
    enqueue(change({ purchasing: true })),
  ]);
  expect(shown).toEqual({ role: 'contributor', purchasing: true });
});

it('arbeitet nach einer Ablehnung weiter und meldet sie nur dem, der gefragt hat', async () => {
  const enqueue = createQueue();
  const failing = enqueue(() => Promise.reject(new Error('abgelehnt')));
  const next = enqueue(() => Promise.resolve('fertig'));
  await expect(failing).rejects.toThrow('abgelehnt');
  await expect(next).resolves.toBe('fertig');
});
