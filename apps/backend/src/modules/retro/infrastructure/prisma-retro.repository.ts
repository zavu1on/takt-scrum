import { Injectable } from '@nestjs/common';
import type { RetroCard as RetroCardRow } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { RetroRepository, type RetroToOpen } from '../application/ports/retro.repository.js';
import { RetroCardText } from '../domain/retro-card-text.js';
import { RetroCard } from '../domain/retro-card.js';
import type { RetroColumns } from '../domain/retro-columns.js';
import { Retro } from '../domain/retro.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Stores retros and their cards with Prisma. */
@Injectable()
export class PrismaRetroRepository extends RetroRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async openForUpdate({ id, organizationId, sprintId }: RetroToOpen): Promise<Retro> {
    // ON CONFLICT DO NOTHING: a second first card waits on the unique index of the sprint and
    // then finds the row of the winner.
    await this.prisma.db.retro.createMany({
      data: [{ id, organizationId, sprintId }],
      skipDuplicates: true,
    });
    // The lock queues the additions, so none of them counts while another one inserts.
    const [row] = await this.prisma.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM retros WHERE sprint_id = ${sprintId}::uuid FOR UPDATE`;
    const cardCount = await this.prisma.db.retroCard.count({ where: { retroId: row!.id } });
    return Retro.restore({ id: row!.id, organizationId, sprintId, cardCount });
  }

  async addCard(card: RetroCard): Promise<void> {
    await this.prisma.db.retroCard.create({
      data: {
        id: card.id,
        organizationId: card.organizationId,
        retroId: card.retroId,
        column: card.column,
        text: card.text.value,
        authorId: card.authorId,
      },
    });
  }

  async listCards(organizationId: string, sprintId: string): Promise<RetroCard[]> {
    const rows = await this.prisma.db.retroCard.findMany({
      where: { organizationId, retro: { sprintId } },
      // The ids are UUID v7, so they grow with the time of the creation.
      orderBy: { id: 'desc' },
    });
    return rows.map(toRetroCard);
  }

  async findCardForUpdate(
    organizationId: string,
    sprintId: string,
    cardId: string,
  ): Promise<RetroCard | null> {
    // The id column is a UUID, so PostgreSQL would reject any other text.
    if (!UUID_PATTERN.test(cardId)) {
      return null;
    }
    const locked = await this.prisma.db.$queryRaw<{ id: string }[]>`
      SELECT c.id FROM retro_cards c
      JOIN retros r ON r.id = c.retro_id
      WHERE c.id = ${cardId}::uuid AND c.organization_id = ${organizationId}::uuid
        AND r.sprint_id = ${sprintId}::uuid
      FOR UPDATE OF c`;
    if (locked.length === 0) return null;
    return toRetroCard(await this.prisma.db.retroCard.findUniqueOrThrow({ where: { id: cardId } }));
  }

  async saveText(card: RetroCard): Promise<void> {
    await this.prisma.db.retroCard.update({
      where: { id: card.id },
      data: { text: card.text.value },
    });
  }

  async deleteCard(cardId: string): Promise<void> {
    await this.prisma.db.retroCard.delete({ where: { id: cardId } });
  }
}

function toRetroCard(row: RetroCardRow): RetroCard {
  return RetroCard.restore({
    id: row.id,
    organizationId: row.organizationId,
    retroId: row.retroId,
    column: row.column as RetroColumns,
    text: RetroCardText.restore(row.text),
    authorId: row.authorId,
  });
}
