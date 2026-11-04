jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      signInWithPassword: jest.fn(),
      signUp: jest.fn(),
      signOut: jest.fn(),
      getSession: jest.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
    },
  },
}));

// Screens read the safe-area insets, which come from a provider Expo Router adds at the root. The
// library's own mock gives zero insets without one.
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default,
);

// Reanimated runs its animations on the JavaScript thread in tests. See its testing guide; it also
// needs the resolver set in package.json's jest config.
require("react-native-reanimated").setUpTests();

// AsyncStorage is a native module. Its library ships an in-memory mock for tests.
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
