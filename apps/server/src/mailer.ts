import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { newId } from '@interior-studio/core';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Legt E-Mails als Textdateien ab. Für den echten Betrieb fehlt noch der Versandanbieter. */
export class Mailer {
  constructor(private readonly folder: string) {}

  async send(mail: Mail): Promise<void> {
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    await writeFile(
      path.join(this.folder, `${newId()}.txt`),
      `An: ${mail.to}\nBetreff: ${mail.subject}\n\n${mail.text}\n`,
      { mode: 0o600 },
    );
  }
}
