import { Throttle } from '@nestjs/throttler';

/**
 * Own rate limit of a read that every viewer repeats after each live update. Users behind the proxy
 * share one IP, so a busy team would use up the global limit.
 */
export const LiveReadThrottle = () => Throttle({ default: { limit: 600, ttl: 60_000 } });
