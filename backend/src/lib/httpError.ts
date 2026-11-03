// An error the error handler turns into an HTTP response with this status and message.
export function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}
