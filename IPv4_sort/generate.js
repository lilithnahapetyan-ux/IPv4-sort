const fs = require("fs");
const { once } = require("events");

const int32ToIP = (num) => {
  return (num >>> 24 & 0xFF) + "." +
         (num >>> 16 & 0xFF) + "." +
         (num >>> 8 & 0xFF) + "." +
         (num & 0xFF);
};

const SEED = 12345; // change to get a different file

const scramble = (x) => {
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
};

const LINES = 1000; // test first; then 75_000_000 for ~1 GB

const writeStream = fs.createWriteStream("IPv4_1k.txt");

async function generate() {
  for (let i = 0; i < LINES; i++) {
    const num = scramble((i + SEED) >>> 0);
    const canWrite = writeStream.write(int32ToIP(num) + "\n");

    if (!canWrite) {
      await once(writeStream, "drain");
    }
  }

  writeStream.end(() => {
    console.log("Finished writing large files");
  });
}

generate().catch(console.error);