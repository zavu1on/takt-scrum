import { Controller, type MessageEvent, Req, Sse } from '@nestjs/common';
import { ApiOkResponse, ApiProduces } from '@nestjs/swagger';
import { type ProjectUpdate, projectUpdateSchema } from '@takt/contracts';
import { fromNodeHeaders } from 'better-auth/node';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import {
  CurrentProjectAccess,
  ProjectRoute,
} from '../../projects/presentation/project-access.decorators.js';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import { WatchProjectUseCase } from '../application/use-cases/watch-project.use-case.js';

@ProjectRoute()
@Controller('organizations/:orgId/projects/:projectKey/updates')
export class ProjectUpdatesController {
  constructor(private readonly watchProject: WatchProjectUseCase) {}

  @Sse()
  @ApiProduces('text/event-stream')
  @ApiOkResponse({ standardSchema: projectUpdateSchema })
  updates(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Req() request: Request,
  ): Observable<MessageEvent> {
    const viewer = {
      headers: fromNodeHeaders(request.headers),
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
    };
    // The connection ends with the stream. Kept alive, it would hold up `httpServer.close()`,
    // which drops only the connections that are idle at the moment of the call.
    const { socket, res } = request;
    res?.once('finish', () => socket.end(() => socket.destroy()));
    return new Observable((subscriber) =>
      this.watchProject.execute({
        viewer,
        sink: {
          send: (kind) => {
            const update: ProjectUpdate = { kind: `${kind}` };
            subscriber.next({ data: update });
          },
          keepAlive: () => subscriber.next({ comment: '' }),
          close: () => subscriber.complete(),
        },
      }),
    );
  }
}
