/* Result of one unit's deliberation, shared by demo (scripted) and live runs. */
import type { UnitId, Vote } from "./script";

export interface UnitResult {
  unit: UnitId;
  vote: Vote;
  confidence: number;
  log: string[];
  answer: string;
  thinkMs: number;
  model: string;
  error?: string;
}
