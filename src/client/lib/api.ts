import type { IdentityInput, JoinResponse, RoomInfo } from "../../shared/protocol.ts";

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  } catch {
    throw new ApiError("NETWORK", "Can't reach CONFLUENCE. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok)
    throw new ApiError(String(body.error ?? "ERROR"), String(body.message ?? "Something went wrong."));
  return body as T;
}

export const createRoom = (id: IdentityInput) =>
  call<JoinResponse>("/api/rooms", { method: "POST", body: JSON.stringify(id) });

export const joinRoom = (code: string, id: IdentityInput) =>
  call<JoinResponse>(`/api/rooms/${code}/join`, { method: "POST", body: JSON.stringify(id) });

export const roomInfo = (code: string) => call<RoomInfo>(`/api/rooms/${code}`);
