# jsonl-shard-split

Splits a JSONL file into a fixed number of shards whose byte sizes stay close
to equal. Records are copied verbatim in input order and each output line ends
with a single LF, so downstream readers see the same sequence.

The planner sets a per-shard budget of ceil(fileSize / shards) and closes the
current shard when the next record would cross that budget while shards remain.
Balancing therefore happens on bytes rather than record counts, which keeps
partitioned readers from inheriting one oversized tail.

    node --experimental-strip-types src/cli.ts big.jsonl --shards 4 --out parts/

Every shard is named `<stem>.part-NN.jsonl` inside the output directory, which
is created when missing. Add `--dry-run` to print the plan without writing.

Tests: `node --experimental-strip-types --test tests/`.
