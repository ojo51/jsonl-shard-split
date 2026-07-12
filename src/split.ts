import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { createInterface } from "node:readline";

export type SplitOptions = {
  shards: number;
  outDir: string;
  dryRun?: boolean;
};

export type ShardStat = {
  index: number;
  path: string;
  bytes: number;
  lines: number;
};

export type SplitResult = {
  input: string;
  totalBytes: number;
  totalLines: number;
  shards: ShardStat[];
};

const SUFFIX_WIDTH = 2;
const FALLBACK_STEM = "shard";

export function shardStem(inputPath: string): string {
  const name = basename(inputPath);
  const ext = extname(name);
  const stem = ext.length > 0 ? name.slice(0, -ext.length) : name;
  return stem.length > 0 ? stem : FALLBACK_STEM;
}

export function shardFileName(stem: string, index: number): string {
  const padded = String(index + 1).padStart(SUFFIX_WIDTH, "0");
  return `${stem}.part-${padded}.jsonl`;
}

export function shardPaths(inputPath: string, outDir: string, count: number): string[] {
  const stem = shardStem(inputPath);
  const paths: string[] = [];
  for (let i = 0; i < count; i += 1) {
    paths.push(join(outDir, shardFileName(stem, i)));
  }
  return paths;
}

type Sink = {
  write: (chunk: string) => void;
  close: () => Promise<void>;
};

function openSink(path: string, dryRun: boolean): Sink {
  if (dryRun) {
    return { write: () => undefined, close: async () => undefined };
  }
  const stream = createWriteStream(path, { encoding: "utf8" });
  return {
    write: (chunk: string) => {
      stream.write(chunk);
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        stream.once("error", reject);
        stream.end(() => resolve());
      }),
  };
}

export async function splitJsonl(inputPath: string, options: SplitOptions): Promise<SplitResult> {
  if (!Number.isInteger(options.shards) || options.shards < 1) {
    throw new Error(`shards must be a positive integer, got ${options.shards}`);
  }

  const info = await stat(inputPath);
  if (!info.isFile()) {
    throw new Error(`not a regular file: ${inputPath}`);
  }

  if (options.dryRun !== true) {
    await mkdir(options.outDir, { recursive: true });
  }

  const targets = shardPaths(inputPath, options.outDir, options.shards);
  const stats: ShardStat[] = targets.map((path, index) => ({ index, path, bytes: 0, lines: 0 }));
  const sinks = targets.map((path) => openSink(path, options.dryRun === true));
  const budget = Math.max(1, Math.ceil(info.size / options.shards));

  const reader = createInterface({
    input: createReadStream(inputPath, { encoding: "utf8" }),
    crlfDelay: Number.POSITIVE_INFINITY,
  });

  let cursor = 0;
  let totalBytes = 0;
  let totalLines = 0;

  for await (const line of reader) {
    const cost = Buffer.byteLength(line, "utf8") + 1;
    const current = stats[cursor];
    if (cursor < stats.length - 1 && current.bytes > 0 && current.bytes + cost > budget) {
      cursor += 1;
    }
    sinks[cursor].write(`${line}\n`);
    const placed = stats[cursor];
    placed.bytes += cost;
    placed.lines += 1;
    totalBytes += cost;
    totalLines += 1;
  }

  await Promise.all(sinks.map((sink) => sink.close()));

  return {
    input: inputPath,
    totalBytes,
    totalLines,
    shards: stats.filter((shard) => shard.lines > 0),
  };
}
