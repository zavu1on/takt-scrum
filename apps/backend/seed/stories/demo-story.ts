import { MOBILE } from './mobile.js';
import { SHOP } from './shop.js';
import type { DemoStory } from './story-types.js';
import { PROMO_SITE } from './web.js';

export type { DemoProject, DemoStory } from './story-types.js';

/** What happens in the demo organization. The people are in `demo-identity.ts`. */
export const DEMO_STORY: DemoStory = { projects: [SHOP, MOBILE, PROMO_SITE] };
