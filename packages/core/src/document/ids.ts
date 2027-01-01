import { v7 } from 'uuid';

/** Neue Kennung (UUID v7): weltweit eindeutig und nach Entstehung sortierbar. */
export function newId(): string {
  return v7();
}
