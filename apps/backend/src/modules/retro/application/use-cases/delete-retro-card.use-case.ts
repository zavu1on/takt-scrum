import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { RetroActor } from '../../domain/retro-actor.js';
import { RetroRepository } from '../ports/retro.repository.js';
import { RetroSprints } from '../ports/retro-sprints.js';
import { RetroChangeHandlers } from '../retro-change-handlers.js';
import { findCompletedSprint } from './completed-sprint.js';
import { lockCard } from './locked-card.js';

export interface DeleteRetroCardCommand {
  organizationId: string;
  projectId: string;
  sprintNumber: number;
  cardId: string;
  userId: string;
  isLead: boolean;
  canJoinRetro: boolean;
}

/** Removes a card for good. */
@Injectable()
export class DeleteRetroCardUseCase {
  constructor(
    private readonly sprints: RetroSprints,
    private readonly retros: RetroRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly changeHandlers: RetroChangeHandlers,
  ) {}

  async execute(command: DeleteRetroCardCommand): Promise<void> {
    const sprint = await findCompletedSprint(this.sprints, command.projectId, command.sprintNumber);
    const actor = new RetroActor(command.userId, command.isLead, command.canJoinRetro);
    await this.unitOfWork.run(async () => {
      const card = await lockCard(this.retros, command.organizationId, sprint.id, command.cardId);
      card.assertDeletableBy(actor);
      await this.retros.deleteCard(card.id);
      await this.changeHandlers.notify({
        organizationId: command.organizationId,
        projectId: command.projectId,
      });
    });
  }
}
