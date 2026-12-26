import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import { NotificationComposer } from '../../domain/notification-composer.js';
import type { SprintArrhythmia } from '../../domain/sprint-arrhythmia.js';
import { NotificationRepository } from '../ports/notification.repository.js';
import { SprintProjectMembers } from '../ports/sprint-project-members.js';

/**
 * Creates the notifications of the arrhythmia of a sprint, inside the transaction that saves its
 * Pulse.
 */
@Injectable()
export class RecordArrhythmiaUseCase {
  private readonly composer = new NotificationComposer();

  constructor(
    private readonly notifications: NotificationRepository,
    private readonly members: SprintProjectMembers,
  ) {}

  async execute(arrhythmia: SprintArrhythmia): Promise<void> {
    const { organizationId, projectId } = arrhythmia;
    const members = await this.members.listForShare(organizationId, projectId);
    await this.notifications.add(this.composer.composeArrhythmia(arrhythmia, members, newId));
  }
}
