import { View } from "react-native";

import { Button } from "./button";
import { ErrorNote } from "./error-note";

// What a screen shows when its data can't be loaded: the reason, and a way to try again.
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={{ gap: 12 }}>
      <ErrorNote message={message} />
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </View>
  );
}
