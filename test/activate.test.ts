import { describe, expect, it } from "vitest";
import { activateSteps, addAsked, contactToConfirm, isNewcomer, parseAsked } from "../src/shared/activate";
import { EMPTY_PROFILE, validateProfileAnswers } from "../src/shared/profile";
import { EMPTY_EXTRAS, parseInstagram, readExtras, tennisLabel } from "../src/shared/profileExtras";
import type { UserInfo } from "../src/shared/types";

const user = (over: Partial<UserInfo> = {}): UserInfo => ({
  ...EMPTY_PROFILE,
  ...EMPTY_EXTRAS,
  id: "u",
  name: "Ana Ruiz",
  email: "ana@example.com",
  emailVerified: true,
  phoneVerified: true,
  photo: null,
  isOrganizer: false,
  isAdmin: false,
  profileComplete: false,
  asked: [],
  ...over,
});
// Answered what others see, so only what a test is about gets asked.
const full = { showBirthday: true, showInstagram: true, firstName: "Ana", lastName: "Ruiz", phone: "+13055550123", dob: "1990-05-04", gender: "woman" as const, level: 3 };
const asks = (u: UserInfo, requiredOnly = false) => activateSteps(u, requiredOnly).map((s) => `${s.id}: ${s.questions.join(" ")}`);

describe("activateSteps", () => {
  it("a complete profile is asked only the optional questions", () => {
    expect(asks(user(full))).toEqual(["photo: photo instagram", "about: heardFrom", "game: tennis"]);
    expect(asks(user(full), true)).toEqual([]);
  });
  it("an account the organizer set up confirms its name once and adds what's missing", () => {
    const u = user({ ...full, dob: null, gender: null, level: null });
    expect(asks(u)).toEqual(["photo: photo instagram", "about: name gender dob heardFrom", "game: level tennis"]);
    expect(asks(u, true)).toEqual(["about: name gender dob", "game: level"]);
    expect(asks({ ...u, asked: ["name"] }, true)).toEqual(["about: gender dob", "game: level"]);
  });
  it("answered or skipped optional questions don't come back; a required one does until it's there", () => {
    expect(asks(user({ ...full, photo: "/api/photos/x", instagram: "ana", heardFrom: "Ben", playsTennis: false }))).toEqual([]);
    expect(asks(user({ ...full, asked: ["photo", "instagram", "heardFrom", "tennis"] }))).toEqual([]);
    expect(asks(user({ ...full, dob: null, asked: ["photo", "instagram", "name", "dob", "heardFrom", "tennis"] }))).toEqual(["about: dob"]);
  });
  it("a question added later is asked on its own", () => {
    expect(asks(user({ ...full, asked: ["photo", "instagram", "heardFrom"] }))).toEqual(["game: tennis"]);
  });
});

it("asks what other players see once, and again only for an Instagram nobody asked about", () => {
  const seen = { ...full, asked: parseAsked("photo,instagram,heardFrom,tennis") };
  expect(asks(user({ ...seen, showBirthday: null, showInstagram: null }))).toEqual(["sharing: sharing"]);
  expect(asks(user({ ...seen, showInstagram: null }))).toEqual([]);
  expect(asks(user({ ...seen, instagram: "ana", showInstagram: null }))).toEqual(["sharing: sharing"]);
  expect(asks(user({ ...seen, showBirthday: null, asked: [...seen.asked, "sharing"] }))).toEqual([]);
  expect(asks(user({ ...seen, showBirthday: null }), true)).toEqual([]);
});

describe("contactToConfirm", () => {
  const standIn = "13055550123@phone.padeltime.invalid";
  it("is whichever way in they haven't confirmed", () => {
    expect(contactToConfirm(user(full))).toBeNull();
    expect(contactToConfirm(user({ ...full, email: standIn, emailVerified: false }))).toBe("email");
    expect(contactToConfirm(user({ ...full, emailVerified: false }))).toBe("email"); // typed in by an organizer
    expect(contactToConfirm(user({ ...full, phoneVerified: false }))).toBe("phone");
    expect(contactToConfirm(user({ ...full, phone: null, phoneVerified: false }))).toBe("phone");
  });
  it("comes first, also when only what's required is asked, until it's done", () => {
    const u = user({ ...full, dob: null, phoneVerified: false, asked: ["contact", "name"] });
    expect(asks(u, true)).toEqual(["contact: contact", "about: dob"]);
  });
});

describe("isNewcomer", () => {
  it("only an account nobody knows anything about", () => {
    expect(isNewcomer(user({ name: "" }))).toBe(true);
    expect(isNewcomer(user({ name: "ana" }))).toBe(true);
    expect(isNewcomer(user())).toBe(false); // a display name from before the form
    expect(isNewcomer(user({ firstName: "Ana" }))).toBe(false);
  });
});

describe("asked", () => {
  it("adds to what's stored and ignores anything unknown", () => {
    expect(parseAsked(null)).toEqual([]);
    expect(parseAsked("tennis,gone,photo")).toEqual(["photo", "tennis"]);
    expect(addAsked(["photo"], ["tennis", "nope", 3])).toBe("photo,tennis");
    expect(addAsked([], "photo")).toBeNull();
  });
});

describe("validateProfileAnswers", () => {
  it("returns only what was sent", () => {
    expect(validateProfileAnswers({ level: 2, other: 1 })).toEqual({ ok: true, profile: { level: 2 } });
    expect(validateProfileAnswers({})).toEqual({ ok: true, profile: {} });
  });
  it("refuses an empty required answer and a wrong one", () => {
    expect(validateProfileAnswers({ dob: "" })).toEqual({ ok: false, error: "Date of birth is required" });
    expect(validateProfileAnswers({ firstName: " ", lastName: "R" })).toEqual({ ok: false, error: "First name is required" });
    expect(validateProfileAnswers({ dob: "2090-01-01" }).ok).toBe(false);
  });
});

describe("optional answers", () => {
  it("reads an Instagram name however it's typed", () => {
    for (const v of ["ana.ruiz", "@Ana.Ruiz", " https://www.instagram.com/ana.ruiz/?hl=en "]) expect(parseInstagram(v)).toBe("ana.ruiz");
    expect(parseInstagram("")).toBeNull();
    expect(parseInstagram("ana ruiz")).toBe("invalid");
    expect(parseInstagram("@")).toBe("invalid");
  });
  it("touches only what was sent, and drops the rating without tennis", () => {
    expect(readExtras({})).toEqual({ ok: true, extras: {} });
    expect(readExtras({ playsTennis: true, ntrp: 3.5 })).toEqual({ ok: true, extras: { playsTennis: true, ntrp: 3.5 } });
    expect(readExtras({ playsTennis: false, ntrp: 3.5 })).toEqual({ ok: true, extras: { playsTennis: false, ntrp: null } });
    expect(readExtras({ playsTennis: true, ntrp: 3.7 }).ok).toBe(false);
    expect(readExtras({ heardFrom: "  My  friend " })).toEqual({ ok: true, extras: { heardFrom: "My friend" } });
  });
  it("labels tennis", () => {
    expect(tennisLabel({ playsTennis: null, ntrp: null })).toBeNull();
    expect(tennisLabel({ playsTennis: true, ntrp: null })).toBe("Plays tennis");
    expect(tennisLabel({ playsTennis: true, ntrp: 5 })).toBe("Tennis 5.0 or higher");
  });
});
