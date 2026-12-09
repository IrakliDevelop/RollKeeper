import { generateId } from '@/store/character/migrate';
import type { RuleEnv } from '@/domain/character/env';

// The real clock and id generator, for store actions that call domain rules.
export function ruleEnv(): RuleEnv {
  return { now: new Date().toISOString(), newId: generateId };
}
