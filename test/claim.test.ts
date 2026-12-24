import { describe, expect, it } from "vitest";
import { cardHash, publicName, rankClaims, type ClaimPlayer } from "../src/shared/claim";

const p = (name: string, points: number, games = 4): ClaimPlayer => ({ id: name, name, points, games, nights: 1, claimed: false });

describe("the claim list", () => {
  it("shows a first name and a last initial, never the whole last name", () => {
    expect(publicName("Dana", "Levi")).toBe("Dana L.");
    expect(publicName(" Dana  Rose ", "de Levi")).toBe("Dana Rose D.");
    expect(publicName("Dana", null)).toBe("Dana");
  });
  it("ranks by points, then fewer games, then name", () => {
    expect(rankClaims([p("B", 10), p("C", 10, 3), p("A", 10), p("D", 20)]).map((x) => x.name)).toEqual(["D", "C", "A", "B"]);
  });
  it("redraws the link picture when a name or a score changes, not when someone claims", () => {
    const list = [p("A", 10), p("B", 5)];
    expect(cardHash([{ ...list[0], claimed: true }, list[1]])).toBe(cardHash(list));
    expect(cardHash([{ ...list[0], points: 11 }, list[1]])).not.toBe(cardHash(list));
  });
});
