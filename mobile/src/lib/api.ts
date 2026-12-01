import { supabase } from "@/lib/supabase";

// A request the API refused, or that never reached it. status is 0 when there was no response.
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const FALLBACK_MESSAGE = "Something went wrong. Please try again.";

// The words to show a person for something that went wrong: the message of an error, or a general
// one for anything else.
export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : FALLBACK_MESSAGE;
}

// What a collection endpoint returns. nextCursor is null on the last page.
export type Page<T> = { items: T[]; nextCursor: string | null };

type Query = Record<string, string | number | undefined>;

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  rawBody?: { bytes: ArrayBuffer; contentType: string };
  query?: Query;
  signal?: AbortSignal;
};

function queryString(query: Query | undefined) {
  const entries = Object.entries(query ?? {}).filter(
    (entry): entry is [string, string | number] => entry[1] !== undefined,
  );
  if (entries.length === 0) return "";
  return `?${entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join("&")}`;
}

// Calls the Harvest Tracker API as the signed-in user. Paths are relative to /api/v1.
export async function apiResponse(path: string, options: RequestOptions = {}) {
  // Expo only inlines EXPO_PUBLIC_ variables written exactly like this.
  const baseUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, "");
  if (!baseUrl) throw new ApiError(0, "The app isn't set up with a server address.");

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "Sign in again to continue.");

  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (options.rawBody) headers["Content-Type"] = options.rawBody.contentType;
  else if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1${path}${queryString(options.query)}`, {
      signal: options.signal,
      method: options.method ?? "GET",
      headers,
      body: options.rawBody?.bytes ?? JSON.stringify(options.body),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }

  if (!response.ok) {
    // The server's own message for a 5xx is always the generic "Internal server error".
    if (response.status >= 500) {
      throw new ApiError(response.status, "Something went wrong on our side. Please try again.");
    }
    const body: unknown = await response.json().catch(() => undefined);
    const message =
      typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
        ? body.error
        : FALLBACK_MESSAGE;
    throw new ApiError(response.status, message);
  }
  return response;
}

export async function apiRequest<T = unknown>(path: string, options: RequestOptions = {}) {
  const response = await apiResponse(path, options);
  if (response.status === 204) return undefined as T;
  return (await response.json().catch(() => undefined)) as T;
}
