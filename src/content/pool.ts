import raw from './modifiers.json?raw';
import { loadPool } from './schema';

/** The validated modifier pool, indexed by id. Loaded as `?raw` text so tsconfig
 *  needs no `resolveJsonModule`. */
export const POOL = loadPool(JSON.parse(raw));
