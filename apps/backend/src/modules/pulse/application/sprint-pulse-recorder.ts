import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../prisma/unit-of-work.js';
import { startsArrhythmia } from '../domain/arrhythmia.js';
import { PulseConfig } from '../domain/pulse-config.js';
import { type CalculatedPulse, SavedPulse } from '../domain/saved-pulse.js';
import { ArrhythmiaHandlers } from './arrhythmia-handlers.js';
import { Clock } from './ports/clock.js';
import { SavedPulses } from './ports/saved-pulses.js';
import { PulseSprints } from './ports/pulse-sprints.js';
import { type SprintPulseMeasurement, SprintPulseMeter } from './sprint-pulse-meter.js';

/** The one place that saves the Pulse of a sprint. */
@Injectable()
export class SprintPulseRecorder {
  constructor(
    private readonly sprints: PulseSprints,
    private readonly meter: SprintPulseMeter,
    private readonly savedPulses: SavedPulses,
    private readonly config: PulseConfig,
    private readonly unitOfWork: UnitOfWork,
    private readonly arrhythmia: ArrhythmiaHandlers,
    private readonly clock: Clock,
  ) {}

  /**
   * @returns the saved Pulse while it is fresh, or a new one; null when the sprint was completed
   * during the measurement
   */
  async read(measurement: SprintPulseMeasurement): Promise<CalculatedPulse | null> {
    const { sprint, today } = measurement;
    const saved = (await this.savedPulses.find([sprint.id])).get(sprint.id);
    if (saved?.isFresh(today, this.config)) return saved;
    return this.record(measurement);
  }

  /**
   * Measures the Pulse of the sprint and saves it. When the sprint moves into the arrhythmia zone,
   * the handlers of `ArrhythmiaHandlers` run in the transaction of the saving.
   * @returns the new Pulse, or null when the sprint is not active any more; nothing is saved then
   */
  async record(measurement: SprintPulseMeasurement): Promise<CalculatedPulse | null> {
    const { organizationId, projectId, sprint, today } = measurement;
    // Taken before the reads: a change that they miss gets a later number.
    const measuredNo = await this.savedPulses.nextNumber();
    const { score, breakdown, reasons } = await this.meter.measure(measurement);
    // A completion moves the open issues out and changes the status in one transaction. So a
    // sprint that is still active after the measurement was measured before any completion.
    const current = await this.sprints.find(projectId, sprint.id);
    if (!current?.isActive) return null;
    const calculation = { day: today, score, breakdown, reasons, measuredNo };
    await this.unitOfWork.run(async () => {
      const replaced = await this.savedPulses.save({
        ...calculation,
        organizationId,
        sprintId: sprint.id,
      });
      if (replaced === null) return;
      if (!startsArrhythmia(replaced.previousScore, score, this.config)) return;
      await this.arrhythmia.notify({
        organizationId,
        projectId,
        sprintId: sprint.id,
        day: today,
        score,
        occurredAt: this.clock.now(),
      });
    });
    return new SavedPulse(sprint.id, 0, { ...calculation, ageMinutes: 0 }) as CalculatedPulse;
  }
}
