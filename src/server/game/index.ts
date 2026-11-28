import type { GameProfile } from "../types";
import { botw } from "./botw";
import { generic } from "./generic";
import { totk } from "./totk";

export interface GameEntry {
  /** Safe to put in a URL or a request: lowercase letters, digits and dashes. */
  id: string;
  /** Shown to the player. */
  name: string;
  profile: GameProfile;
}

export const DEFAULT_GAME = "botw";

export const GAMES: GameEntry[] = [
  { id: "botw", name: "Zelda: Breath of the Wild", profile: botw },
  { id: "totk", name: "Zelda: Tears of the Kingdom", profile: totk },
  { id: "generic", name: "เกมอื่น (ทั่วไป)", profile: generic },
];

export function findGame(id: string): GameEntry | undefined {
  return GAMES.find((g) => g.id === id);
}
