import "react-native-url-polyfill/auto";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabasePublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

const isServer = typeof window === "undefined";

const storage = {
  getItem: async (key: string) => {
    if (isServer) return null;

    return AsyncStorage.getItem(key);
  },

  setItem: async (key: string, value: string) => {
    if (isServer) return;

    return AsyncStorage.setItem(key, value);
  },

  removeItem: async (key: string) => {
    if (isServer) return;

    return AsyncStorage.removeItem(key);
  },
};

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
