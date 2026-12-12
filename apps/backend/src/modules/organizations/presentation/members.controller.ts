import { Body, Controller, Delete, Get, HttpCode, Param, Patch } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type ChangeMemberRoleRequest,
  type MemberResponse,
  type MembersResponse,
  changeMemberRoleRequestSchema,
  memberResponseSchema,
  membersResponseSchema,
} from '@takt/contracts';
import type { ActiveMembership } from '../application/ports/membership-lookup.js';
import { ChangeMemberRoleUseCase } from '../application/use-cases/change-member-role.use-case.js';
import { ListMembersUseCase } from '../application/use-cases/list-members.use-case.js';
import type { MemberView } from '../application/use-cases/member-view.js';
import { RemoveMemberUseCase } from '../application/use-cases/remove-member.use-case.js';
import { OrganizationRoles } from '../domain/organization-roles.js';
import {
  CurrentMembership,
  OrganizationRoute,
  RequireRoles,
} from './organization-access.decorators.js';

const toMemberResponse = ({ membership, user }: MemberView): MemberResponse =>
  memberResponseSchema.parse({
    membershipId: membership.id,
    userId: membership.userId,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    role: membership.role,
    joinedAt: membership.joinedAt.toISOString(),
  });

@ApiTags('organization-members')
@Controller('organizations/:orgId/members')
export class MembersController {
  constructor(
    private readonly listMembers: ListMembersUseCase,
    private readonly changeMemberRole: ChangeMemberRoleUseCase,
    private readonly removeMember: RemoveMemberUseCase,
  ) {}

  @Get()
  @OrganizationRoute()
  @ApiOkResponse({ standardSchema: membersResponseSchema })
  async list(@CurrentMembership() actor: ActiveMembership): Promise<MembersResponse> {
    return membersResponseSchema.parse(
      (await this.listMembers.execute(actor)).map(toMemberResponse),
    );
  }

  @Patch(':membershipId')
  @OrganizationRoute()
  @RequireRoles(OrganizationRoles.Owner, OrganizationRoles.Admin)
  @ApiOkResponse({ standardSchema: memberResponseSchema })
  async changeRole(
    @CurrentMembership() actor: ActiveMembership,
    @Param('membershipId') membershipId: string,
    @Body({ schema: changeMemberRoleRequestSchema }) body: ChangeMemberRoleRequest,
  ): Promise<MemberResponse> {
    const view = await this.changeMemberRole.execute({
      ...actor,
      targetMembershipId: membershipId,
      role: body.role as OrganizationRoles,
    });
    return toMemberResponse(view);
  }

  @Delete(':membershipId')
  @OrganizationRoute()
  @RequireRoles(OrganizationRoles.Owner, OrganizationRoles.Admin)
  @HttpCode(204)
  async remove(
    @CurrentMembership() actor: ActiveMembership,
    @Param('membershipId') membershipId: string,
  ): Promise<void> {
    await this.removeMember.execute({ ...actor, targetMembershipId: membershipId });
  }
}
