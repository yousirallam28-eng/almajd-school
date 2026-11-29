// Paging for the "list" op. Never cuts silently: the reply says how many rows match
// (total) and whether more remain (truncated), so the client can fetch the rest.
export const MAX_LIST_LIMIT = 10000;
export const DEFAULT_LIST_LIMIT = 2000;
export const MAX_ROWS_PER_COLLECTION = 100000;

export function paginateList(rows, body = {}) {
  const limit = Math.max(1, Math.min(Number(body.limit) || DEFAULT_LIST_LIMIT, MAX_LIST_LIMIT));
  const offset = Math.max(0, Math.floor(Number(body.offset) || 0));
  const total = rows.length;
  return { records: rows.slice(offset, offset + limit), total, offset, truncated: offset + limit < total };
}
