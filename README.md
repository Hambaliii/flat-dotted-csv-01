# Interned-Path Dotted CSV Flattener

![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)
![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/Hambaliii/flat-dotted-csv-01/rank.svg)
![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/Hambaliii/flat-dotted-csv-01/reward.svg)

Bounty: [Fastest Nested JSON Flattener to Dotted CSV](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

## What it does

Flattens a JSON array of objects into CSV with sorted dotted columns:
nested plain objects are joined with `.` (for example `user.name`),
arrays become JSON text, and missing or `null` values become empty
cells. Every line is LF-terminated, fields are quoted exactly when
they contain a comma, double quote, LF, or CR, and columns are
ordered by JavaScript's default string sort. The least CPU time wins
the bounty, so the program is built for speed while keeping the
output byte-exact.

## How to run

```sh
node main.ts
```

It reads every `.in` file from `/input` (or the directory named by
`MAKEFUN_INPUT_DIR`) and writes the matching `.out` file to
`/output` (or `MAKEFUN_OUTPUT_DIR`). Node 22 runs `main.ts`
directly; only the standard library is used.

## Design notes

- Single `JSON.parse`, then one iterative stack walk per row — no
  recursion, no re-parsing.
- Interned dotted paths: each parent object keeps a key-to-path map,
  and each path caches its column slot, so repeated shapes cost one
  map lookup per key. Column identity is the dotted name, so a
  literal `a.b` key and a nested `a` → `b` path share one column.
- Leaf cells are formatted during the walk (numbers via `String`,
  arrays via `JSON.stringify`, strings escaped with a single regex
  test), and stored as flat `[slot, cell, ...]` pairs per row.
  Null and empty-string leaves register their column but store no
  cell, since they render identically to a missing value.
- Columns are sorted once; the header is escaped once during the
  remap. Rows are emitted through one reused dense scratch array and
  a single `join(',')`, and the whole output is joined and written
  once.

## License

MIT
