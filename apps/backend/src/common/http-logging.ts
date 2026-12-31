import { randomUUID } from 'node:crypto';
import type { Params } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import type { Options } from 'pino-http';
import type { AppConfig } from '../config/app-config.service.js';

/** The parts of the standard request serializer of pino that the log uses. */
interface SerializedRequest {
  method: string;
  url: string;
  remoteAddress?: string;
  headers: { 'user-agent'?: string };
}

/** A path segment in the form that the router compares: decoded and in lower case. */
function comparable(segment: string): string {
  try {
    return decodeURIComponent(segment).toLowerCase();
  } catch {
    return segment.toLowerCase();
  }
}

/**
 * The path of a request as it may be written to the log: without the scheme, host, query string
 * and fragment, with `/` as the only separator and with the invitation token hidden.
 *
 * @example loggedPath('/api/invitations/abc/accept') // '/api/invitations/[Redacted]/accept'
 */
export function loggedPath(originalUrl: string): string {
  // Express reads `\` as `/` and still finds the route. The query and the fragment go first, so
  // that nothing in them is read as a part of the address.
  const address = originalUrl.split(/[?#]/, 1)[0]!.replaceAll('\\', '/');
  // The absolute form (`http://host/path`) would shift the segments, so its start is dropped.
  const path = address.replace(/^[a-z][a-z\d+.-]*:\/\/[^/]*/i, '');
  const segments = path.split('/');
  const filled = segments.flatMap((segment, index) => (segment === '' ? [] : [index]));
  const [first, second, token] = filled;
  if (
    token !== undefined &&
    comparable(segments[first!]!) === 'api' &&
    comparable(segments[second!]!) === 'invitations'
  ) {
    segments[token] = '[Redacted]';
  }
  return segments.join('/');
}

// Only the listed fields reach the log, so a new header or parameter stays out of it until it is
// added here.
const serializers = {
  req: ({ method, url, remoteAddress, headers }: SerializedRequest) => ({
    method,
    path: loggedPath(url),
    ip: remoteAddress,
    user_agent: headers['user-agent'],
  }),
  res: ({ statusCode }: { statusCode: number | null }) => ({ statusCode }),
};

/**
 * Builds the `nestjs-pino` settings of the request log.
 *
 * @param destination - stream that receives the log instead of stdout
 */
export function httpLoggerParams(config: AppConfig, destination?: DestinationStream): Params {
  const options: Options = {
    level: config.logLevel,
    serializers,
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id'];
      const id = typeof incoming === 'string' && incoming !== '' ? incoming : randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    customProps: (req) => ({ request_id: req.id }),
    transport: config.nodeEnv === 'development' ? { target: 'pino-pretty' } : undefined,
  };
  return {
    pinoHttp: destination === undefined ? options : [options, destination],
    // Puts the fields of `PinoLogger.assign` (user_id, org_id) into the "request completed" record.
    assignResponse: true,
  };
}
