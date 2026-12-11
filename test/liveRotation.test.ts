import { describe, expect, it } from "vitest";
import { americano } from "../src/shared/formats/americano";
import { mexicano } from "../src/shared/formats/mexicano";
import { liveNight, rests } from "./helpers/liveNight";

// Dec 10 (22 players, 3 courts, Mexicano, mixed): "players kept getting dealt back to back".
// With 12 spots and 10 sitting, the 10 who sat must all play next, so at least 2 of the
// 12 who just played go again: two games in a row for 2 people a round is the floor.
// On the clock, with the round after next dealt while one is still being played, the
// dealer should stay at that floor, and nobody should play three in a row.
describe("live night on the clock: back-to-back games stay at the minimum", () => {
  const players = Array.from({ length: 22 }, (_, i) => `p${i}`);
  const genders = Object.fromEntries(players.map((p, i) => [p, i % 2 ? "woman" : "man"])) as Record<string, "woman" | "man">;
  for (const [name, planner] of [["Mexicano", mexicano.planRound], ["Americano", americano.planRound]] as const) {
    // Whole simulated nights: slow on a shared CI runner (Americano's planner searches harder), so a long timeout.
    it(`${name}, 22 players, 3 courts, mixed pairs`, { timeout: 60_000 }, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const rounds = 8;
        const { games } = liveNight(planner, { players, courts: 3, rounds, seed, genders, mixedPairs: true });
        const r = rests(games, players);
        const twoInARow = Object.values(r).reduce((n, x) => n + x.rounds.slice(1).filter((k, i) => k === x.rounds[i] + 1).length, 0);
        expect(twoInARow).toBeLessThanOrEqual(2 * (rounds - 1));
        for (const x of Object.values(r)) {
          const three = x.rounds.some((k, i) => x.rounds[i + 1] === k + 1 && x.rounds[i + 2] === k + 2);
          expect(three).toBe(false);
        }
        const counts = Object.values(r).map((x) => x.games);
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
      }
    });
  }
});

describe("people who missed rounds (latecomers, beginner court) don't add back-to-back games", () => {
  it("22 players, 3 newbies away for round 2, 2 latecomers miss rounds 1–2: two-in-a-rows stay near the floor", { timeout: 60_000 }, () => {
    const players = Array.from({ length: 22 }, (_, i) => `p${i}`);
    const genders = Object.fromEntries(players.map((p, i) => [p, i % 2 ? "woman" : "man"])) as Record<string, "woman" | "man">;
    const away = { p0: [2], p1: [2], p2: [2], p20: [1, 2], p21: [1, 2] };
    let two = 0;
    const N = 30;
    for (let seed = 1; seed <= N; seed++) {
      const { games } = liveNight(mexicano.planRound, { players, courts: 3, rounds: 8, seed, genders, mixedPairs: true, away });
      const r = rests(games, players);
      for (const x of Object.values(r)) two += x.rounds.slice(1).filter((k, i) => k === x.rounds[i] + 1).length;
      const full = players.filter((p) => !(p in away)).map((p) => r[p].games);
      expect(Math.max(...full) - Math.min(...full)).toBeLessThanOrEqual(1);
    }
    // Floor here is ~16 (round 2 has only 5 sitting); fractional credits used to give ~21.
    expect(two / N).toBeLessThan(18.5);
  });
});
