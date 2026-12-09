// What a character rule may read from the outside world. Passed in so rules
// stay pure and tests can fix the clock and the ids.
export interface RuleEnv {
  /** Current time as an ISO 8601 string. */
  now: string;
  /** Returns a new unique id. */
  newId: () => string;
}
