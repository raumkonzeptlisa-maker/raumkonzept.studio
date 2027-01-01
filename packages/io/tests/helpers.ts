import { createDocument, newId, type ProjectDocument } from '@interior-studio/core';

export const AT = '2027-01-01T09:00:00.000Z';

export const sample = (title = 'Test', number = '2027-001'): ProjectDocument =>
  createDocument({ id: newId(), number, title, at: AT });
