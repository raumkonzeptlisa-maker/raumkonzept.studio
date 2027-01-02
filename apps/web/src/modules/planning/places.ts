import {
  appointmentsSchema,
  can,
  canDeleteTask,
  canEditTask,
  clientsSchema,
  membersSchema,
  studioProjectsSchema,
  tasksSchema,
} from '@interior-studio/contracts';
import type { Appointment, AppointmentFields, Task, TaskFields } from '@interior-studio/core';
import type { EntryRegister, ProjectStore, ProjectSummary } from '@interior-studio/io';
import { useMemo } from 'react';
import { api } from '@/app/api';
import { clientHref, projectHref } from '@/app/route';
import { DEVICE, DEVICE_LABEL, useStudios, type Studio } from '@/app/studios';
import { useLoaded } from '@/app/use-loaded';

export type LinkField = 'projectId' | 'clientId';

/** Wozu ein Eintrag gehören kann. Kunden gibt es nur im Studio. */
export interface Link {
  field: LinkField;
  id: string;
  label: string;
  href: string;
  /** Archivierte stehen nicht zur Auswahl. Was zu archivierten Projekten gehört, ruht. */
  archived: boolean;
}

export interface Planning {
  tasks: Task[];
  appointments: Appointment[];
  links: Link[];
  /** Mitglieder des Studios, auf dem Gerät leer. */
  people: { id: string; name: string }[];
}

/** Ein Ort für Aufgaben und Termine und was die angemeldete Person dort darf. */
export interface PlanningPlace {
  id: string;
  label: string;
  /** Fehlt auf diesem Gerät. */
  orgId?: string;
  userId?: string;
  links: { field: LinkField; label: string }[];
  tasks: EntryRegister<TaskFields>;
  appointments: EntryRegister<AppointmentFields>;
  canEditAppointments: boolean;
  canEditTask: (task: Task) => boolean;
  canDeleteTask: (task: Task) => boolean;
  load: () => Promise<Planning>;
}

const projectLinks = (
  projects: readonly Pick<ProjectSummary, 'id' | 'number' | 'title' | 'status'>[],
): Link[] =>
  projects
    .map(({ id, number, title, status }) => ({
      field: 'projectId' as const,
      id,
      label: `${number} ${title}`,
      href: projectHref(id),
      archived: status === 'archived',
    }))
    .sort((a, b) => b.label.localeCompare(a.label, 'de', { numeric: true }));

const register = <F>(path: string, list: EntryRegister<F>['list']): EntryRegister<F> => ({
  list,
  create: (id, fields) => api.post(path, { id, fields }),
  update: (id, version, fields) => api.patch(`${path}/${id}`, { version, fields }),
  remove: (id, version) => api.remove(`${path}/${id}`, { version }),
});

export function studioPlanning(orgId: string) {
  const path = `orgs/${orgId}`;
  return {
    tasks: register<TaskFields>(
      `${path}/tasks`,
      async () => (await api.get(`${path}/tasks`, tasksSchema)).tasks,
    ),
    appointments: register<AppointmentFields>(
      `${path}/appointments`,
      async () => (await api.get(`${path}/appointments`, appointmentsSchema)).appointments,
    ),
  };
}

function devicePlace(store: ProjectStore): PlanningPlace {
  const { tasks, appointments } = store;
  return {
    id: DEVICE,
    label: DEVICE_LABEL,
    links: [{ field: 'projectId', label: 'Projekt' }],
    tasks,
    appointments,
    canEditAppointments: true,
    canEditTask: () => true,
    canDeleteTask: () => true,
    load: async () => {
      const [all, meetings, projects] = await Promise.all([
        tasks.list(),
        appointments.list(),
        store.list(),
      ]);
      // Was zu einem Studioprojekt gehört, liegt im Studio.
      const links = projectLinks(projects.filter(({ studio }) => !studio?.revision));
      return { tasks: all, appointments: meetings, links, people: [] };
    },
  };
}

function studioPlace({ orgId, label, role, userId }: Studio): PlanningPlace {
  const { tasks, appointments } = studioPlanning(orgId);
  return {
    id: orgId,
    label,
    orgId,
    userId,
    links: [
      { field: 'projectId', label: 'Projekt' },
      { field: 'clientId', label: 'Kunde' },
    ],
    tasks,
    appointments,
    canEditAppointments: can(role, 'appointment.edit'),
    canEditTask: ({ createdBy, fields }) =>
      canEditTask(role, userId, { createdBy, assigneeId: fields.assigneeId }),
    canDeleteTask: ({ createdBy }) => canDeleteTask(role, userId, { createdBy }),
    load: async () => {
      const [all, meetings, { projects }, { clients }, { members }] = await Promise.all([
        tasks.list(),
        appointments.list(),
        api.get(`orgs/${orgId}/projects`, studioProjectsSchema),
        api.get(`orgs/${orgId}/clients`, clientsSchema),
        api.get(`orgs/${orgId}/members`, membersSchema),
      ]);
      return {
        tasks: all,
        appointments: meetings,
        links: [
          ...projectLinks(projects),
          ...clients.map(({ id, archived, fields }) => ({
            field: 'clientId' as const,
            id,
            label: fields.name,
            href: clientHref(orgId, id),
            archived,
          })),
        ],
        people: members.map((member) => ({ id: member.userId, name: member.name })),
      };
    },
  };
}

/** Immer zuerst dieses Gerät. Studios kommen dazu, sobald jemand angemeldet ist. */
export function usePlanningPlaces(store: ProjectStore): PlanningPlace[] {
  const studios = useStudios();
  return useMemo(() => [devicePlace(store), ...studios.map(studioPlace)], [store, studios]);
}

export const usePlanning = (place: PlanningPlace | undefined) =>
  useLoaded<Planning>(place?.id, place?.load);
