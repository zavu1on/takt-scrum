import { expect } from '@playwright/test';

const MAILPIT_URL = 'http://localhost:8025';

interface MessageSummary {
  ID: string;
  Created: string;
}

interface Message {
  Subject: string;
  Text: string;
}

/** A mail found in Mailpit, with the text body ready for link extraction. */
export interface Mail {
  subject: string;
  text: string;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${MAILPIT_URL}${path}`);
  expect(response.ok, `Mailpit ${path} failed: ${response.status}`).toBe(true);
  return (await response.json()) as T;
}

/**
 * Waits for mails to the address and returns the newest one whose subject matches.
 * Mails are delivered by a background queue, so this polls with a generous timeout.
 *
 * @param to Recipient address, unique per test.
 * @param subject Subject text the mail must contain.
 * @param skip How many matching mails to ignore, counted from the oldest. Use it to wait for a second mail with the same subject.
 */
export async function waitForMail(to: string, subject: string, skip = 0): Promise<Mail> {
  let found: Mail | undefined;
  await expect
    .poll(
      async () => {
        const query = encodeURIComponent(`to:"${to}" subject:"${subject}"`);
        const { messages } = await getJson<{ messages: MessageSummary[] }>(
          `/api/v1/search?query=${query}`,
        );
        if (messages.length <= skip) return false;
        // Mailpit returns the newest first.
        const { ID } = messages[0]!;
        const message = await getJson<Message>(`/api/v1/message/${ID}`);
        found = { subject: message.Subject, text: message.Text };
        return true;
      },
      { message: `no mail "${subject}" for ${to}`, timeout: 30_000 },
    )
    .toBe(true);
  return found!;
}

/** Returns the first http(s) link found in the mail text. */
export function extractLink(mail: Mail): string {
  const match = /https?:\/\/[^\s<>"]+/.exec(mail.text);
  expect(match, `no link in mail "${mail.subject}"`).not.toBeNull();
  return match![0];
}

/**
 * Waits for the invitation mail and returns the mail with the `/invite/<token>` link from it.
 *
 * @param to Address of the invited person.
 * @param inviterName Name in the subject: «<name> приглашает вас в <organization> в Takt».
 * @param organizationName Organization name in the subject.
 */
export async function waitForInvitation(
  to: string,
  inviterName: string,
  organizationName: string,
): Promise<{ mail: Mail; link: string }> {
  const mail = await waitForMail(to, `${inviterName} приглашает вас в ${organizationName} в Takt`);
  const link = extractLink(mail);
  expect(new URL(link).pathname).toMatch(/^\/invite\/[^/]+$/);
  return { mail, link };
}
