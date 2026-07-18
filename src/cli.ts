import { pathToFileURL } from "node:url";

import type { SplitResult } from "./split.ts";
import { splitJsonl } from "./split.ts";

export type CliOptions = {
  input: string;
  shards: number;
  outDir: string;
  dryRun: boolean;
};

export const USAGE = [
  "usage: jsplit <input.jsonl> [--shards N] [--out DIR] [--dry-run]",
  "",
  "  --shards N   number of output shards, 1..64 (default 4)",
  "  --out DIR    directory for shard files (default parts)",
  "  --dry-run    report the plan without writing files",
].join("\n");

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

type FlagValue = {
  value: string;
  nextIndex: number;
};

function readFlagValue(argv: string[], index: number, flag: string): FlagValue {
  const arg = argv[index];
  const eq = arg.indexOf("=");
  if (eq !== -1) {
    return { value: arg.slice(eq + 1), nextIndex: index };
  }
  const value = argv[index + 1];
  if (value === undefined) {
    throw new UsageError(`missing value for ${flag}`);
  }
  return { value, nextIndex: index + 1 };
}

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { input: "", shards: 4, outDir: "parts", dryRun: false };
  const positionals: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    if (arg === "--shards" || arg.startsWith("--shards=")) {
      const parsed = readFlagValue(argv, i, "--shards");
      i = parsed.nextIndex;
      if (!/^[0-9]+$/.test(parsed.value)) {
        throw new UsageError(`invalid --shards value: ${parsed.value}`);
      }
      const shards = Number.parseInt(parsed.value, 10);
      if (shards < 1 || shards > 64) {
        throw new UsageError(`--shards out of range: ${parsed.value}`);
      }
      options.shards = shards;
      continue;
    }
    if (arg === "--out" || arg.startsWith("--out=")) {
      const parsed = readFlagValue(argv, i, "--out");
      i = parsed.nextIndex;
      if (parsed.value.length === 0) {
        throw new UsageError("--out requires a directory name");
      }
      options.outDir = parsed.value;
      continue;
    }
    if (arg.startsWith("-")) {
      throw new UsageError(`unknown flag: ${arg}`);
    }
    positionals.push(arg);
  }

  if (positionals.length !== 1) {
    throw new UsageError("expected exactly one input file");
  }
  options.input = positionals[0];
  return options;
}

export function formatSummary(result: SplitResult): string {
  const lines = [
    `input\t${result.input}`,
    `lines\t${result.totalLines}`,
    `bytes\t${result.totalBytes}`,
  ];
  for (const shard of result.shards) {
    lines.push(`shard\t${shard.path}\t${shard.lines} lines\t${shard.bytes} bytes`);
  }
  return lines.join("\n");
}

export async function main(argv: string[]): Promise<number> {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(`${USAGE}\n`);
    return argv.length === 0 ? 2 : 0;
  }

  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`jsplit: ${error.message}\n${USAGE}\n`);
      return 2;
    }
    throw error;
  }

  try {
    const result = await splitJsonl(options.input, options);
    process.stdout.write(`${formatSummary(result)}\n`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`jsplit: ${message}\n`);
    return 1;
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
