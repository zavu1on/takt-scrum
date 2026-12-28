import { Injectable } from '@nestjs/common';
import { RetroActor } from '../../domain/retro-actor.js';
import { RetroRepository } from '../ports/retro.repository.js';
import { RetroSprints } from '../ports/retro-sprints.js';
import { findCompletedSprint } from './completed-sprint.js';
import { type RetroCardView, RetroCardViews } from './retro-card-views.js';

export interface GetRetroCommand {
  organizationId: string;
  projectId: string;
  sprintNumber: number;
  userId: string;
  isLead: boolean;
  canJoinRetro: boolean;
}

export interface RetroView {
  sprint: { number: number; name: string };
  /** Newest first. */
  cards: RetroCardView[];
}

/** Reads the retro of a sprint. It writes nothing. */
@Injectable()
export class GetRetroUseCase {
  constructor(
    private readonly sprints: RetroSprints,
    private readonly retros: RetroRepository,
    private readonly views: RetroCardViews,
  ) {}

  async execute(command: GetRetroCommand): Promise<RetroView> {
    const sprint = await findCompletedSprint(this.sprints, command.projectId, command.sprintNumber);
    const cards = await this.retros.listCards(command.organizationId, sprint.id);
    const actor = new RetroActor(command.userId, command.isLead, command.canJoinRetro);
    return {
      sprint: { number: sprint.number, name: sprint.name },
      cards: await this.views.build(command.organizationId, cards, actor),
    };
  }
}
