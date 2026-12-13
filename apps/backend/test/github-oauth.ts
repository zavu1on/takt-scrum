import type { INestApplication } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { ORIGIN } from './auth-helpers.js';

export interface GithubProfile {
  id: number;
  login: string;
  name: string | null;
  email: string | null;
  avatar_url: string;
}

export interface GithubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
}

/** What the fake GitHub answers. Tests change it with `githubOAuth.set(...)`. */
interface GithubState {
  profile: GithubProfile;
  emails: GithubEmail[];
  accessToken: string;
}

/**
 * Builds a profile with a random id. The database is shared by all test files, and each file
 * runs in its own process, so a counter would give the same id to different files.
 */
export function aGithubProfile(overrides: Partial<GithubProfile> = {}): GithubProfile {
  const id = randomInt(1_000_000, 2_000_000_000);
  return {
    id,
    login: `user-${id}`,
    name: `User ${id}`,
    email: null,
    avatar_url: `https://avatars.githubusercontent.com/u/${id}`,
    ...overrides,
  };
}

let state: GithubState = {
  profile: aGithubProfile(),
  emails: [],
  accessToken: 'gho_test_access_token',
};

// Only the three GitHub addresses are handled. Everything else (supertest to the app) passes through.
const server = setupServer(
  http.post('https://github.com/login/oauth/access_token', () =>
    HttpResponse.json({
      access_token: state.accessToken,
      token_type: 'bearer',
      scope: 'read:user,user:email',
    }),
  ),
  http.get('https://api.github.com/user', () => HttpResponse.json(state.profile)),
  http.get('https://api.github.com/user/emails', () => HttpResponse.json(state.emails)),
);

export const githubOAuth = {
  /** Starts the interception. Call in `beforeAll`. */
  listen() {
    server.listen({ onUnhandledFrame: 'bypass' });
  },
  /** Stops the interception. Call in `afterAll`. */
  close() {
    server.close();
  },
  /** Sets the GitHub account for the next flow. `emails` is the answer of `/user/emails`. */
  set(profile: GithubProfile, emails: GithubEmail[], accessToken = state.accessToken) {
    state = { profile, emails, accessToken };
  },
};

export type SupertestAgent = ReturnType<typeof request.agent>;

export interface GithubFlowResult {
  /** Answer of `sign-in/social` or `link-social`. */
  start: request.Response;
  /** Answer of the callback, a redirect in all normal cases. */
  callback: request.Response;
}

/**
 * Runs the OAuth flow the way a browser does: start, take `state` from the provider URL,
 * then call the callback with the same cookies. The agent keeps the cookies between the steps,
 * so a session cookie set earlier is sent to `link-social`.
 *
 * @param startPath `/api/auth/sign-in/social` or `/api/auth/link-social`
 */
export async function runGithubFlow(
  agent: SupertestAgent,
  startPath: '/api/auth/sign-in/social' | '/api/auth/link-social',
  body: Record<string, unknown> = {},
): Promise<GithubFlowResult> {
  const start = await agent
    .post(startPath)
    .set('Origin', ORIGIN)
    .send({ provider: 'github', callbackURL: '/onboarding', ...body });
  if (typeof start.body.url !== 'string')
    throw new Error(`OAuth start failed: ${start.status} ${JSON.stringify(start.body)}`);
  const url = new URL(start.body.url);
  const callback = await agent.get(
    `/api/auth/callback/github?code=test&state=${url.searchParams.get('state')}`,
  );
  return { start, callback };
}

/** Creates an agent bound to the app. Cookies set by one request are sent with the next. */
export function newAgent(app: INestApplication): SupertestAgent {
  return request.agent(app.getHttpServer());
}
