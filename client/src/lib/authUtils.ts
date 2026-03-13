import { ApiError } from "@/lib/queryClient";

export function isUnauthorizedError(error: Error): boolean {
  if (error instanceof ApiError) {
    return error.status === 401;
  }
  return /^401:/.test(error.message) || /401/.test(error.message);
}
