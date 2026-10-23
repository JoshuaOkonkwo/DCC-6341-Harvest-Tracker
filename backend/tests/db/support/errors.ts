// The HTTP status of the error a service call rejects with, or undefined when it succeeds.
export async function errorStatus(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { status?: number }).status ?? 500;
  }
  return undefined;
}

// The message of the error a service call rejects with, or undefined when it succeeds.
export async function errorMessage(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as Error).message;
  }
  return undefined;
}
