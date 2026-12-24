const modulus = 2_147_483_647;
const multiplier = 48_271;
const hashMultiplier = 31;

export interface SeededRandom {
  between: (min: number, max: number) => number;
  chance: (probability: number) => boolean;
  int: (min: number, max: number) => number;
  next: () => number;
  pick: <T>(values: readonly T[]) => T;
  shuffle: <T>(values: readonly T[]) => T[];
  weighted: <T>(values: readonly T[], exponent: number) => T;
}

export function createSeededRandom(seed: string): SeededRandom {
  let state = hashSeed(seed);

  const next = () => {
    state = (state * multiplier) % modulus;
    return (state - 1) / (modulus - 1);
  };

  const between = (min: number, max: number) => min + next() * (max - min);

  const int = (min: number, max: number) => Math.floor(between(min, max + 1));

  const pick = <T>(values: readonly T[]): T => {
    const value = values[int(0, values.length - 1)];
    if (value === undefined) {
      throw new Error("Cannot pick from an empty list.");
    }
    return value;
  };

  const weighted = <T>(values: readonly T[], exponent: number): T => {
    const index = Math.floor(next() ** exponent * values.length);
    const value = values[Math.min(index, values.length - 1)];
    if (value === undefined) {
      throw new Error("Cannot pick from an empty list.");
    }
    return value;
  };

  const shuffle = <T>(values: readonly T[]) => {
    const shuffled = [...values];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swapIndex = int(0, index);
      const current = shuffled[index];
      const swap = shuffled[swapIndex];
      if (current !== undefined && swap !== undefined) {
        shuffled[index] = swap;
        shuffled[swapIndex] = current;
      }
    }
    return shuffled;
  };

  return {
    between,
    chance: (probability: number) => next() < probability,
    int,
    next,
    pick,
    shuffle,
    weighted,
  };
}

function hashSeed(seed: string) {
  let hash = 7;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * hashMultiplier + seed.charCodeAt(index)) % modulus;
  }

  return hash === 0 ? 1 : hash;
}
