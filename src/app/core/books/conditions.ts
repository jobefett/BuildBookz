/**
 * What a reader says about their own copy (user_books.condition). It is asked for when the copy
 * is offered, so most copies have none. The ids are the values the database accepts.
 */
export const CONDITIONS = ['like_new', 'used', 'damaged'] as const;
export type Condition = (typeof CONDITIONS)[number];

export function toCondition(value: unknown): Condition | null {
  return CONDITIONS.find((condition) => condition === value) ?? null;
}
