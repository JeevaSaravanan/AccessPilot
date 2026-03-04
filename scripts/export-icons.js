// Convert logo.svg → icon PNGs using sharp
const sharp = require('sharp');
const path  = require('path');
const fs    = require('fs');

const svgPath  = path.join(__dirname, 'logo.svg');
const iconsDir = path.join(__dirname, '../extension/public/icons');
fs.mkdirSync(iconsDir, { recursive: true });

const sizes = [16, 48, 128];

(async () => {
  const svgBuf = fs.readFileSync(svgPath);
  for (const size of sizes) {
    const out = path.join(iconsDir, `icon${size}.png`);
    await sharp(svgBuf)
      .resize(size, size)
      .png()
      .toFile(out);
    console.log(`✓ icon${size}.png`);
  }
  console.log('All icons generated from logo.svg');
})();
