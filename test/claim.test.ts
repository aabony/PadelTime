import { describe, expect, it } from "vitest";
import { cardHash, publicName, rankClaims, waysInAfterMerge, type ClaimPlayer } from "../src/shared/claim";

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

describe("folding a new sign-in into the player's account", () => {
  const player = { phone: "+13055550001", phoneVerified: false, email: "13055550001@phone.padeltime.invalid", emailVerified: false };
  it("a new number replaces the old one, and the stand-in email follows it", () => {
    expect(waysInAfterMerge(player, { phone: "+13055550002", phoneVerified: true, email: "13055550002@phone.padeltime.invalid", emailVerified: false })).toEqual({
      phone: "+13055550002",
      phoneVerified: true,
      email: "13055550002@phone.padeltime.invalid",
      emailVerified: false,
    });
  });
  it("a confirmed email keeps the number that was there, still unconfirmed", () => {
    expect(waysInAfterMerge(player, { phone: null, phoneVerified: false, email: "dana@example.com", emailVerified: true })).toEqual({
      ...player,
      email: "dana@example.com",
      emailVerified: true,
    });
  });
  it("a number that was typed but never confirmed is ignored, and a real email survives a new number", () => {
    const typed = waysInAfterMerge(player, { phone: "+13055550009", phoneVerified: false, email: "dana@example.com", emailVerified: true });
    expect(typed.phone).toBe("+13055550001");
    const real = waysInAfterMerge({ ...player, email: "dana@example.com" }, { phone: "+13055550002", phoneVerified: true, email: "13055550002@phone.padeltime.invalid", emailVerified: false });
    expect(real.email).toBe("dana@example.com");
  });
});
