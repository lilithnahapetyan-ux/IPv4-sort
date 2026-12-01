// sort.js — Phase 1: split IPv4.txt into sorted binary chunks
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { createInterface } = require("readline");

const { once } = require("events");

const OUTPUT = "sorted.txt";
const READ_BLOCK = 1024 * 1024;  // 1 MB read buffer per chunk file
const BATCH_LINES = 100_000;     // IPs per write to sorted.txt

const INPUT = "IPv4.txt";
const TMP_DIR = "tmp";
const CHUNK_SIZE = 10_000_000; // IPs per chunk (~40 MB). For testing: 100

// "192.168.1.10" -> 3232235786
const ipToInt = (ip) => {
  const p = ip.split(".");
  return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
};

const int32ToIP = (num) => {
  return (num >>> 24 & 0xFF) + "." +
         (num >>> 16 & 0xFF) + "." +
         (num >>> 8 & 0xFF) + "." +
         (num & 0xFF);
};


// Sort the filled part of the array and save it as a binary file
async function writeChunk(chunk, count, index) {
  const sorted = chunk.subarray(0, count).sort();
  const filePath = path.join(TMP_DIR, `chunk_${index}.bin`);
  const bytes = Buffer.from(sorted.buffer, sorted.byteOffset, sorted.byteLength);
  await fsp.writeFile(filePath, bytes);
  return filePath;
}

async function splitAndSort() {
  await fsp.mkdir(TMP_DIR, { recursive: true });

  const chunk = new Uint32Array(CHUNK_SIZE); // allocated once, reused
  let count = 0;
  const chunkFiles = [];

  const fileStream = fs.createReadStream(INPUT);
  const rl = createInterface({ input: fileStream, crlfDelay: Infinity });

  try {
    for await (const line of rl) {
      if (line === "") continue;
      chunk[count++] = ipToInt(line);

      if (count === CHUNK_SIZE) {
        chunkFiles.push(await writeChunk(chunk, count, chunkFiles.length));
        count = 0;
      }
    }
    // last, partly filled chunk
    if (count > 0) {
      chunkFiles.push(await writeChunk(chunk, count, chunkFiles.length));
    }
  } finally {
    rl.close();
    fileStream.destroy();
  }

  return chunkFiles;
}

// Read the next block of numbers from a chunk file into its buffer
async function refill(src) {
  const { bytesRead } = await src.fh.read(src.buf, 0, src.buf.length, null);
  src.len = bytesRead / 4;   // 4 bytes per number
  src.pos = 0;
  if (src.len === 0) src.done = true;
}

async function merge(chunkFiles) {
  // One "source" per chunk file: file handle + small buffer + position
  const sources = [];
  for (const file of chunkFiles) {
    const fh = await fsp.open(file, "r");
    const buf = Buffer.alloc(READ_BLOCK);
    const src = {
      fh,
      buf,
      nums: new Uint32Array(buf.buffer, buf.byteOffset, buf.length / 4),
      len: 0,
      pos: 0,
      done: false,
    };
    await refill(src);
    sources.push(src);
  }

  const out = fs.createWriteStream(OUTPUT);
  let batch = [];
  let written = 0;

  try {
    while (true) {
      // Find the source with the smallest current value
      let min = -1;
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        if (s.done) continue;
        if (min === -1 || s.nums[s.pos] < sources[min].nums[sources[min].pos]) {
          min = i;
        }
      }
      if (min === -1) break; // all sources finished

      // Take that value, advance that source
      const s = sources[min];
      batch.push(int32ToIP(s.nums[s.pos]));
      s.pos++;
      if (s.pos === s.len) await refill(s);

      // Write in batches, wait if the buffer is full
      if (batch.length === BATCH_LINES) {
        if (!out.write(batch.join("\n") + "\n")) await once(out, "drain");
        written += batch.length;
        batch = [];
      }
    }

    // Write what's left
    if (batch.length > 0) {
      out.write(batch.join("\n") + "\n");
      written += batch.length;
    }
    out.end();
    await once(out, "finish");
  } finally {
    for (const s of sources) await s.fh.close();
  }

  return written;
}


async function main() {
  console.time("Phase 1");
  const files = await splitAndSort();
  console.timeEnd("Phase 1");
  console.log(`Created ${files.length} chunk files`);

  console.time("Phase 2");
  const count = await merge(files);
  console.timeEnd("Phase 2");
  console.log(`Wrote ${count} lines to ${OUTPUT}`);

  await fsp.rm(TMP_DIR, { recursive: true, force: true }); // delete temp files

  const mb = (n) => (n / 1024 / 1024).toFixed(1) + " MB";
  const m = process.memoryUsage();
  console.log("rss:", mb(m.rss), "| heap:", mb(m.heapUsed), "| arrayBuffers:", mb(m.arrayBuffers));
}

main().catch(console.error);