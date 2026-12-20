import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { CommentRepository } from '../application/ports/comment.repository.js';
import { CommentBody } from '../domain/comment-body.js';
import { Comment } from '../domain/comment.js';

@Injectable()
export class PrismaCommentRepository extends CommentRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async save(comment: Comment): Promise<void> {
    const fields = {
      body: comment.body.doc as object,
      mentions: comment.mentions,
      editedAt: comment.editedAt,
      deletedAt: comment.deletedAt,
    };
    await this.prisma.db.comment.upsert({
      where: { id: comment.id },
      create: {
        id: comment.id,
        organizationId: comment.organizationId,
        issueId: comment.issueId,
        authorId: comment.authorId,
        createdAt: comment.createdAt,
        ...fields,
      },
      update: fields,
    });
  }

  async findForUpdate(issueId: string, commentId: string): Promise<Comment | null> {
    const locked = await this.prisma.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM comments
      WHERE issue_id = ${issueId}::uuid AND id = ${commentId}::uuid FOR UPDATE`;
    if (locked.length === 0) return null;
    const row = await this.prisma.db.comment.findUniqueOrThrow({ where: { id: commentId } });
    return Comment.restore({
      id: row.id,
      organizationId: row.organizationId,
      issueId: row.issueId,
      authorId: row.authorId,
      body: CommentBody.restore(row.body),
      mentions: row.mentions ?? [],
      createdAt: row.createdAt,
      editedAt: row.editedAt,
      deletedAt: row.deletedAt,
    });
  }
}
