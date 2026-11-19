import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform, RefreshControl } from "react-native";

import { Palette } from "@/constants/palette";

// Something a page loads that pulling down refreshes: what useResource and usePagedResource return.
export type Refreshable = { refresh: () => void; refreshing: boolean };

type Section = object;

type PullContextValue = {
  // How many times the page has been pulled down.
  pulls: number;
  register: (section: Section) => void;
  unregister: (section: Section) => void;
  // The section's data has reloaded after a pull.
  done: (section: Section) => void;
};

const PullContext = createContext<PullContextValue | null>(null);

// Pull down to refresh, with the platform's own spinner in the same action green as LoadingNote.
// `sources` is the page's own data. Sections inside the page that load their own data, such as a
// planting's photos, join in with useRefreshOnPull, so one pull refreshes the whole page and the
// spinner stays until all of it has reloaded. It spins only for a pull: reloads on returning to the
// page stay silent. Without `sources` there's no control, and sections ignore pulls. `topOffset`
// moves Android's spinner down, below a bar drawn over the page.
export function usePullToRefresh(sources: Refreshable[] | undefined, topOffset?: number) {
  const [pulls, setPulls] = useState(0);
  const [sections, setSections] = useState<ReadonlySet<Section>>(new Set());
  const [busy, setBusy] = useState<ReadonlySet<Section>>(new Set());

  const register = useCallback(
    (section: Section) => setSections((previous) => new Set(previous).add(section)),
    [],
  );
  const unregister = useCallback((section: Section) => {
    setSections((previous) => without(previous, section));
    setBusy((previous) => without(previous, section));
  }, []);
  const done = useCallback(
    (section: Section) => setBusy((previous) => without(previous, section)),
    [],
  );

  const onRefresh = useCallback(() => {
    setPulls((previous) => previous + 1);
    // Every section is busy from the moment of the pull, so the spinner doesn't stop before they
    // have started reloading.
    setBusy(sections);
    for (const source of sources ?? []) source.refresh();
  }, [sections, sources]);

  const context = useMemo(
    () => (sources ? { pulls, register, unregister, done } : null),
    [sources, pulls, register, unregister, done],
  );

  const refreshControl = sources ? (
    <RefreshControl
      refreshing={busy.size > 0 || sources.some((source) => source.refreshing)}
      onRefresh={onRefresh}
      tintColor={Palette.actionGreen}
      colors={[Palette.actionGreen]}
      // Android only: on iOS the offset moves the spinner itself down, into view while at rest.
      progressViewOffset={Platform.OS === "android" ? topOffset : undefined}
    />
  ) : undefined;

  return { refreshControl, context };
}

export function PullProvider({
  value,
  children,
}: {
  value: PullContextValue | null;
  children: ReactNode;
}) {
  return <PullContext.Provider value={value}>{children}</PullContext.Provider>;
}

// Refreshes a section of the page when the page is pulled down, and keeps the spinner going until
// the section's data has arrived. Does nothing on a page without pull to refresh.
export function useRefreshOnPull({ refresh, refreshing }: Refreshable) {
  const context = useContext(PullContext);
  const [section] = useState<Section>(() => ({}));
  const pulls = context?.pulls ?? 0;
  const seen = useRef(pulls);
  const started = useRef(false);

  const register = context?.register;
  const unregister = context?.unregister;
  const done = context?.done;

  useEffect(() => {
    if (!register || !unregister) return;
    register(section);
    return () => unregister(section);
  }, [register, unregister, section]);

  useEffect(() => {
    if (pulls === seen.current) return;
    seen.current = pulls;
    refresh();
  }, [pulls, refresh]);

  useEffect(() => {
    if (refreshing) {
      started.current = true;
    } else if (started.current) {
      started.current = false;
      done?.(section);
    }
  }, [refreshing, done, section]);
}

function without(set: ReadonlySet<Section>, section: Section) {
  if (!set.has(section)) return set;
  const next = new Set(set);
  next.delete(section);
  return next;
}
