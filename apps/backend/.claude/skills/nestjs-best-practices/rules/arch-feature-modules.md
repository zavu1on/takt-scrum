---
title: Organize by Feature Modules
impact: CRITICAL
impactDescription: "3-5x faster onboarding and development"
tags: architecture, modules, organization, ddd
---

## Organize by Feature Modules

Organize your application into feature modules (bounded contexts) that encapsulate related functionality. Each module is self-contained and split into `domain`, `application`, `infrastructure` and `presentation` layers. Avoid organizing by technical layer across the whole app (all controllers together, all services together). This enables 3-5x faster onboarding and feature development.

**Incorrect (technical layer organization):**

```typescript
// Technical layer organization (anti-pattern)
src/
├── controllers/
│   ├── users.controller.ts
│   ├── orders.controller.ts
│   └── products.controller.ts
├── services/
│   ├── users.service.ts
│   ├── orders.service.ts
│   └── products.service.ts
├── entities/
│   ├── user.entity.ts
│   ├── order.entity.ts
│   └── product.entity.ts
└── app.module.ts  // Imports everything directly
```

**Correct (bounded-context modules with DDD layers):**

```typescript
// Feature module organization: one folder per bounded context
src/
├── modules/
│   ├── sprints/
│   │   ├── domain/                       // Pure TS: no Nest or Prisma imports
│   │   │   ├── sprint.ts
│   │   │   └── sprint-status.ts
│   │   ├── application/
│   │   │   ├── ports/
│   │   │   │   └── sprint-repository.ts  // Abstract class used as a DI token
│   │   │   └── use-cases/
│   │   │       └── start-sprint.use-case.ts
│   │   ├── infrastructure/
│   │   │   └── prisma-sprint-repository.ts // Implements the port with PrismaService
│   │   ├── presentation/
│   │   │   └── sprints.controller.ts     // Zod schemas come from @takt/contracts
│   │   └── sprints.module.ts
│   └── backlog/
│       └── ...
├── prisma/                               // Shared infrastructure (global module)
├── config/
├── common/                               // Filters, interceptors shared by all modules
├── health/
└── app.module.ts
```

```typescript
// modules/sprints/application/ports/sprint-repository.ts
import type { Sprint } from '../../domain/sprint.js';

export abstract class SprintRepository {
  abstract findById(id: string): Promise<Sprint | null>;
  abstract save(sprint: Sprint): Promise<void>;
}

// modules/sprints/sprints.module.ts
import { Module } from '@nestjs/common';
import { SprintRepository } from './application/ports/sprint-repository.js';
import { StartSprintUseCase } from './application/use-cases/start-sprint.use-case.js';
import { PrismaSprintRepository } from './infrastructure/prisma-sprint-repository.js';
import { SprintsController } from './presentation/sprints.controller.js';

@Module({
  controllers: [SprintsController],
  providers: [
    StartSprintUseCase,
    { provide: SprintRepository, useClass: PrismaSprintRepository },
  ],
  exports: [StartSprintUseCase], // Only export what other modules need
})
export class SprintsModule {}

// app.module.ts
import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/app-config.module.js';
import { HealthModule } from './health/health.module.js';
import { SprintsModule } from './modules/sprints/sprints.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [AppConfigModule, PrismaModule, HealthModule, SprintsModule],
})
export class AppModule {}
```

Reference: [NestJS Modules](https://docs.nestjs.com/modules)
