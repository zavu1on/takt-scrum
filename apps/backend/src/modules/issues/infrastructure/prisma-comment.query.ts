import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { CommentQuery, type CommentView } from '../application/ports/comment.query.js';

@Injectable()
export class PrismaCommentQuery extends CommentQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listByIssue(issueId: string): Promise<CommentView[]> {
    const rows = await this.prisma.db.comment.findMany({
      where: { issueId, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      authorId: row.authorId,
      body: row.body,
      mentions: row.mentions ?? [],
      createdAt: row.createdAt,
      editedAt: row.editedAt,
    }));
  }
}
