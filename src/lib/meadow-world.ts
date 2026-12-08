export type WorldMood = 'idle' | 'scanning' | 'protected' | 'warning' | 'critical';

export type SpiritReactionType =
  | 'hop' // Squash-stretch joyful upward leap with happy crescent eyes
  | 'twirl' // Playful elastic 360deg spin + side-lobe flutter
  | 'bloom' // Luminous expanding double halo ring + gentle hover puff
  | 'wave' // Curious head-tilt wiggle + double blink
  | 'celebrate' // Analysis complete / refresh done joyful double-bounce
  | 'alert' // Focused protective shiver + warm terracotta aura ring
  | 'scan_start'; // Determined upward rise + swirling alpine breeze burst

export interface WindGustPayload {
  /** Normalized viewport X (0..1), defaults to 0.5 */
  xNorm?: number;
  /** Normalized viewport Y (0..1), defaults to 0.5 */
  yNorm?: number;
  /** Gust strength 0.3..2.0 (1.0 = click gust, 1.5 = deep refresh surge) */
  strength?: number;
  /** -1 = sweep left, 0 = radial shockwave outward, 1 = sweep right (default 1) */
  direction?: -1 | 0 | 1;
  /** Visual shimmer accent for streamline/pollen/ripple tint */
  tint?: 'emerald' | 'sunlit' | 'alpine' | 'terracotta';
}

export interface MeadowEventHandlers {
  onWindGust?: (gust: Required<WindGustPayload>) => void;
  onSpiritReaction?: (reaction: SpiritReactionType) => void;
  onMoodChange?: (mood: WorldMood) => void;
}

const CLICK_REACTION_CYCLE: readonly SpiritReactionType[] = [
  'hop',
  'twirl',
  'bloom',
  'wave',
];

const subscribers = new Set<MeadowEventHandlers>();
let currentMood: WorldMood = 'idle';
let clickCycleIndex = 0;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function nextSpiritClickReaction(): SpiritReactionType {
  const reaction = CLICK_REACTION_CYCLE[clickCycleIndex % CLICK_REACTION_CYCLE.length];
  clickCycleIndex = (clickCycleIndex + 1) % CLICK_REACTION_CYCLE.length;
  return reaction;
}

export function triggerWindGust(payload?: WindGustPayload): void {
  const normalized: Required<WindGustPayload> = {
    xNorm: clamp(payload?.xNorm ?? 0.5, 0, 1),
    yNorm: clamp(payload?.yNorm ?? 0.5, 0, 1),
    strength: clamp(payload?.strength ?? 1.0, 0.3, 2.0),
    direction: payload?.direction ?? 1,
    tint: payload?.tint ?? 'sunlit',
  };

  subscribers.forEach((handler) => {
    if (handler.onWindGust) {
      try {
        handler.onWindGust(normalized);
      } catch {
        // Isolate subscriber errors so the living world never stalls
      }
    }
  });
}

export function triggerSpiritReaction(type?: SpiritReactionType): void {
  const resolved: SpiritReactionType = type ?? nextSpiritClickReaction();
  subscribers.forEach((handler) => {
    if (handler.onSpiritReaction) {
      try {
        handler.onSpiritReaction(resolved);
      } catch {
        // Isolate subscriber errors
      }
    }
  });
}

export function setWorldMood(mood: WorldMood): void {
  if (mood === currentMood) return;
  currentMood = mood;
  subscribers.forEach((handler) => {
    if (handler.onMoodChange) {
      try {
        handler.onMoodChange(mood);
      } catch {
        // Isolate subscriber errors
      }
    }
  });
}

export function getCurrentWorldMood(): WorldMood {
  return currentMood;
}

export function subscribeMeadowEvents(handlers: MeadowEventHandlers): () => void {
  subscribers.add(handlers);
  return () => {
    subscribers.delete(handlers);
  };
}
