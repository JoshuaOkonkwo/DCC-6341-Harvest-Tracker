import { act, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { Text } from "react-native";

import { useRefreshOnPull, type Refreshable } from "./pull-to-refresh";
import { Screen } from "./screen";

// A section that loads its own data, refreshed by pulling the page. The test finishes its load.
function Section({ onRefresh }: { onRefresh: (finish: () => void) => void }) {
  const [refreshing, setRefreshing] = useState(false);
  useRefreshOnPull({
    refreshing,
    refresh: () => {
      setRefreshing(true);
      onRefresh(() => setRefreshing(false));
    },
  });
  return <Text>Content</Text>;
}

// The page's pull-to-refresh control, read off its scroll view: the test renderer draws the
// control itself without its props.
function control(): { refreshing: boolean; onRefresh: () => void } | undefined {
  let node = screen.getAllByText("Content")[0].parent;
  while (node && !("refreshControl" in node.props)) node = node.parent;
  return node?.props.refreshControl?.props;
}

async function pull() {
  await act(async () => control()!.onRefresh());
}

describe("pull to refresh", () => {
  it("is off for pages that don't ask for it, such as forms", async () => {
    await render(
      <Screen>
        <Text>Content</Text>
      </Screen>,
    );

    expect(control()).toBeUndefined();
  });

  it("refreshes the page's data and spins while it reloads", async () => {
    const source: Refreshable = { refresh: jest.fn(), refreshing: false };
    const view = await render(
      <Screen refresh={[source]}>
        <Text>Content</Text>
      </Screen>,
    );

    await pull();
    expect(source.refresh).toHaveBeenCalledTimes(1);
    expect(control()!.refreshing).toBe(false);

    await view.rerender(
      <Screen refresh={[{ ...source, refreshing: true }]}>
        <Text>Content</Text>
      </Screen>,
    );
    expect(control()!.refreshing).toBe(true);
  });

  it("refreshes the sections in the page and spins until the last one has reloaded", async () => {
    const finishers: (() => void)[] = [];
    const onRefresh = (finish: () => void) => finishers.push(finish);
    await render(
      <Screen refresh={[]}>
        <Section onRefresh={onRefresh} />
        <Section onRefresh={onRefresh} />
      </Screen>,
    );

    await pull();
    expect(finishers).toHaveLength(2);
    expect(control()!.refreshing).toBe(true);

    await act(async () => finishers[0]());
    expect(control()!.refreshing).toBe(true);
    await act(async () => finishers[1]());
    expect(control()!.refreshing).toBe(false);
  });

  it("leaves sections alone until the page is pulled", async () => {
    const onRefresh = jest.fn();
    await render(
      <Screen refresh={[]}>
        <Section onRefresh={onRefresh} />
      </Screen>,
    );

    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("does nothing in a section of a page that can't be pulled", async () => {
    const onRefresh = jest.fn();
    await render(
      <Screen>
        <Section onRefresh={onRefresh} />
      </Screen>,
    );

    expect(onRefresh).not.toHaveBeenCalled();
    expect(control()).toBeUndefined();
  });
});
