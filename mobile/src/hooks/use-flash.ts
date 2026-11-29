import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

// One-time messages left for another screen, such as "Planting added" for the bed the person goes
// back to. Going back can't carry parameters, so the screen that finished the action leaves the
// message here and the screen underneath takes it when it comes back into focus. Kept in memory
// only: a message nobody takes is simply lost when the app closes.
const waiting = new Map<string, string>();

export function leaveFlash(key: string, message: string) {
  waiting.set(key, message);
}

export function takeFlash(key: string) {
  const message = waiting.get(key);
  waiting.delete(key);
  return message;
}

// The message left for this screen, taken each time it comes into focus, so one is only shown until
// the person leaves and comes back. clear() hides it sooner, for example when they start doing
// something else on the screen.
export function useFlash(key: string) {
  const [message, setMessage] = useState<string>();

  useFocusEffect(
    useCallback(() => {
      setMessage(takeFlash(key));
    }, [key]),
  );

  const clear = useCallback(() => setMessage(undefined), []);
  return { message, clear };
}

// The key for messages meant for a garden bed's page.
export function bedFlashKey(gardenBedId: string) {
  return `garden-bed:${gardenBedId}`;
}

// The key for messages meant for a planting's page.
export function plantingFlashKey(plantingId: string) {
  return `planting:${plantingId}`;
}

// The key for messages meant for an organization's page.
export function organizationFlashKey(organizationId: string) {
  return `organization:${organizationId}`;
}

// The key for messages meant for the Organizations tab.
export const ORGANIZATIONS_FLASH_KEY = "organizations";

// The key for messages meant for a class's page.
export function classroomFlashKey(classroomId: string) {
  return `classroom:${classroomId}`;
}

// The key for messages meant for an activity's page.
export function activityFlashKey(activityId: string) {
  return `activity:${activityId}`;
}

// The key for messages meant for a class's list of activities.
export function activitiesFlashKey(classroomId: string) {
  return `activities:${classroomId}`;
}
