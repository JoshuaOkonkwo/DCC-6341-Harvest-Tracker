import { createOrganizationWithManager } from "../repositories/organizationRepository.js";

export type NewOrganization = {
  name: string;
  organizationType: "standard" | "educational";
  description?: string;
  isPublic?: boolean;
  memberLimit?: number;
};

export async function createOrganization(userId: string, input: NewOrganization) {
  return createOrganizationWithManager(userId, input);
}
