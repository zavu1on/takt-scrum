import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommentView, issueCommentsQuery, type IssueComment } from '@/entities/comment';
import { projectMembersQuery } from '@/entities/project';
import { useCurrentUser } from '@/entities/session';
import { UserAvatar } from '@/entities/user';
import { AddCommentForm } from '@/features/add-comment';
import { CommentActions, EditCommentForm } from '@/features/manage-comment';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Avatar, AvatarFallback } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { IssueHistory } from './issue-history';

interface IssueCommentsProps {
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. */
  issueKey: string;
  /** Whether the user has `comment`: the form of a new comment is shown then. */
  canComment: boolean;
}

function CommentAvatar({ comment }: { comment: IssueComment }) {
  const { author } = comment;
  if (!author)
    return (
      <Avatar aria-hidden>
        <AvatarFallback>?</AvatarFallback>
      </Avatar>
    );
  return (
    <UserAvatar
      decorative
      user={{ id: author.userId, name: author.name, avatarUrl: author.avatarUrl }}
    />
  );
}

/** The tab «Комментарии N» under the criteria: the list of the comments of the issue. */
export function IssueComments({
  organizationId,
  projectKey,
  issueKey,
  canComment,
}: IssueCommentsProps) {
  const { t } = useTranslation('issue');
  const {
    data: comments,
    isPending,
    isRefetching,
    refetch,
  } = useQuery(issueCommentsQuery(organizationId, projectKey, issueKey));
  const { data: me } = useCurrentUser();
  const [editingId, setEditingId] = useState<string | null>(null);

  // Every explicit member of the project can be mentioned. A failed or slow list gives no candidates.
  const { data: members } = useQuery({
    ...projectMembersQuery(organizationId, projectKey),
    enabled: canComment,
  });
  const candidates = (members ?? []).map((member) => ({
    id: member.userId,
    label: member.name,
    avatarUrl: member.avatarUrl,
  }));

  function renderList() {
    if (comments?.length === 0)
      return <p className="text-sm text-muted-foreground">{t('comments.empty')}</p>;
    if (comments)
      return (
        <ul aria-label={t('comments.list')} className="flex flex-col gap-4">
          {comments.map((comment) => (
            <li key={comment.id}>
              <CommentView
                comment={comment}
                avatar={<CommentAvatar comment={comment} />}
                actions={
                  me && comment.author?.userId === me.id && editingId !== comment.id ? (
                    <CommentActions
                      comment={comment}
                      organizationId={organizationId}
                      projectKey={projectKey}
                      issueKey={issueKey}
                      onEdit={() => setEditingId(comment.id)}
                    />
                  ) : undefined
                }
                content={
                  editingId === comment.id ? (
                    <EditCommentForm
                      comment={comment}
                      organizationId={organizationId}
                      projectKey={projectKey}
                      issueKey={issueKey}
                      candidates={candidates}
                      onDone={() => setEditingId(null)}
                    />
                  ) : undefined
                }
              />
            </li>
          ))}
        </ul>
      );
    if (isPending)
      return (
        <div aria-busy="true" className="flex flex-col gap-3">
          {Array.from({ length: 2 }, (_, row) => (
            <Skeleton key={row} className="h-10 w-full" />
          ))}
        </div>
      );
    return (
      <Alert variant="destructive">
        <AlertTitle>{t('comments.loadFailed')}</AlertTitle>
        <AlertDescription>
          <Button
            variant="outline"
            size="sm"
            disabled={isRefetching}
            onClick={() => void refetch()}
          >
            {t('error.retry')}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Tabs defaultValue="comments">
      <TabsList variant="line" className="w-full justify-start border-b">
        <TabsTrigger value="comments" className="flex-none">
          {comments ? `${t('comments.tab')} ${comments.length}` : t('comments.tab')}
        </TabsTrigger>
        <TabsTrigger value="history" className="flex-none">
          {t('history.tab')}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="comments" className="flex flex-col gap-4 pt-2">
        {renderList()}
        {canComment ? (
          <AddCommentForm
            organizationId={organizationId}
            projectKey={projectKey}
            issueKey={issueKey}
            candidates={candidates}
          />
        ) : null}
      </TabsContent>
      <TabsContent value="history" className="pt-2">
        <IssueHistory organizationId={organizationId} projectKey={projectKey} issueKey={issueKey} />
      </TabsContent>
    </Tabs>
  );
}
