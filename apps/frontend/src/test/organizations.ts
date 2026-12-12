import type {
  MyOrganizationsResponse,
  OrganizationResponse,
  UpdateOrganizationRequest,
} from '@takt/contracts';
import { http, HttpResponse } from 'msw';
import { server } from './server';
import { makeUser, meAs } from './users';

type OrganizationListItem = MyOrganizationsResponse[number];

let counter = 0;

export function makeOrganizationItem(
  overrides: Partial<OrganizationListItem> = {},
): OrganizationListItem {
  counter += 1;
  return {
    id: `6f1c2a52-6a0e-4a3b-9d61-${String(counter).padStart(12, '0')}`,
    name: 'Acme',
    slug: 'acme',
    logoUrl: null,
    role: 'owner',
    ...overrides,
  };
}

/** Answers `GET /api/organizations` with the given list. */
export const organizationsAre = (list: MyOrganizationsResponse) =>
  http.get('*/api/organizations', () => HttpResponse.json(list));

/** Accepts `PUT /api/organizations/:id/visit` and reports the id. */
export const visitsAccepted = (onVisit?: (organizationId: string) => void) =>
  http.put('*/api/organizations/:orgId/visit', ({ params }) => {
    onVisit?.(String(params.orgId));
    return new HttpResponse(null, { status: 204 });
  });

/** An organization as `GET /api/organizations/:orgId` returns it, built from a list item. */
export function makeOrganizationDetail(
  item: OrganizationListItem,
  overrides: Partial<OrganizationResponse> = {},
): OrganizationResponse {
  return {
    ...item,
    timezone: 'Europe/Moscow',
    workingDays: [1, 2, 3, 4, 5],
    membersCanCreateProjects: true,
    ...overrides,
  };
}

/** Answers `GET /api/organizations/:orgId` with the given organization. */
export const organizationDetailIs = (organization: OrganizationResponse) =>
  http.get('*/api/organizations/:orgId', ({ params }) =>
    params.orgId === organization.id
      ? HttpResponse.json(organization)
      : HttpResponse.json(
          {
            statusCode: 404,
            error: 'Not Found',
            message: 'Not found',
            code: 'ORGANIZATION_NOT_FOUND',
          },
          { status: 404 },
        ),
  );

/** The handlers of one organization with its settings. PATCH requests are applied to it and recorded in `patches`. */
export function organizationSettingsServer(
  role: OrganizationResponse['role'] = 'owner',
  taken: Record<string, string | null> = {},
) {
  const item = makeOrganizationItem({ name: 'Acme', slug: 'acme', role });
  let detail = makeOrganizationDetail(item);
  const patches: UpdateOrganizationRequest[] = [];
  const getDetail = () => detail;
  const setDetail = (next: OrganizationResponse) => {
    detail = next;
  };
  server.use(
    meAs(makeUser()),
    visitsAccepted(),
    http.get('*/api/organizations', () =>
      HttpResponse.json([
        { ...item, name: detail.name, slug: detail.slug, logoUrl: detail.logoUrl },
      ]),
    ),
    http.get('*/api/organizations/slug-availability', ({ request }) => {
      const slug = new URL(request.url).searchParams.get('slug') ?? '';
      return HttpResponse.json(
        slug in taken
          ? { slug, available: false, suggestion: taken[slug] }
          : { slug, available: true, suggestion: null },
      );
    }),
    http.get('*/api/organizations/:orgId', () => HttpResponse.json(detail)),
    http.patch('*/api/organizations/:orgId', async ({ request }) => {
      const body = (await request.json()) as UpdateOrganizationRequest;
      patches.push(body);
      detail = { ...detail, ...body };
      return HttpResponse.json(detail);
    }),
  );
  return { item, patches, getDetail, setDetail };
}
