import { useEffect, useRef, useState } from "react";
import { Animated } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { STAGES } from "./stages";
import type { GrowthStage, StageState } from "./types";

// How long the line takes to grow down to a newly reached stage, and its dot to fill.
export const LINE_MS = 220;
export const DOT_MS = 180;

type Values = Record<GrowthStage, Animated.Value>;

function valuesForEveryStage(): Values {
  const values = {} as Values;
  for (const stage of Object.keys(STAGES) as GrowthStage[]) values[stage] = new Animated.Value(0);
  return values;
}

// What the timeline shows, as a key: each stage that applies and the milestone it reached, if any.
export function stagesKey(stages: StageState[]) {
  return stages.map((s) => `${s.stage}:${s.milestone?.id ?? ""}`).join(",");
}

// The timeline's dots and the line into each stage, as values from 0 (to come) to 1 (reached). A line
// into a stage is filled when it and the stage before it are both reached. What's reached when the
// timeline first shows is filled at once; a stage reached while it's showing, by marking it or by
// coming back after a harvest, fills in, the line first and then the dot, one stage after another
// from the top. Under Reduce Motion everything changes at once. settledKey is the stagesKey once
// filling is done, so a congratulation can wait until it's been seen.
export function useStageFill(stages: StageState[] | undefined) {
  const reduceMotion = useReducedMotion();
  const [dots] = useState(valuesForEveryStage);
  const [lines] = useState(valuesForEveryStage);
  const [settledKey, setSettledKey] = useState<string>();
  // The stages reached the last time the timeline was drawn: none yet before it first shows.
  const lastReached = useRef<Set<GrowthStage>>(undefined);

  useEffect(() => {
    if (!stages) return;
    const key = stagesKey(stages);
    const before = lastReached.current;
    const reached = new Set(stages.filter((s) => s.milestone).map((s) => s.stage));
    lastReached.current = reached;

    const filling: Animated.CompositeAnimation[] = [];
    stages.forEach(({ stage }, index) => {
      const isReached = reached.has(stage);
      const previous = stages[index - 1];
      const lineOn = isReached && previous !== undefined && reached.has(previous.stage);
      const newlyReached = isReached && before !== undefined && !before.has(stage);
      if (!newlyReached || reduceMotion) {
        dots[stage].setValue(isReached ? 1 : 0);
        lines[stage].setValue(lineOn ? 1 : 0);
        return;
      }
      dots[stage].setValue(0);
      lines[stage].setValue(0);
      const steps = lineOn
        ? [Animated.timing(lines[stage], { toValue: 1, duration: LINE_MS, useNativeDriver: false })]
        : [];
      steps.push(
        Animated.timing(dots[stage], { toValue: 1, duration: DOT_MS, useNativeDriver: false }),
      );
      filling.push(Animated.sequence(steps));
    });

    // With nothing to fill, this finishes straight away.
    const all = Animated.sequence(filling);
    all.start(({ finished }) => {
      if (finished) setSettledKey(key);
    });
    return () => {
      // Stopped by newer stages: whatever was filling is drawn filled next time.
      all.stop();
    };
  }, [stages, reduceMotion, dots, lines]);

  return { dots, lines, settledKey };
}
