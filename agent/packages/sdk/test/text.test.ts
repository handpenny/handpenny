import { bytesToHex } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vitest";
import { hashText } from "../src/text.ts";

const hex = (text: string) => bytesToHex(hashText(text));

describe("hashText", () => {
  it("is plain SHA-256 of the text", () => {
    // printf 'abc' | sha256sum
    expect(hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("ignores line endings and space at the ends", () => {
    expect(hex("40 chairs\r\nblack \r\n")).toBe(hex("  40 chairs\nblack"));
  });

  it("ignores how an accent is encoded", () => {
    expect(hex("cafe\u0301")).toBe(hex("caf\u00e9"));
  });

  it("notices any other change", () => {
    expect(hex("40 chairs")).not.toBe(hex("41 chairs"));
  });
});
