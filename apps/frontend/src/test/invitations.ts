import type {
  IncomingInvitationsResponse,
  InvitationPreviewResponse,
  SentInvitationResponse,
} from '@takt/contracts';
import { http, HttpResponse } from 'msw';

type IncomingInvitation = IncomingInvitationsResponse[number];

let counter = 0;

export function makeIncomingInvitation(
  overrides: Partial<Omit<IncomingInvitation, 'organization'>> & {
    organization?: Partial<IncomingInvitation['organization']>;
  } = {},
): IncomingInvitation {
  counter += 1;
  const { organization, ...rest } = overrides;
  return {
    id: `9d2e4b61-7c1f-4e0a-8a52-${String(counter).padStart(12, '0')}`,
    organization: { name: 'Acme', slug: 'acme', logoUrl: null, ...organization },
    role: 'member',
    invitedByName: 'Анна',
    expiresAt: '2030-01-08T00:00:00.000Z',
    ...rest,
  };
}

/** Answers `GET /api/me/invitations` with the given list. */
export const incomingInvitationsAre = (list: IncomingInvitationsResponse) =>
  http.get('*/api/me/invitations', () => HttpResponse.json(list));

let sentCounter = 0;

export function makeSentInvitation(
  overrides: Partial<SentInvitationResponse> = {},
): SentInvitationResponse {
  sentCounter += 1;
  return {
    id: `5c2e4b61-7c1f-4e0a-8a52-${String(sentCounter).padStart(12, '0')}`,
    email: `guest${sentCounter}@example.com`,
    role: 'member',
    status: 'pending',
    invitedByName: 'Анна',
    sentAt: '2030-01-01T00:00:00.000Z',
    expiresAt: '2030-01-08T00:00:00.000Z',
    ...overrides,
  };
}

/** An invitation preview as `GET /api/invitations?token=` returns it. */
export function makeInvitationPreview(
  overrides: Partial<InvitationPreviewResponse> = {},
): InvitationPreviewResponse {
  return {
    organizationName: 'Acme',
    invitedByName: 'Анна',
    email: 'vera@example.com',
    role: 'member',
    status: 'pending',
    expiresAt: '2030-01-08T00:00:00.000Z',
    accountExists: false,
    ...overrides,
  };
}

/** Answers `GET /api/invitations?token=` with the given preview. */
export const invitationPreviewIs = (preview: InvitationPreviewResponse) =>
  http.get('*/api/invitations', () => HttpResponse.json(preview));

/** Answers `GET /api/invitations?token=` with `404 INVITATION_NOT_FOUND`. */
export const invitationPreviewMissing = () =>
  http.get('*/api/invitations', () =>
    HttpResponse.json(
      {
        statusCode: 404,
        error: 'Not Found',
        message: 'Invitation not found',
        code: 'INVITATION_NOT_FOUND',
      },
      { status: 404 },
    ),
  );
