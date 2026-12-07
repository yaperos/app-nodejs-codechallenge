import type { ValueTransformer } from 'typeorm';

// pg returns numeric as a string. numeric(14,2) fits in a number without losing precision.
export const decimalTransformer: ValueTransformer = {
  to: (value: number): number => value,
  from: (value: string | null): number | null => (value === null ? null : Number(value)),
};
