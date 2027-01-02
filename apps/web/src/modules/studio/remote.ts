import {
  committedSchema,
  missingSchema,
  projectStateSchema,
  revisionsSchema,
  studioProjectsSchema,
  type Revisions,
  type StudioProject,
} from '@interior-studio/contracts';
import type { RemoteState, StudioRemote } from '@interior-studio/io';
import { api } from '@/app/api';
import { studioRecords } from '@/modules/library/registers';
import { expectReasons, moveRecords } from '@/modules/studio/move-records';
import { studioPlanning } from '@/modules/planning/places';
import { RECORDS_MOVED } from '@/app/use-loaded';

const path = (orgId: string, rest: string) => `orgs/${orgId}/${rest}`;

/** Gibt es den Eintrag im Studio schon, kam er bei einem früheren Versuch an. */
const once = async (work: Promise<void>) =>
  void (await expectReasons(work, { conflict: undefined }));

export const studioRemote: StudioRemote = {
  state: (orgId, project) =>
    expectReasons(api.get(path(orgId, `projects/${project}`), projectStateSchema), {
      'not-found': undefined,
    }),
  missing: async (orgId, hashes) =>
    (await api.ask(path(orgId, 'contents/missing'), { hashes }, missingSchema)).missing,
  upload: (orgId, sha256, content) => api.upload(path(orgId, `contents/${sha256}`), content),
  download: (orgId, sha256) => api.download(path(orgId, `contents/${sha256}`)),
  commit: async (orgId, project, commit) => {
    const saved = await expectReasons(
      api.ask(path(orgId, `projects/${project}/revisions`), commit, committedSchema),
      { conflict: 'conflict', 'content-missing': 'content-missing', 'not-found': 'gone' } as const,
    );
    return typeof saved === 'string' ? saved : (saved?.revision ?? 'conflict');
  },
  // Im Studio gelten andere Kunden und Mitglieder. Auf dem Gerät gab es beides nicht.
  addTask: (orgId, { id, fields }) =>
    once(studioPlanning(orgId).tasks.create(id, { ...fields, clientId: '', assigneeId: '' })),
  addAppointment: (orgId, { id, fields }) =>
    once(studioPlanning(orgId).appointments.create(id, { ...fields, clientId: '' })),
  addRecords: async (orgId, records) => {
    const arrived = await moveRecords(studioRecords(orgId), records);
    if (arrived.length > 0) window.dispatchEvent(new Event(RECORDS_MOVED));
    return arrived;
  },
};

export const studioProjects = async (orgId: string): Promise<StudioProject[]> =>
  (await api.get(path(orgId, 'projects'), studioProjectsSchema)).projects;

export const studioRevisions = async (
  orgId: string,
  project: string,
): Promise<Revisions['revisions']> =>
  (await api.get(path(orgId, `projects/${project}/revisions`), revisionsSchema)).revisions;

export const studioRevision = (
  orgId: string,
  project: string,
  revision: number,
): Promise<RemoteState> =>
  api.get(path(orgId, `projects/${project}/revisions/${revision}`), projectStateSchema);

export const deleteStudioProject = (orgId: string, project: string, revision: number) =>
  api.remove(path(orgId, `projects/${project}`), { revision });
