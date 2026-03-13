import { QueryClient, QueryFunction } from "@tanstack/react-query";

/** Error that includes HTTP status and optional redirect URL (e.g. for 401) */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public redirectUrl?: string,
  ) {
    super(message);
    this.name = "ApiError";
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

async function throwIfResNotOk(res: Response): Promise<void> {
  if (!res.ok) {
    const text = await res.text();
    let errorMessage = text || res.statusText;
    let redirectUrl: string | undefined;

    try {
      const json = JSON.parse(text);
      if (json.message) errorMessage = json.message;
      else if (json.error) errorMessage = json.error;
      if (typeof json.redirectUrl === "string") redirectUrl = json.redirectUrl;
    } catch {
      // Not JSON, use the text as-is
    }

    throw new ApiError(errorMessage, res.status, redirectUrl);
  }
}

function redirectIf401(error: unknown): void {
  if (error instanceof ApiError && error.status === 401) {
    window.location.href = error.redirectUrl || "/login";
  }
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
  opts?: { suppress401Redirect?: boolean },
): Promise<Response> {
  const res = await fetch(url, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
  });

  try {
    await throwIfResNotOk(res);
  } catch (error) {
    if (!opts?.suppress401Redirect) {
      redirectIf401(error);
    }
    throw error;
  }
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
    async ({ queryKey }) => {
      // Build URL from queryKey - support both string arrays and objects for query params
      let url = "";
      const params = new URLSearchParams();

      for (const part of queryKey) {
        if (typeof part === "string") {
          url += part;
        } else if (typeof part === "object" && part !== null) {
          // Object represents query parameters
          for (const [key, value] of Object.entries(part)) {
            if (value !== undefined && value !== null) {
              params.set(key, String(value));
            }
          }
        }
      }

      // Append query params if any
      const queryString = params.toString();
      if (queryString) {
        url += (url.includes("?") ? "&" : "?") + queryString;
      }

      const res = await fetch(url, {
        credentials: "include",
      });

      if (unauthorizedBehavior === "returnNull" && res.status === 401) {
        return null;
      }

      try {
        await throwIfResNotOk(res);
      } catch (error) {
        redirectIf401(error);
        throw error;
      }
      return await res.json();
    };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      // Poll every 30 seconds for fresh data (fixes "stats don't update until refresh" issue)
      refetchInterval: 30000,
      refetchOnWindowFocus: true,
      // Data becomes stale after 60 seconds, triggering background refetch
      staleTime: 60000,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
