import { supabase } from "./supabase";

const API_URL = process.env.EXPO_PUBLIC_API_URL;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  if (!API_URL) {
    throw new Error("API URL is not configured.");
  }

  // Obtain the current Supabase session.
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session) {
    throw new ApiError(401, "Not authenticated.");
  }

  const headers = new Headers(options.headers);

  headers.set(
    "Authorization",
    `Bearer ${session.access_token}`
  );

  if (options.body) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;

  try {
    response = await fetch(
      `${API_URL}/api/v1${path}`,
      {
        ...options,
        headers,
      }
    );
  } catch {
    throw new Error(
      "Unable to connect to the server. Check your connection."
    );
  }

  // Expected API errors look like:
  // { error: "Some message" }
  if (!response.ok) {
    const body: unknown = await response
      .json()
      .catch(() => null);

    const serverMessage =
      body !== null &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : "Request failed. Please try again.";

    throw new ApiError(response.status, serverMessage);
  }

  // Support endpoints returning 204 No Content.
  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
