// make-icons.js – converts logo.svg → PNG icons at 16, 48, 128 px
// Run from repo root: node scripts/make-icons.js
const sharp = require("sharp");
const path  = require("path");
const fs    = require("fs");

const SRC  = path.resolve(__dirname, "../extension/public/icons/logo.svg");
const DEST = path.resolve(__dirname, "../extension/public/icons");

const sizes = [16, 48, 128];

(async () => {
  const svgBuffer = fs.readFileSync(SRC);

  for (const size of sizes) {
    const outPath = path.join(DEST, `icon${size}.png`);
    await sharp(svgBuffer)
      .resize(size, size)
      .png()
      .toFile(outPath);
    console.log(`✓ icon${size}.png`);
  }
  console.log("Icons generated from logo.svg");
})().catch(err => { console.error(err); process.exit(1); });
