import {
  can,
  canManageRole,
  membersSchema,
  ROLES,
  type Me,
  type Members,
  type Role,
  type UpdateMember,
} from '@interior-studio/contracts';
import { useCallback, useEffect, useState } from 'react';
import { refreshAccount } from '@/app/account';
import { api } from '@/app/api';
import { formatDateTime } from '@/app/format';
import { createQueue } from '@/app/queue';
import { ACCOUNT_HREF, orgHref, replaceRouteFrom } from '@/app/route';
import { messageOf, ROLE_LABELS } from '@/app/texts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog';
import { Button } from '@/ui/button';
import { Field } from '@/ui/field';
import { NativeSelect, NativeSelectOption } from '@/ui/native-select';
import { Notice } from '@/ui/notice';
import { AssistantSection } from '@/modules/assistant/AssistantSection';
import { Form, TextField } from './form';

type Membership = Me['memberships'][number];
type Member = Members['members'][number];

/** Blendet nach derselben Rechtetabelle aus, die der Server durchsetzt. */
export function OrgPage({ me, org }: { me: Me; org: Membership }) {
  const { orgId, orgName, role } = org;
  const [list, setList] = useState<Members>();
  const [failure, setFailure] = useState<string>();
  const [removing, setRemoving] = useState<Member>();
  const [enqueue] = useState(createQueue);

  const refresh = useCallback(
    async () => setList(await api.get(`orgs/${orgId}/members`, membersSchema)),
    [orgId],
  );
  useEffect(() => {
    enqueue(refresh).catch((error: unknown) => setFailure(messageOf(error)));
  }, [enqueue, refresh]);

  /** Auch nach einer Ablehnung neu laden: Jemand anderes kann etwas geändert haben. */
  const perform = (action: () => Promise<void>) =>
    enqueue(async () => {
      setFailure(undefined);
      try {
        await action();
      } catch (error) {
        setFailure(messageOf(error));
      }
      await refreshAccount();
      await refresh().catch((error: unknown) => setFailure(messageOf(error)));
    });
  const update = (member: Member, changes: UpdateMember) =>
    void perform(() => api.patch(`orgs/${orgId}/members/${member.userId}`, changes));

  const assignable = ROLES.filter((option) => canManageRole(role, option));
  return (
    <>
      <h1 className="text-xl font-semibold">{orgName}</h1>
      {failure !== undefined && (
        <Notice kind="error" onClose={() => setFailure(undefined)}>
          {failure}
        </Notice>
      )}

      <section className="grid gap-3" aria-labelledby="members">
        <h2 id="members" className="text-base font-semibold">
          Mitglieder
        </h2>
        {list && (
          <table className="w-full text-left" aria-labelledby="members">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="py-2 font-medium">Name</th>
                <th className="font-medium">Rolle</th>
                <th className="font-medium">Einkaufspreise</th>
                <th className="w-28">
                  <span className="sr-only">Aktionen</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.members.map((member) => {
                const manageable = canManageRole(role, member.role);
                return (
                  <tr key={member.userId}>
                    <td className="py-2 pr-4">
                      <div className="text-base font-medium">
                        {member.name}
                        {member.userId === me.user.id && ' (eigenes Konto)'}
                      </div>
                      <div className="break-all text-muted-foreground">{member.email}</div>
                    </td>
                    <td className="pr-4">
                      {manageable ? (
                        <NativeSelect
                          aria-label={`Rolle von ${member.name}`}
                          className="min-w-36"
                          value={member.role}
                          onChange={(event) => update(member, { role: event.target.value as Role })}
                        >
                          {assignable.map((option) => (
                            <NativeSelectOption key={option} value={option}>
                              {ROLE_LABELS[option]}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                      ) : (
                        ROLE_LABELS[member.role]
                      )}
                    </td>
                    <td className="pr-4">
                      {can(role, 'purchasing.grant') ? (
                        <input
                          type="checkbox"
                          className="size-6 accent-primary"
                          aria-label={`${member.name} darf Einkaufspreise sehen`}
                          checked={member.canSeePurchasing}
                          onChange={(event) =>
                            update(member, { canSeePurchasing: event.target.checked })
                          }
                        />
                      ) : member.canSeePurchasing ? (
                        'ja'
                      ) : (
                        'nein'
                      )}
                    </td>
                    <td className="text-right">
                      {manageable && (
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`${member.name} entfernen`}
                          onClick={() => setRemoving(member)}
                        >
                          Entfernen
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {can(role, 'member.manage') && (
        <section className="grid gap-4" aria-labelledby="invitations">
          <h2 id="invitations" className="text-base font-semibold">
            Einladungen
          </h2>
          {list && list.invitations.length > 0 && (
            <ul className="divide-y border-y" aria-labelledby="invitations">
              {list.invitations.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {entry.email}, {ROLE_LABELS[entry.role]}, gültig bis{' '}
                    {formatDateTime(entry.expiresAt)}
                  </span>
                  {canManageRole(role, entry.role) && (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Einladung an ${entry.email} zurückziehen`}
                      onClick={() =>
                        void perform(() => api.remove(`orgs/${orgId}/invitations/${entry.id}`))
                      }
                    >
                      Zurückziehen
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Form
            submitLabel="Einladen"
            action={async (values) => {
              await enqueue(async () => {
                await api.post(`orgs/${orgId}/invitations`, values);
                await refresh();
              });
              return `Die Einladung an ${values.email} ist verschickt. Sie gilt 7 Tage.`;
            }}
          >
            <TextField label="E-Mail-Adresse" name="email" type="email" autoComplete="off" />
            <Field label="Rolle">
              {(control) => (
                <NativeSelect name="role" defaultValue="designer" {...control}>
                  {assignable.map((option) => (
                    <NativeSelectOption key={option} value={option}>
                      {ROLE_LABELS[option]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
            </Field>
          </Form>
        </section>
      )}

      {can(role, 'org.update') && (
        <section className="grid gap-4" aria-labelledby="org-data">
          <h2 id="org-data" className="text-base font-semibold">
            Studiodaten
          </h2>
          <Form
            key={orgName}
            submitLabel="Name speichern"
            action={async (values) => {
              await api.patch(`orgs/${orgId}`, values);
              await refreshAccount();
            }}
          >
            <TextField
              label="Name des Studios"
              name="name"
              defaultValue={orgName}
              maxLength={200}
            />
          </Form>
        </section>
      )}

      {can(role, 'org.update') && <AssistantSection orgId={orgId} />}

      {can(role, 'org.delete') && (
        <section className="grid gap-4" aria-labelledby="org-delete">
          <h2 id="org-delete" className="text-base font-semibold">
            Studio löschen
          </h2>
          <p className="max-w-prose">
            Löscht Studio, Mitgliedschaften, Einladungen, Kundenverzeichnis und Protokoll endgültig.
            Konten und die Projekte auf den Geräten bleiben erhalten.
          </p>
          <Form
            submitLabel="Studio endgültig löschen"
            variant="destructive"
            action={async (values) => {
              await api.remove(`orgs/${orgId}`, values);
              await refreshAccount();
              replaceRouteFrom(orgHref(orgId), ACCOUNT_HREF);
            }}
          >
            <TextField
              label={`Zur Bestätigung „${orgName}“ eingeben`}
              name="confirmName"
              autoComplete="off"
            />
          </Form>
        </section>
      )}

      <AlertDialog open={removing !== undefined} onOpenChange={() => setRemoving(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{removing?.name} entfernen?</AlertDialogTitle>
            <AlertDialogDescription>
              Der Zugang zu {orgName} endet sofort. Das Konto selbst bleibt bestehen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                removing &&
                void perform(() => api.remove(`orgs/${orgId}/members/${removing.userId}`))
              }
            >
              Entfernen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
