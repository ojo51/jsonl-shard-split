# jsonl-shard-split

Splits a JSONL file into a fixed number of shards whose byte sizes stay close
to equal. Records are copied verbatim in input order.

    node --experimental-strip-types src/cli.ts big.jsonl --shards 4 --out parts/

Tests: `node --experimental-strip-types --test tests/`.
