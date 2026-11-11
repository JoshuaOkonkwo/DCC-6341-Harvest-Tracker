// Gestures, such as dragging a planting, need the library's own test setup.
import "react-native-gesture-handler/jestSetup";

// The gesture handler's hooks ask Worklets for its UI runtime when they load. Tests get Worklets'
// web build (see the resolver in package.json), which throws there, so it gets a stand-in.
jest.mock("react-native-worklets", () => ({
  ...jest.requireActual("react-native-worklets"),
  getUIRuntimeHolder: () => ({}),
}));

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
