import { Injectable } from '@nestjs/common';
import { GetCompletedSprintCardiogramUseCase } from '../../pulse/application/use-cases/get-completed-sprint-cardiogram.use-case.js';
import type { PulseZones } from '../../pulse/domain/sprint-pulse.js';
import {
  ReplayCardiogram,
  type ReplayCardiogramDay,
  type ReplayCardiogramRequest,
} from '../application/ports/replay-cardiogram.js';

/** Reads the Pulse graph of a completed sprint through the pulse context. */
@Injectable()
export class PulseReplayCardiogram extends ReplayCardiogram {
  constructor(private readonly getCardiogram: GetCompletedSprintCardiogramUseCase) {
    super();
  }

  ofCompleted({
    finalPulse,
    ...request
  }: ReplayCardiogramRequest): Promise<{ days: readonly ReplayCardiogramDay[] } | null> {
    return this.getCardiogram.execute({
      ...request,
      // Sprints and Pulse name the zones with the same values.
      final: finalPulse && { score: finalPulse.score, zone: finalPulse.zone as PulseZones },
    });
  }
}
