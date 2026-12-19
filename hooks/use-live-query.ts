'use client';

/**
 * Dexie to React. A screen's only data source after first paint.
 *
 * Re-exported rather than wrapped so the Dexie docs apply as written, with one
 * addition: `useLiveRows` returns `undefined` while the first query is in
 * flight, which is the signal a screen uses to tell "loading" from "empty".
 * Rendering an empty state during the first read is the bug this prevents.
 */

export { useLiveQuery } from 'dexie-react-hooks';
import { useLiveQuery } from 'dexie-react-hooks';

export function useLiveRows<T>(
  query: () => Promise<T[]>,
  deps: unknown[] = [],
): { rows: T[]; loading: boolean } {
  const result = useLiveQuery(query, deps);
  return { rows: result ?? [], loading: result === undefined };
}
