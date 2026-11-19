import { useCallback, useState } from "react";

import type { Page } from "@/lib/api";

import { useAction } from "./use-action";
import { useResource } from "./use-resource";

type MorePages<T> = { after: Page<T>; items: T[]; nextCursor: string | null };

// A list that arrives a page at a time. The first page loads (and reloads) like useResource, and
// showMore() adds the next one. Pages after the first belong to the first page they were loaded
// after, so reloading the list drops them instead of leaving stale rows. `loadPage` must be stable.
export function usePagedResource<T>(loadPage: (cursor?: string) => Promise<Page<T>>) {
  const loadFirst = useCallback(() => loadPage(undefined), [loadPage]);
  const first = useResource(loadFirst);
  const more = useAction();
  const [pages, setPages] = useState<MorePages<T>>();
  const extra = pages && pages.after === first.data ? pages : undefined;

  const nextCursor = extra ? extra.nextCursor : first.data?.nextCursor;

  async function showMore() {
    const after = first.data;
    if (!after || !nextCursor) return;
    await more.run(async () => {
      const page = await loadPage(nextCursor);
      setPages({
        after,
        items: [...(extra?.items ?? []), ...page.items],
        nextCursor: page.nextCursor,
      });
    });
  }

  const { reload: reloadFirst, refresh: refreshFirst } = first;
  const { clearError: clearMoreError } = more;
  const reload = useCallback(() => {
    clearMoreError();
    reloadFirst();
  }, [clearMoreError, reloadFirst]);
  const refresh = useCallback(() => {
    clearMoreError();
    refreshFirst();
  }, [clearMoreError, refreshFirst]);

  return {
    // undefined until the first page has loaded.
    items: first.data ? [...first.data.items, ...(extra?.items ?? [])] : undefined,
    hasMore: Boolean(nextCursor),
    // Why the list couldn't be loaded or refreshed. The rows already loaded stay in `items`.
    error: first.error,
    reload,
    // For pulling down to refresh; see useResource.
    refresh,
    refreshing: first.refreshing,
    showMore,
    loadingMore: more.busy,
    moreError: more.error,
  };
}
