# IPv4-sort# IPv4 Sort

Generates a ~1 GB file of unique random IPv4 addresses and sorts it with Node.js under a memory limit, using an external merge sort.

## Requirements

- Node.js (any recent version)

## Usage

Run all commands inside the project folder.

**1. Generate the input file**

```
node generate.js
```

Creates `IPv4.txt` with 75,000,000 unique IPv4 addresses (~1 GB), one per line.

**2. Sort it**

```
node --max-old-space-size=200 sort.js
```

Creates `sorted.txt` with all addresses in ascending numeric order.

## How it works

### generate.js

- Writes addresses with a write stream and waits for `drain` when the buffer is full, so memory stays low.
- Uniqueness: each line index `i` goes through a bijective 32-bit hash (murmur3 `fmix32`). Different inputs always give different outputs, so there are no duplicates and no lookup set is needed.

### sort.js

**Phase 1: split and sort**
- Reads `IPv4.txt` line by line with `readline`.
- Converts each IP to a 32-bit number and fills a `Uint32Array` chunk (10M numbers, ~40 MB).
- When the chunk is full, it sorts it in memory and writes it to `tmp/` as a binary file.

**Phase 2: merge**
- Opens all chunk files, each with a small 1 MB read buffer.
- Repeatedly takes the smallest current value, converts it back to an IP and writes it to `sorted.txt` in batches.
- Deletes `tmp/` at the end.

## Results (MacBook Pro)

| | |
|---|---|
| Lines | 75,000,000 |
| Total time | ~27 s (Phase 1: ~20 s, Phase 2: ~6.5 s) |
| Peak memory footprint | ~209 MB |
| Max resident set size | ~294 MB |

Measured with `/usr/bin/time -l`.

## Known issue

Peak process memory is slightly above 200 MB. `--max-old-space-size` limits only the JS heap, not total process memory. Planned fixes: a lower heap cap (e.g. `--max-old-space-size=100`) and a smaller `CHUNK_SIZE` (e.g. 5,000,000).

## Verify

```
wc -l sorted.txt        # 75000000
head -5 sorted.txt      # lowest IPs
tail -5 sorted.txt      # highest IPs
```

Large `.txt` files and `tmp/` are excluded from Git via `.gitignore`.
