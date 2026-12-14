import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { MemberDepartureHandlers } from '../member-departure-handlers.js';

export interface DepartAllOrganizationsCommand {
  userId: string;
  now: Date;
}

/**
 * Takes a user out of all their organizations when the account is deleted. Organizations where the
 * user is the only active member are marked deleted, the other memberships are removed.
 */
@Injectable()
export class DepartAllOrganizationsUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly departures: MemberDepartureHandlers,
  ) {}

  /** @throws OwnerHasMembersError when the user is still the Owner among other members */
  async execute(command: DepartAllOrganizationsCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      const found = await this.organizations.findActiveByMember(command.userId);
      for (const listed of found) {
        const organization = await this.organizations.findByIdForUpdate(listed.id);
        if (organization === null) continue;
        const membership = organization.membershipOf(command.userId);
        organization.departAccount(command.userId, command.now);
        await this.organizations.save(organization);
        // An organization marked deleted keeps its memberships, so it can be restored whole.
        if (membership !== undefined && organization.deletedAt === null) {
          await this.departures.notify({
            organizationId: organization.id,
            membershipIds: [membership.id],
            userIds: [membership.userId],
            actorUserId: command.userId,
          });
        }
      }
    });
  }
}
