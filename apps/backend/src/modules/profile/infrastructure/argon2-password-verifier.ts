import { verify } from '@node-rs/argon2';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { PasswordVerifier } from '../application/ports/password-verifier.js';
import { CREDENTIAL_PROVIDER_ID } from './user-profile.mapper.js';

/** Checks the password against the Argon2 hash that Better Auth stores in the credential account. */
@Injectable()
export class Argon2PasswordVerifier extends PasswordVerifier {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async verify(userId: string, password: string): Promise<boolean> {
    const account = await this.prisma.account.findFirst({
      where: { userId, providerId: CREDENTIAL_PROVIDER_ID },
      select: { password: true },
    });
    if (account?.password == null) return false;
    // The parameters are read from the hash itself, and they are the ones of `ARGON2_OPTIONS`.
    return verify(account.password, password);
  }
}
