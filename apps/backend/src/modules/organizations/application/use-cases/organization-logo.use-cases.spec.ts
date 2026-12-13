import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryObjectStorage } from '../../../../storage/testing/in-memory-object-storage.js';
import { FakeImageProcessor } from '../../../../storage/testing/fake-image-processor.js';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import {
  ForbiddenRoleError,
  InvalidLogoImageError,
  LogoNotFoundError,
} from '../../domain/organizations.errors.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { GetOrganizationLogoUseCase } from './get-organization-logo.use-case.js';
import { RemoveOrganizationLogoUseCase } from './remove-organization-logo.use-case.js';
import { UploadOrganizationLogoUseCase } from './upload-organization-logo.use-case.js';

const OWNER = { organizationId: 'o1', membershipId: 'o1-owner' };
const BORIS = { organizationId: 'o1', membershipId: 'boris-membership' };
const image = Buffer.concat([FakeImageProcessor.VALID_IMAGE, Buffer.from('-png')]);
const boris = Membership.restore({
  id: 'boris-membership',
  userId: 'boris',
  role: OrganizationRoles.Member,
  status: MembershipStatuses.Active,
  joinedAt: new Date('2026-12-01T00:00:00Z'),
  removedAt: null,
  lastVisitedAt: null,
});

describe('organization logo use cases', () => {
  let organizations: InMemoryOrganizationRepository;
  let storage: InMemoryObjectStorage;
  let upload: UploadOrganizationLogoUseCase;
  let remove: RemoveOrganizationLogoUseCase;
  let get: GetOrganizationLogoUseCase;

  beforeEach(async () => {
    organizations = new InMemoryOrganizationRepository();
    storage = new InMemoryObjectStorage();
    const unitOfWork = new ImmediateUnitOfWork();
    upload = new UploadOrganizationLogoUseCase(
      organizations,
      unitOfWork,
      storage,
      new FakeImageProcessor(),
    );
    remove = new RemoveOrganizationLogoUseCase(organizations, unitOfWork, storage);
    get = new GetOrganizationLogoUseCase(storage);
    await organizations.save(
      anOrganization({ id: 'o1', ownerId: 'anna', extraMemberships: [boris] }),
    );
  });

  it('stores the logo under the key of its id and serves it', async () => {
    const { organization } = await upload.execute({ ...OWNER, file: image });

    expect(storage.keys()).toEqual([`organization-logos/${organization.logoId}.webp`]);
    const object = await get.execute({ logoId: organization.logoId! });
    expect(object.contentType).toBe('image/webp');
  });

  it('deletes the previous file when the logo is replaced', async () => {
    const first = (await upload.execute({ ...OWNER, file: image })).organization.logoId;

    const second = (await upload.execute({ ...OWNER, file: image })).organization.logoId;

    expect(second).not.toBe(first);
    expect(storage.keys()).toEqual([`organization-logos/${second}.webp`]);
  });

  it('keeps the old logo when the new file is not an image', async () => {
    const first = (await upload.execute({ ...OWNER, file: image })).organization.logoId;

    await expect(upload.execute({ ...OWNER, file: Buffer.from('text') })).rejects.toThrow(
      InvalidLogoImageError,
    );

    expect((await organizations.findById('o1'))!.logoId).toBe(first);
    expect(storage.keys()).toEqual([`organization-logos/${first}.webp`]);
  });

  it('removes the new file when a Member tries to upload', async () => {
    await expect(upload.execute({ ...BORIS, file: image })).rejects.toThrow(ForbiddenRoleError);

    expect(storage.keys()).toEqual([]);
  });

  it('removes the logo and its file', async () => {
    const logoId = (await upload.execute({ ...OWNER, file: image })).organization.logoId!;

    const { organization } = await remove.execute(OWNER);

    expect(organization.logoId).toBeNull();
    expect(storage.keys()).toEqual([]);
    await expect(get.execute({ logoId })).rejects.toThrow(LogoNotFoundError);
  });

  it('does not let a Member remove the logo', async () => {
    await upload.execute({ ...OWNER, file: image });

    await expect(remove.execute(BORIS)).rejects.toThrow(ForbiddenRoleError);
    expect(storage.keys()).toHaveLength(1);
  });

  it('answers not found for an id that is not a UUID', async () => {
    await expect(get.execute({ logoId: '../secret' })).rejects.toThrow(LogoNotFoundError);
  });
});
