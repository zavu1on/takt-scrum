import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { RetroActor } from '../../domain/retro-actor.js';
import { RetroCardText } from '../../domain/retro-card-text.js';
import type { RetroColumns } from '../../domain/retro-columns.js';
import { RetroRepository } from '../ports/retro.repository.js';
import { RetroSprints } from '../ports/retro-sprints.js';
import { RetroChangeHandlers } from '../retro-change-handlers.js';
import { findCompletedSprint } from './completed-sprint.js';
import { type RetroCardView, RetroCardViews } from './retro-card-views.js';

export interface AddRetroCardCommand {
  organizationId: string;
  projectId: string;
  sprintNumber: number;
  userId: string;
  isLead: boolean;
  canJoinRetro: boolean;
  column: RetroColumns;
  text: string;
}

/** Adds a card of the current user to the retro of a completed sprint. */
@Injectable()
export class AddRetroCardUseCase {
  constructor(
    private readonly sprints: RetroSprints,
    private readonly retros: RetroRepository,
    private readonly views: RetroCardViews,
    private readonly unitOfWork: UnitOfWork,
    private readonly changeHandlers: RetroChangeHandlers,
  ) {}

  async execute(command: AddRetroCardCommand): Promise<RetroCardView> {
    const sprint = await findCompletedSprint(this.sprints, command.projectId, command.sprintNumber);
    const text = RetroCardText.create(command.text);
    const card = await this.unitOfWork.run(async () => {
      const retro = await this.retros.openForUpdate({
        id: newId(),
        organizationId: command.organizationId,
        sprintId: sprint.id,
      });
      const added = retro.addCard({
        id: newId(),
        column: command.column,
        text,
        authorId: command.userId,
      });
      await this.retros.addCard(added);
      await this.changeHandlers.notify({
        organizationId: command.organizationId,
        projectId: command.projectId,
      });
      return added;
    });
    const actor = new RetroActor(command.userId, command.isLead, command.canJoinRetro);
    const [view] = await this.views.build(command.organizationId, [card], actor);
    return view!;
  }
}
