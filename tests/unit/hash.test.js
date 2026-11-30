import test from "node:test";
import assert from "node:assert/strict";
import { generateHash } from "../../src/utils/hash.js";

test("should generate a valid SHA-256 hash", () => {
    const hash = generateHash(Buffer.from("AssetShield test document"));

    assert.equal(typeof hash, "string");
    assert.match(hash, /^[a-f0-9]{64}$/);
});

test("same document should generate the same hash", () => {
    const first = generateHash(Buffer.from("same document"));
    const second = generateHash(Buffer.from("same document"));

    assert.equal(first, second);
});

test("different documents should generate different hashes", () => {
    const first = generateHash(Buffer.from("document one"));
    const second = generateHash(Buffer.from("document two"));

    assert.notEqual(first, second);
});

test("should generate a valid hash for an empty buffer", () => {
    const hash = generateHash(Buffer.alloc(0));

    assert.match(hash, /^[a-f0-9]{64}$/);
});