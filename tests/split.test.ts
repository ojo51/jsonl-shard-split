import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { shardFileName, shardPaths, shardStem, splitJsonl } from "../src/split.ts";

function workspace(): string {
  return mkdtempSync(join(tmpdir(), "jsplit-"));
}

function makeInput(dir: string, lines: number): string {
  const rows: string[] = [];
  for (let i = 0; i < lines; i += 1) {
    rows.push(JSON.stringify({ id: i, kind: "event", payload: "x".repeat(8) }));
  }
  const path = join(dir, "big.jsonl");
  writeFileSync(path, `${rows.join("\n")}\n`, "utf8");
  return path;
}

test("stem drops the jsonl extension", () => {
  assert.equal(shardStem("/tmp/big.jsonl"), "big");
  assert.equal(shardStem("events"), "events");
});

test("shard names are zero padded", () => {
  assert.equal(shardFileName("big", 0), "big.part-01.jsonl");
  assert.equal(shardFileName("big", 9), "big.part-10.jsonl");
});

test("shard paths stay inside the output directory", () => {
  const paths = shardPaths("/data/big.jsonl", "parts", 3);
  assert.deepEqual(paths, [
    join("parts", "big.part-01.jsonl"),
    join("parts", "big.part-02.jsonl"),
    join("parts", "big.part-03.jsonl"),
  ]);
});

test("split keeps every record in order", async () => {
  const dir = workspace();
  const input = makeInput(dir, 400);
  const outDir = join(dir, "parts");
  const result = await splitJsonl(input, { shards: 4, outDir });
  assert.equal(result.totalLines, 400);
  assert.equal(result.shards.length, 4);
  const written = result.shards.map((shard) => readFileSync(shard.path, "utf8")).join("");
  assert.equal(written, readFileSync(input, "utf8"));
  assert.equal(readdirSync(outDir).length, 4);
});

test("dry run leaves the output directory untouched", async () => {
  const dir = workspace();
  const input = makeInput(dir, 40);
  const outDir = join(dir, "parts");
  const result = await splitJsonl(input, { shards: 2, outDir, dryRun: true });
  assert.equal(result.shards.length, 2);
  assert.equal(readdirSync(dir).includes("parts"), false);
});

test("a single shard holds the whole file", async () => {
  const dir = workspace();
  const input = makeInput(dir, 25);
  const result = await splitJsonl(input, { shards: 1, outDir: join(dir, "one") });
  assert.equal(result.shards.length, 1);
  assert.equal(result.shards[0].lines, 25);
});

test("rejects a non positive shard count", async () => {
  const dir = workspace();
  const input = makeInput(dir, 5);
  await assert.rejects(() => splitJsonl(input, { shards: 0, outDir: join(dir, "parts") }));
});
