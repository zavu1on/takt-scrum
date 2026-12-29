import { Injectable } from '@nestjs/common';
import { GetCompletedSprintTrendUseCase } from '../../check-ins/application/use-cases/get-completed-sprint-trend.use-case.js';
import {
  ReplayConfidence,
  type ReplayConfidenceDay,
  type ReplayConfidenceRequest,
} from '../application/ports/replay-confidence.js';

/** Reads the confidence trend of a completed sprint through the check-ins context. */
@Injectable()
export class CheckInsReplayConfidence extends ReplayConfidence {
  constructor(private readonly getTrend: GetCompletedSprintTrendUseCase) {
    super();
  }

  ofCompleted(request: ReplayConfidenceRequest): Promise<ReplayConfidenceDay[]> {
    return this.getTrend.execute(request);
  }
}
