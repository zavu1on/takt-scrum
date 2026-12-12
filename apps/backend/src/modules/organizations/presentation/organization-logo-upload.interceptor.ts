import { type CallHandler, type ExecutionContext, PayloadTooLargeException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ORG_LOGO_MAX_BYTES } from '@takt/contracts';
import type { Observable } from 'rxjs';
import { LogoTooLargeError } from '../domain/organizations.errors.js';

const MultipartFile = FileInterceptor('file', {
  limits: { fileSize: ORG_LOGO_MAX_BYTES, files: 1 },
});

/**
 * Reads the `file` field of a multipart request into memory (multer default storage).
 * The size limit error of multer becomes a domain error, so that it gets the `LOGO_TOO_LARGE` code.
 */
export class OrganizationLogoUploadInterceptor extends MultipartFile {
  override async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    try {
      return await super.intercept(context, next);
    } catch (error) {
      if (error instanceof PayloadTooLargeException) {
        throw new LogoTooLargeError('Logo is larger than the limit');
      }
      throw error;
    }
  }
}
