import type { InviteMembersRequest, SentInvitationResponse } from '@takt/contracts';
import { http, HttpResponse } from 'msw';
import { incomingInvitationsAre, makeSentInvitation } from './invitations';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from './organizations';
import { server } from './server';
import { makeUser, meAs } from './users';

interface Options {
  role?: 'owner' | 'admin' | 'member';
  emailVerified?: boolean;
  invitations?: SentInvitationResponse[];
}

/**
 * The handlers of the invitations of the organization `acme` for a viewer with the given role.
 * POST creates pending invitations, resend and revoke change the stored one, and every call is recorded.
 */
export function invitationsServer({
  role = 'admin',
  emailVerified = true,
  invitations = [],
}: Options = {}) {
  const item = makeOrganizationItem({ name: 'Acme', slug: 'acme', role });
  let list = [...invitations];
  const sent: InviteMembersRequest[] = [];
  const resent: string[] = [];
  const revoked: string[] = [];
  const update = (id: string, change: Partial<SentInvitationResponse>) => {
    list = list.map((invitation) =>
      invitation.id === id ? { ...invitation, ...change } : invitation,
    );
    return list.find((invitation) => invitation.id === id);
  };
  server.use(
    meAs(makeUser({ emailVerified })),
    visitsAccepted(),
    incomingInvitationsAre([]),
    organizationsAre([item]),
    http.get('*/api/organizations/:orgId/invitations', () => HttpResponse.json(list)),
    http.post('*/api/organizations/:orgId/invitations', async ({ request }) => {
      const body = (await request.json()) as InviteMembersRequest;
      sent.push(body);
      const created = body.emails.map((email) => makeSentInvitation({ email, role: body.role }));
      list = [...created, ...list];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.post('*/api/organizations/:orgId/invitations/:id/resend', ({ params }) => {
      resent.push(String(params.id));
      return HttpResponse.json(update(String(params.id), { status: 'pending' }));
    }),
    http.post('*/api/organizations/:orgId/invitations/:id/revoke', ({ params }) => {
      revoked.push(String(params.id));
      return HttpResponse.json(update(String(params.id), { status: 'revoked' }));
    }),
    http.get('*/api/organizations/:orgId/invitations/:id/link', ({ params }) =>
      HttpResponse.json({ url: `https://takt.app/invite/${String(params.id)}-token` }),
    ),
  );
  return { item, sent, resent, revoked };
}
