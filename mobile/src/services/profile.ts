import { apiRequest } from "../lib/api";

export type Profile = {
  id: string;
  firstName: string;
  lastName: string;
};

export type CreateProfileInput = {
  firstName: string;
  lastName: string;
};

// Requires GET /api/v1/me on the backend.
export function getMyProfile() {
  return apiRequest<Profile>("/me");
}

// Calls the endpoint you just implemented.
export function initializeMyProfile(input: CreateProfileInput) {
  return apiRequest<Profile>("/me", {
    method: "POST",
    body: input,
  });
}

export function updateMyProfile(input: CreateProfileInput) {
  return apiRequest<Profile>("/me", { method: "PATCH", body: input });
}
