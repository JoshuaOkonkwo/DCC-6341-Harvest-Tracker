import { Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
  firstName: string;
  lastName: string;
  now: Date;
  onProfile: () => void;
};

export function DashboardHeader({ firstName, lastName, now, onProfile }: Props) {
  const hour = now.getHours();

  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const name = firstName.trim();

  const initials =
    [firstName, lastName]
      .map((part) => part.trim().charAt(0))
      .join("")
      .toUpperCase() || "P";

  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(now);

  return (
    <View style={styles.container}>
      <View style={styles.text}>
        <Text style={styles.date}>{date}</Text>

        <Text accessibilityRole="header" style={styles.greeting}>
          {name ? `${greeting}, ${name}` : greeting}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open profile"
        onPress={onProfile}
        style={styles.avatar}
      >
        <Text style={styles.initials}>{initials}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  text: {
    flex: 1,
  },
  date: {
    color: "#397658",
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    marginBottom: 5,
  },
  greeting: {
    color: "#173C2C",
    fontSize: 23,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#397658",
    alignItems: "center",
    justifyContent: "center",
  },
  initials: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
});
