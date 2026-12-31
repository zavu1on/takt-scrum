import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { RetroActor } from '../../domain/retro-actor.js';
import { RetroCardText } from '../../domain/retro-card-text.js';
import { RetroRepository } from '../ports/retro.repository.js';
import { RetroSprints } from '../ports/retro-sprints.js';
import { RetroChangeHandlers } from '../retro-change-handlers.js';
import { findCompletedSprint } from './completed-sprint.js';
import { lockCard } from './locked-card.js';
import { type RetroCardView, RetroCardViews } from './retro-card-views.js';

export interface EditRetroCardCommand {
  organizationId: string;
  projectId: string;
  sprintNumber: number;
  cardId: string;
  userId: string;
  isLead: boolean;
  canJoinRetro: boolean;
  text: string;
}

/** Changes the text of a card. */
@Injectable()
export class EditRetroCardUseCase {
  constructor(
    private readonly sprints: RetroSprints,
    private readonly retros: RetroRepository,
    private readonly views: RetroCardViews,
    private readonly unitOfWork: UnitOfWork,
    private readonly changeHandlers: RetroChangeHandlers,
  ) {}

  async execute(command: EditRetroCardCommand): Promise<RetroCardView> {
    const sprint = await findCompletedSprint(this.sprints, command.projectId, command.sprintNumber);
    const text = RetroCardText.create(command.text);
    const actor = new RetroActor(command.userId, command.isLead, command.canJoinRetro);
    const card = await this.unitOfWork.run(async () => {
      const locked = await lockCard(this.retros, command.organizationId, sprint.id, command.cardId);
      locked.edit(actor, text);
      await this.retros.saveText(locked);
      await this.changeHandlers.notify({
        organizationId: command.organizationId,
        projectId: command.projectId,
      });
      return locked;
    });
    const [view] = await this.views.build(command.organizationId, [card], actor);
    return view!;
  }
}
