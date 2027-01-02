import { describe, expect, it } from 'vitest';
import { appointmentFieldsSchema, taskFieldsSchema } from '../src/index';

const TASK = {
  title: 'Fliesen bestellen',
  status: 'open',
  dueOn: '',
  notes: '',
  projectId: '',
  clientId: '',
  assigneeId: '',
};
const MEETING = {
  title: 'Aufmaß',
  allDay: false,
  start: '2027-03-28T00:30:00.000Z',
  end: '2027-03-28T00:30:00.000Z',
  location: '',
  notes: '',
  projectId: '',
  clientId: '',
};

describe('Aufgaben', () => {
  it.each([{}, { dueOn: '2028-02-29' }, { status: 'done' }])('nimmt an: %j', (change) => {
    expect(taskFieldsSchema.safeParse({ ...TASK, ...change }).success).toBe(true);
  });
  it.each([
    { title: '  ' },
    { dueOn: '2027-02-29' },
    { dueOn: '28.02.2027' },
    { status: 'later' },
    { projectId: 'x' },
    { extra: '' },
  ])('lehnt ab: %j', (change) => {
    expect(taskFieldsSchema.safeParse({ ...TASK, ...change }).success).toBe(false);
  });
});

describe('Termine', () => {
  it.each([{}, { allDay: true, start: '2027-03-28', end: '2027-03-28' }])(
    'nimmt an, auch ohne Dauer: %j',
    (change) => {
      expect(appointmentFieldsSchema.safeParse({ ...MEETING, ...change }).success).toBe(true);
    },
  );
  it.each([
    { title: '' },
    { allDay: true },
    { start: '2027-03-28' },
    { start: '2027-03-28T00:30:00.000+01:00' },
    { end: '2027-03-28T00:29:59.999Z' },
    { allDay: true, start: '2027-03-29', end: '2027-03-28' },
  ])('lehnt ab: %j', (change) => {
    expect(appointmentFieldsSchema.safeParse({ ...MEETING, ...change }).success).toBe(false);
  });
});
