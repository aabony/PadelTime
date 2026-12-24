import { describe, expect, it } from "vitest";
import { crowdOf, shortName, squeezeIn, standbyOf, standbyWindow } from "../src/shared/crowd";
import { promotable } from "../src/shared/newbieCap";

const p = (id: string, name: string, status: string, joinedAt: number) => ({ id, name, status: status as "waitlist", joinedAt, photo: null });
const night = [p("c", "Cara Diaz", "waitlist", 30), p("a", "Ana Duarte", "confirmed", 1), p("b", "Ben", "waitlist", 20), p("d", "Dan Fox", "dropped", 2), p("e", "Eli Katz", "checked_in", 3)];

describe("who's playing and who's next", () => {
  it("shows a first name and last initial", () => {
    expect(shortName("Dana Levi")).toBe("Dana L.");
    expect(shortName("  Ana Maria de la Cruz ")).toBe("Ana C.");
    expect(shortName("Ben")).toBe("Ben");
  });
  it("pictures only people with a place", () => {
    expect(crowdOf(night).map((x) => x.name)).toEqual(["Ana D.", "Eli K."]);
  });
  it("lists the waitlist in the order places are really given out", () => {
    expect(standbyOf(night, "c")).toEqual([{ name: "Ben", me: false }, { name: "Cara D.", me: true }]);
    expect(standbyOf(night, "c").map((x) => x.name)).toEqual(promotable(night, 99, null).map((x) => shortName(x.name)));
  });
  it("keeps your own row in view in a long line, and accounts for everyone", () => {
    expect(standbyWindow(3, 2)).toEqual([{ row: 0 }, { row: 1 }, { row: 2 }]);
    expect(standbyWindow(20, 11)).toEqual([{ row: 0 }, { hidden: 8 }, { row: 9 }, { row: 10 }, { row: 11 }, { row: 12 }, { row: 13 }, { hidden: 6 }]);
    for (let n = 1; n <= 30; n++)
      for (let me = 0; me < n; me++) {
        const w = standbyWindow(n, me);
        expect(w.some((x) => "row" in x && x.row === me)).toBe(true);
        expect(w.reduce((s, x) => s + ("row" in x ? 1 : x.hidden), 0)).toBe(n);
      }
  });
  it("fits any night inside the picture without hiding anyone completely", () => {
    for (const n of [1, 2, 4, 12, 40, 64]) {
      const { bubbles, height } = squeezeIn(n);
      expect(bubbles).toHaveLength(n);
      for (const b of bubbles) {
        expect(b.x - b.size / 2).toBeGreaterThan(-0.01);
        expect(b.x + b.size / 2).toBeLessThan(100.01);
        expect(b.y + b.size / 2).toBeLessThan(height + 0.01);
        for (const o of bubbles) if (o !== b) expect(Math.hypot(o.x - b.x, o.y - b.y)).toBeGreaterThan(b.size * 0.5);
      }
    }
  });
});
