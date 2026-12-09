import type { RegistryObject } from "./registry.ts";
import type { RoomObject } from "./room.ts";

export interface Env {
  ROOMS: DurableObjectNamespace<RoomObject>;
  REGISTRY: DurableObjectNamespace<RegistryObject>;
  TIME_SCALE?: string;
  ASSETS: Fetcher;
}

export const timeScale = (env: Env) => {
  const n = Number(env.TIME_SCALE ?? "1");
  return Number.isFinite(n) && n > 0 && n <= 1 ? n : 1;
};

export const registryStub = (env: Env) => env.REGISTRY.get(env.REGISTRY.idFromName("global"));
export const roomStub = (env: Env, code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));
