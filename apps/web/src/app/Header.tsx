import { SunMoonIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { AccountMenu } from './AccountMenu';
import { Button } from '@/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu';
import { setTheme, THEMES, useTheme, type Theme } from '@/ui/theme';
import { THEME_LABELS } from './texts';

/** Kopfleiste beider Ebenen. Das Erscheinungsbild ist überall umstellbar. */
export function Header({ children }: { children: ReactNode }) {
  return (
    <header className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-b bg-surface px-4 py-1.5">
      {children}
      <AccountMenu />
      <ThemeMenu />
    </header>
  );
}

function ThemeMenu() {
  const theme = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Erscheinungsbild">
          <SunMoonIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
          {THEMES.map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              {THEME_LABELS[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
