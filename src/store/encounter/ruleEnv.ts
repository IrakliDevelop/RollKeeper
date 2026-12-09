// The real outside world for the encounter rules: the clock now and the
// store's d20. Build one per store action, so `now` is the action's time.
import type { EncounterRuleEnv } from '@/domain/encounter/env';
import { rollD20 } from '@/store/encounter/ids';

export function createEncounterRuleEnv(): EncounterRuleEnv {
  return { now: new Date().toISOString(), rollD20 };
}
