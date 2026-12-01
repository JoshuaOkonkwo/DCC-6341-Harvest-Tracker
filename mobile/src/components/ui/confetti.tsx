import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { Palette } from "@/constants/palette";

// The greens of ui-spec.md, section 1, from darkest to lightest.
const COLORS = [
  Palette.deepGreen,
  Palette.actionGreen,
  Palette.supportingGreen,
  Palette.leafGreen,
  Palette.greenHighlight,
];
// Points along the flight that each piece's path is drawn through, from 0 (start) to 1 (end).
const STEPS = [0, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 1];

type ConfettiProps = {
  // Where the pieces fly out from, in the parent. The middle of it unless given.
  style?: StyleProp<ViewStyle>;
  count?: number;
  // The direction the pieces head in, in degrees clockwise from straight up, and how far either
  // side of it they spread. 180 either side is every direction.
  direction?: number;
  spread?: number;
  // How far a piece travels before gravity wins, and how far gravity pulls it down by the end, in px.
  distance?: [number, number];
  fall?: [number, number];
  delayMs?: number;
  durationMs?: number;
};

type Piece = {
  color: string;
  width: number;
  height: number;
  round: boolean;
  xs: number[];
  ys: number[];
  spin: string;
};

const between = ([min, max]: [number, number]) => min + Math.random() * (max - min);

// A piece shoots out, slowing as it goes, while gravity pulls it down more and more.
function makePiece(
  index: number,
  {
    direction,
    spread,
    distance,
    fall,
  }: Required<Pick<ConfettiProps, "direction" | "spread" | "distance" | "fall">>,
): Piece {
  const degrees = direction + (Math.random() * 2 - 1) * spread;
  const radians = (degrees * Math.PI) / 180;
  const speed = between(distance);
  const vx = Math.sin(radians) * speed;
  const vy = -Math.cos(radians) * speed;
  const gravity = between(fall);
  const round = index % 3 === 0;
  const size = 6 + Math.random() * 4;
  const turn = Math.random() < 0.5 ? -1 : 1;
  return {
    color: COLORS[index % COLORS.length],
    width: size,
    height: round ? size : size * 1.6,
    round,
    xs: STEPS.map((t) => vx * (1 - (1 - t) ** 2)),
    ys: STEPS.map((t) => vy * (1 - (1 - t) ** 2) + gravity * t * t),
    spin: `${turn * (360 + Math.random() * 540)}deg`,
  };
}

// Confetti flying out from a point, played once when it appears: by default a burst in every
// direction, a little more upward, from the middle of whatever holds it. It's decoration only:
// hidden from screen readers, never in the way of a tap, and not shown under Reduce Motion.
export function Confetti({
  style,
  count = 48,
  direction = 0,
  spread = 180,
  distance = [90, 210],
  fall = [150, 250],
  delayMs = 0,
  durationMs = 1800,
}: ConfettiProps) {
  const reduceMotion = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  const [pieces] = useState(() =>
    Array.from({ length: count }, (_, i) => makePiece(i, { direction, spread, distance, fall })),
  );

  useEffect(() => {
    if (reduceMotion) return;
    const flight = Animated.sequence([
      Animated.delay(delayMs),
      Animated.timing(progress, {
        toValue: 1,
        duration: durationMs,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ]);
    flight.start();
    return () => flight.stop();
  }, [progress, reduceMotion, delayMs, durationMs]);

  if (reduceMotion) return null;

  // Hidden until it starts, so pieces waiting on a delay don't sit in a heap.
  const opacity = progress.interpolate({
    inputRange: [0, 0.01, 0.7, 1],
    outputRange: [0, 1, 1, 0],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.08],
    outputRange: [0.3, 1],
    extrapolate: "clamp",
  });

  return (
    <View
      testID="confetti"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.origin, style ?? styles.middle]}
    >
      {pieces.map((piece, i) => (
        <Animated.View
          key={i}
          style={[
            styles.piece,
            {
              width: piece.width,
              height: piece.height,
              left: -piece.width / 2,
              top: -piece.height / 2,
              borderRadius: piece.round ? piece.width / 2 : 1,
              backgroundColor: piece.color,
              opacity,
              transform: [
                { translateX: progress.interpolate({ inputRange: STEPS, outputRange: piece.xs }) },
                { translateY: progress.interpolate({ inputRange: STEPS, outputRange: piece.ys }) },
                {
                  rotate: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["0deg", piece.spin],
                  }),
                },
                { scale },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // A point in the parent that the pieces fly out from.
  origin: { position: "absolute", pointerEvents: "none" },
  middle: { top: "50%", left: "50%" },
  piece: { position: "absolute" },
});
