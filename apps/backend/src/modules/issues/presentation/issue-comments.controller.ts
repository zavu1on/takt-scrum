import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type Comment as CommentBody,
  type CreateCommentRequest,
  type UpdateCommentRequest,
  commentSchema,
  commentsResponseSchema,
  createCommentRequestSchema,
  updateCommentRequestSchema,
} from '@takt/contracts';
import { z } from 'zod';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from '../../projects/presentation/project-access.decorators.js';
import { AddCommentUseCase } from '../application/use-cases/add-comment.use-case.js';
import { CommentCards } from '../application/use-cases/comment-cards.js';
import { DeleteCommentUseCase } from '../application/use-cases/delete-comment.use-case.js';
import { EditCommentUseCase } from '../application/use-cases/edit-comment.use-case.js';
import { CommentNotFoundError } from '../domain/issues.errors.js';
import { ListCommentsUseCase } from '../application/use-cases/list-comments.use-case.js';
import type { Comment } from '../domain/comment.js';
import { toCommentBody } from './comment.mapper.js';

@ApiTags('issues')
@Controller('organizations/:orgId/projects/:projectKey/issues/:issueRef/comments')
@ProjectRoute()
export class IssueCommentsController {
  constructor(
    private readonly addComment: AddCommentUseCase,
    private readonly listComments: ListCommentsUseCase,
    private readonly editComment: EditCommentUseCase,
    private readonly deleteComment: DeleteCommentUseCase,
    private readonly cards: CommentCards,
  ) {}

  @Get()
  @RequireProjectPermission(ProjectPermissions.View)
  @ApiOkResponse({ standardSchema: commentsResponseSchema })
  async list(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
  ): Promise<CommentBody[]> {
    const cards = await this.listComments.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
    });
    return cards.map(toCommentBody);
  }

  @Post()
  @RequireProjectPermission(ProjectPermissions.Comment)
  @ApiCreatedResponse({ standardSchema: commentSchema })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
    @Body({ schema: createCommentRequestSchema }) body: CreateCommentRequest,
  ): Promise<CommentBody> {
    const comment = await this.addComment.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
      authorId: user.id,
      body: body.body,
    });
    return this.present(project.organizationId, comment);
  }

  @Patch(':commentId')
  @RequireProjectPermission(ProjectPermissions.Comment)
  @ApiOkResponse({ standardSchema: commentSchema })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
    @Param('commentId') commentId: string,
    @Body({ schema: updateCommentRequestSchema }) body: UpdateCommentRequest,
  ): Promise<CommentBody> {
    assertCommentId(commentId);
    const comment = await this.editComment.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
      commentId,
      actorId: user.id,
      body: body.body,
    });
    return this.present(project.organizationId, comment);
  }

  @Delete(':commentId')
  @HttpCode(204)
  @RequireProjectPermission(ProjectPermissions.Comment)
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
    @Param('commentId') commentId: string,
  ): Promise<void> {
    assertCommentId(commentId);
    await this.deleteComment.execute({
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
      commentId,
      actorId: user.id,
    });
  }

  /** The answer to a write has the shape of an item of the list. */
  private async present(organizationId: string, comment: Comment): Promise<CommentBody> {
    const [card] = await this.cards.build(organizationId, [
      {
        id: comment.id,
        authorId: comment.authorId,
        body: comment.body.doc,
        mentions: comment.mentions,
        createdAt: comment.createdAt,
        editedAt: comment.editedAt,
      },
    ]);
    return toCommentBody(card!);
  }
}

/** A value that is not a UUID cannot name a comment, and the database would reject the cast. */
function assertCommentId(commentId: string): void {
  if (!z.uuid().safeParse(commentId).success) {
    throw new CommentNotFoundError('Comment not found');
  }
}
