/**
 * Rule parameters live in code, not in environment variables, so every change goes through
 * a pull request. Bump RULES_VERSION whenever a rule or a parameter changes: each decision
 * stores the version it was made with.
 */
export const RULES_VERSION = '1.0.0';

/** Transactions with a value greater than this amount are rejected. */
export const MAX_TRANSACTION_AMOUNT = '1000.00';
