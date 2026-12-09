// What an encounter rule may read from the outside world. Passed in so rules
// stay pure and tests can fix the clock and script the dice.
export interface EncounterRuleEnv {
  /** Current time as an ISO 8601 string. */
  now: string;
  /** Rolls one d20 (1–20). Called once per die, in roll order. */
  rollD20: () => number;
}
