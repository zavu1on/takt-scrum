import { DomainError } from '../../../shared/domain/domain-error.js';

/** The project key is not 2 to 6 uppercase Latin letters. */
export class InvalidProjectKeyError extends DomainError {}

/** Another project of the organization, archived or not, already uses the key. */
export class ProjectKeyTakenError extends DomainError {}

/** The project does not exist in the organization of the caller. */
export class ProjectNotFoundError extends DomainError {}

/** A Member tried to create a project while the organization does not allow it. */
export class ProjectCreationForbiddenError extends DomainError {}

/** The project name is shorter than 2 or longer than 64 characters after trimming. */
export class InvalidProjectNameError extends DomainError {}

/** The project description is longer than 2000 characters after trimming. */
export class InvalidProjectDescriptionError extends DomainError {}

/** The sprint length is not 7, 14, 21 or 28 days. */
export class InvalidSprintLengthError extends DomainError {}

/** The effective role of the user in the project does not allow the action. */
export class ProjectPermissionDeniedError extends DomainError {}

/** The membership already has a role in the project. */
export class AlreadyProjectMemberError extends DomainError {}

/** The membership is not a member of the project. */
export class ProjectMemberNotFoundError extends DomainError {}

/** The change would leave the project without an explicit Lead. */
export class LastProjectLeadError extends DomainError {}

/** The membership is not an active membership of the organization of the project. */
export class OrganizationMemberNotFoundError extends DomainError {}
