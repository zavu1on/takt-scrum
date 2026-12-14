import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { BacklogQuery } from './application/ports/backlog.query.js';
import { IssueNumberSequence } from './application/ports/issue-number-sequence.js';
import { IssueRepository } from './application/ports/issue.repository.js';
import { CreateIssueUseCase } from './application/use-cases/create-issue.use-case.js';
import { GetBacklogUseCase } from './application/use-cases/get-backlog.use-case.js';
import { MoveIssueInBacklogUseCase } from './application/use-cases/move-issue-in-backlog.use-case.js';
import { PrismaBacklogQuery } from './infrastructure/prisma-backlog.query.js';
import { PrismaIssueNumberSequence } from './infrastructure/prisma-issue-number-sequence.js';
import { PrismaIssueRepository } from './infrastructure/prisma-issue.repository.js';
import { IssuesController } from './presentation/issues.controller.js';

/** Issues bounded context. `UnitOfWork` comes from the global `PrismaModule`. */
@Module({
  imports: [OrganizationsModule, ProjectsModule],
  controllers: [IssuesController],
  providers: [
    { provide: IssueRepository, useClass: PrismaIssueRepository },
    { provide: IssueNumberSequence, useClass: PrismaIssueNumberSequence },
    { provide: BacklogQuery, useClass: PrismaBacklogQuery },
    CreateIssueUseCase,
    GetBacklogUseCase,
    MoveIssueInBacklogUseCase,
  ],
})
export class IssuesModule {}
