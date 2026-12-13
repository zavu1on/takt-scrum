import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { Clock } from '../ports/clock.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { asMember } from './organization-as-member.js';

export interface RecordVisitCommand {
  organizationId: string;
  membershipId: string;
}

/** Remembers that a member opened the organization, so the list of organizations starts with it. */
@Injectable()
export class RecordVisitUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /** @throws OrganizationNotFoundError */
  async execute(command: RecordVisitCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      const { organization, membership } = asMember(
        await this.organizations.findByIdForUpdate(command.organizationId),
        command.membershipId,
      );
      organization.recordVisit(membership, this.clock.now());
      await this.organizations.save(organization);
    });
  }
}
