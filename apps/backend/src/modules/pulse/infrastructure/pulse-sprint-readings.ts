import { Injectable } from '@nestjs/common';
import type {
  SprintPulseRequest,
  SprintPulseSource,
} from '../../sprints/application/sprint-pulse-gateway.js';
import { SprintPulseReading, SprintPulseZones } from '../../sprints/domain/sprint-pulse-reading.js';
import { MeasureSprintPulsesUseCase } from '../application/use-cases/measure-sprint-pulses.use-case.js';
import { ReadSprintPulsesUseCase } from '../application/use-cases/read-sprint-pulses.use-case.js';
import { PulseZones } from '../domain/sprint-pulse.js';

const ZONES: Record<PulseZones, SprintPulseZones> = {
  [PulseZones.Steady]: SprintPulseZones.Steady,
  [PulseZones.Skip]: SprintPulseZones.Skip,
  [PulseZones.Arrhythmia]: SprintPulseZones.Arrhythmia,
};

/** Gives the sprints context the Pulse of its sprints. */
@Injectable()
export class PulseSprintReadings implements SprintPulseSource {
  constructor(
    private readonly measurePulses: MeasureSprintPulsesUseCase,
    private readonly readPulses: ReadSprintPulsesUseCase,
  ) {}

  async measure(request: SprintPulseRequest): Promise<Map<string, SprintPulseReading>> {
    return toReadings(await this.measurePulses.execute(request));
  }

  async current(request: SprintPulseRequest): Promise<Map<string, SprintPulseReading>> {
    return toReadings(await this.readPulses.execute(request));
  }
}

function toReadings(
  pulses: Map<string, { score: number; zone: PulseZones }>,
): Map<string, SprintPulseReading> {
  return new Map(
    [...pulses].map(([sprintId, { score, zone }]) => [
      sprintId,
      SprintPulseReading.of(score, ZONES[zone]),
    ]),
  );
}
