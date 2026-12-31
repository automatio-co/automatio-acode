// Writes plugin.zip with plugin.json at its root and only the files the manifest names.
const zlib = require("node:zlib");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8"));
const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
if (version !== manifest.version) throw new Error("package.json and plugin.json name different versions");
const files = [...new Set(["plugin.json", manifest.main, manifest.readme, manifest.icon, ...manifest.files])];
for (const file of files) if (!fs.existsSync(path.join(root, file))) throw new Error(`${file} is missing`);
if (fs.statSync(path.join(root, manifest.icon)).size > 50 * 1024) throw new Error("the icon is over 50 KB");
fs.rmSync(path.join(root, "plugin.zip"), { force: true });
fs.writeFileSync(path.join(root, "plugin.zip"), zip(files.map((name) => [name, fs.readFileSync(path.join(root, name))])));
console.log(`plugin.zip ${manifest.version}: ${files.join(", ")}`);

// A plain zip file with a fixed date, so the same source always gives the same bytes.
function zip(entries) {
  const date = 0x5c21;
  const parts = [];
  const index = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const title = Buffer.from(name, "utf8");
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x800, 2);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0, 6);
    common.writeUInt16LE(date, 8);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(title.length, 22);
    parts.push(Buffer.from("504b0304", "hex"), common, title, packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    index.push(Buffer.from("504b01021400", "hex"), common, tail, title);
    offset += 30 + title.length + packed.length;
  }
  const central = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
}

function crc32(data) {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}
