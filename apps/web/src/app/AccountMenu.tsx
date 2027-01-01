import { CircleUserRoundIcon } from 'lucide-react';
import { Button } from '@/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu';
import { signOut, useAccount } from './account';
import { ACCOUNT_HREF, orgHref, SIGN_IN_HREF } from './route';

/** Fehlt ganz, solange es keinen Server gibt. Die App braucht kein Konto. */
export function AccountMenu() {
  const account = useAccount();
  if (account.status === 'signed-out') {
    return (
      <Button asChild variant="ghost" size="sm">
        <a href={SIGN_IN_HREF}>Anmelden</a>
      </Button>
    );
  }
  if (account.status !== 'signed-in') return null;
  const { user, memberships } = account.me;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Konto von ${user.name}`}>
          <CircleUserRoundIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{user.name}</DropdownMenuLabel>
        {memberships.map(({ orgId, orgName }) => (
          <DropdownMenuItem key={orgId} asChild>
            <a href={orgHref(orgId)}>{orgName}</a>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <a href={ACCOUNT_HREF}>Konto und Sicherheit</a>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void signOut()}>Abmelden</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
