import { Module, type OnModuleInit } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { IssueActionHandlers } from '../issues/application/issue-action-handlers.js';
import { IssuesModule } from '../issues/issues.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { RetroChangeHandlers } from '../retro/application/retro-change-handlers.js';
import { RetroModule } from '../retro/retro.module.js';
import { ProjectChanges } from './application/ports/project-changes.js';
import { ViewerAccess } from './application/ports/viewer-access.js';
import { WatchProjectUseCase } from './application/use-cases/watch-project.use-case.js';
import { AuthViewerAccess } from './infrastructure/auth-viewer-access.js';
import { InMemoryProjectChanges } from './infrastructure/in-memory-project-changes.js';
import { ProjectChangeListener } from './infrastructure/project-change-listener.js';
import { ProjectUpdatesController } from './presentation/project-updates.controller.js';

/**
 * Live updates bounded context: the stream that tells open pages of a project to read it again. It
 * has no domain and no tables, and other contexts do not know about it.
 */
@Module({
  imports: [AuthModule, OrganizationsModule, ProjectsModule, IssuesModule, RetroModule],
  controllers: [ProjectUpdatesController],
  providers: [
    { provide: ProjectChanges, useClass: InMemoryProjectChanges },
    { provide: ViewerAccess, useClass: AuthViewerAccess },
    ProjectChangeListener,
    WatchProjectUseCase,
  ],
})
export class LiveUpdatesModule implements OnModuleInit {
  constructor(
    private readonly issueActions: IssueActionHandlers,
    private readonly retroChanges: RetroChangeHandlers,
    private readonly listener: ProjectChangeListener,
  ) {}

  onModuleInit(): void {
    this.issueActions.register((action) => this.listener.onIssueAction(action));
    this.retroChanges.register((change) => this.listener.onRetroChange(change));
  }
}
