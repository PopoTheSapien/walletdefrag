export interface Mail { to: string; subject: string; text: string; code?: string }

export interface Mailer { send(mail: Mail): Promise<void> }

/** Development: prints each mail and keeps the latest ones so the dev mailbox route and tests can read the code. */
export class ConsoleMailer implements Mailer {
  readonly sent: Mail[] = [];
  private readonly quiet: boolean;
  constructor(quiet = false) { this.quiet = quiet; }
  async send(mail: Mail): Promise<void> {
    this.sent.push(mail);
    if (this.sent.length > 200) this.sent.shift();
    if (!this.quiet) console.log(`[mail] to ${mail.to}: ${mail.subject}${mail.code ? ` (code ${mail.code})` : ""}`);
  }
  latestTo(to: string): Mail | undefined {
    for (let i = this.sent.length - 1; i >= 0; i--) if (this.sent[i]!.to === to) return this.sent[i];
    return undefined;
  }
}
