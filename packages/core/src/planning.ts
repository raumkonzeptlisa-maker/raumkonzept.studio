import * as z from 'zod';

/**
 * Aufgaben und Termine. Sie stehen neben dem Projektdokument, nicht darin: Ein „Rückgängig“ in der
 * Zeichnung soll keine erledigte Aufgabe wieder öffnen. Was fehlt, ist leer, damit sich zwei
 * Fassungen leicht vergleichen lassen.
 */
const title = z.string().trim().min(1).max(200);
const notes = z.string().trim().max(5000);
const link = z.union([z.literal(''), z.uuid()]);
const day = z.iso.date();

export const TASK_STATUS = ['open', 'doing', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUS)[number];

export const taskFieldsSchema = z.strictObject({
  title,
  status: z.enum(TASK_STATUS),
  /** Ein Tag ohne Uhrzeit. Er verschiebt sich in keiner Zeitzone. */
  dueOn: z.union([z.literal(''), day]),
  notes,
  /** Nur auf dem Gerät. */
  projectId: link,
  /** Nur im Studio. */
  clientId: link,
  /** Nur im Studio: die zuständige Person. */
  assigneeId: link,
});
export type TaskFields = z.infer<typeof taskFieldsSchema>;

const appointment = {
  title,
  location: z.string().trim().max(200),
  notes,
  projectId: link,
  clientId: link,
};
const inOrder = ({ start, end }: { start: string; end: string }) => start <= end;
/** Der genaue Zeitpunkt in Weltzeit, immer gleich geschrieben und deshalb als Text vergleichbar. */
const moment = z.iso.datetime({ precision: 3 });

export const appointmentFieldsSchema = z.discriminatedUnion('allDay', [
  /** Ganztägig: reine Tage, der letzte zählt mit. */
  z.strictObject({ ...appointment, allDay: z.literal(true), start: day, end: day }).refine(inOrder),
  z
    .strictObject({ ...appointment, allDay: z.literal(false), start: moment, end: moment })
    .refine(inOrder),
]);
export type AppointmentFields = z.infer<typeof appointmentFieldsSchema>;

/** Ein gespeicherter Eintrag. `version` zählt mit jeder Änderung und verrät gleichzeitiges Ändern. */
export const entrySchema = <T extends z.ZodType>(fields: T) =>
  z.object({
    id: z.uuid(),
    version: z.int().positive(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    /** Nur im Studio: wer den Eintrag angelegt hat. Fehlt, wenn die Person nicht mehr dazugehört. */
    createdBy: z.uuid().optional(),
    fields,
  });
export interface Entry<F> {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  createdBy?: string | undefined;
  fields: F;
}
export type Task = Entry<TaskFields>;
export type Appointment = Entry<AppointmentFields>;
