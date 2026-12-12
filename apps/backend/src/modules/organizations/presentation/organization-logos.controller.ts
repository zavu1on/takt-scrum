import { Controller, Get, Param, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { GetOrganizationLogoUseCase } from '../application/use-cases/get-organization-logo.use-case.js';

/** The logo address changes on every upload, so a client may keep the file for a year. */
const LOGO_HEADERS = {
  'Content-Type': 'image/webp',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, max-age=31536000, immutable',
  'Content-Security-Policy': "default-src 'none'",
};

@ApiTags('organizations')
@Controller('organization-logos')
export class OrganizationLogosController {
  constructor(private readonly getLogo: GetOrganizationLogoUseCase) {}

  @Get(':logoId')
  async serve(
    @Param('logoId') logoId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const object = await this.getLogo.execute({ logoId });
    res.set(LOGO_HEADERS);
    return new StreamableFile(object.body, { length: object.size });
  }
}
