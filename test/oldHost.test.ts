import { describe, expect, it } from "vitest";
import { newAddressFor } from "../src/shared/oldHost";

const APP = "https://bhpadel.app";

describe("links to the old address", () => {
  it("open the same page on the new one", () => {
    expect(newAddressFor("https://padeltime.andrewabony.com/join/ABC123?from=wa", APP)).toBe("https://bhpadel.app/join/ABC123?from=wa");
    expect(newAddressFor("https://padeltime.andrewabony.com/", APP)).toBe("https://bhpadel.app/");
  });

  it("never forward to another site", () => {
    expect(newAddressFor("https://padeltime.andrewabony.com//evil.example/x", APP)).toBe("https://bhpadel.app//evil.example/x");
  });

  it("leave the API alone, so Meta's webhook keeps working", () => {
    expect(newAddressFor("https://padeltime.andrewabony.com/api/whatsapp/webhook?hub.mode=subscribe", APP)).toBeNull();
  });

  it("leave every other host alone", () => {
    expect(newAddressFor("https://bhpadel.app/join/ABC123", APP)).toBeNull();
    expect(newAddressFor("http://localhost:8787/", APP)).toBeNull();
  });

  it("can't loop when the app's address is still the old one, or unset", () => {
    expect(newAddressFor("https://padeltime.andrewabony.com/", "https://padeltime.andrewabony.com")).toBeNull();
    expect(newAddressFor("https://padeltime.andrewabony.com/", undefined)).toBeNull();
  });
});
