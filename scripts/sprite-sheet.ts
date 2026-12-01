#!/usr/bin/env node

import { existsSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import type { RawData } from '../src/prototypes.js';
import type { Icons, IconsKey } from '../src/icons.js';

const CELL = 32;

const isDir = (path: string) =>
  statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

async function main() {
  const arg = process.argv[2];
  if (!arg) {
    console.error(
      `usage: ${process.argv[1]} SCRIPT_OUTPUT_DIR (e.g. ~/.factorio/script-output)`,
    );
    process.exit(2);
  }

  const root = resolve(arg);
  if (!isDir(root)) {
    console.error(`Not a directory: ${root}`);
    process.exit(2);
  }

  type Path = string;
  const wanted: Record<string, IconsKey[]> = {};

  const data = JSON.parse(
    await readFile(join(root, 'data-raw-dump.json'), 'utf8'),
  ) as unknown as RawData;

  const addWanted = (path: Path, type: IconsKey) => {
    if (!wanted[path]) wanted[path] = [];
    wanted[path].push(type);
  };

  const iconPath = (name: string) => join(root, `${name}.png`);
  const exists = (name: string) => existsSync(iconPath(name));

  for (const r of Object.values(data.recipe)) {
    const guess = `recipe/${r.name}`;
    if (exists(guess)) addWanted(guess, `recipe:${r.name}`);
    else console.log(`Missing recipe image: ${r.name}`);
  }

  const categories: (keyof RawData)[] = [
    'fluid',
    'ammo',
    'armor',
    'artillery-wagon',
    'capsule',
    'car',
    'cargo-wagon',
    'fluid-wagon',
    'gun',
    'item',
    'locomotive',
    'module',
    'rail-planner',
    'repair-tool',
    'selection-tool',
    'spider-vehicle',
    'spidertron-remote',
    'tool',
  ];

  for (const cat of categories) {
    const categoryData = data[cat];
    if (categoryData == null) {
      console.warn(`Missing data for category: ${cat}`);
      continue;
    }

    for (const r of Object.values(categoryData)) {
      let foundAny = false;
      for (const sub of ['fluid', 'item', 'entity'] as const) {
        // r.icon is the internal filename, not the exported one, maybe we should just be reading those anyway?
        const guess = `${sub}/${r.name}`;
        if (exists(guess)) {
          addWanted(guess, `${sub}:${r.name}`);
          foundAny = true;
        }
      }
      if (!foundAny) {
        console.log(`Missing craftable image: ${r.name}`);
      }
    }
  }

  const pathHashes: Record<string, string[]> = {};
  const tiles: { digest: string; data: Uint8Array }[] = [];
  for (const path of Object.keys(wanted)) {
    const buffer = await sharp(iconPath(path))
      .resize(CELL, CELL, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .ensureAlpha()
      .raw()
      .toBuffer();

    const digest = createHash('sha512')
      .update(buffer)
      .digest('hex')
      .slice(0, 32);

    if (!pathHashes[digest]) {
      pathHashes[digest] = [];
      tiles.push({ digest, data: buffer });
    }
    pathHashes[digest].push(path);
  }

  if (!tiles.length) {
    throw new Error(`No icons found under ${root}`);
  }

  const columns = Math.ceil(Math.sqrt(tiles.length));
  const rows = Math.ceil(tiles.length / columns);
  const width = columns * CELL;
  const height = rows * CELL;
  const sheet = new Uint8Array(width * height * 4);

  const coordinates: Record<string, [number, number]> = {};
  for (let i = 0; i < tiles.length; i++) {
    const { digest, data } = tiles[i]!;
    const x = (i % columns) * CELL;
    const y = Math.floor(i / columns) * CELL;
    coordinates[digest] = [x, y];

    for (let row = 0; row < CELL; row++) {
      const srcOffset = row * CELL * 4;
      const dstOffset = ((y + row) * width + x) * 4;
      sheet.set(data.subarray(srcOffset, srcOffset + CELL * 4), dstOffset);
    }
  }

  const outputImage = join(root, 'icons.png');
  await sharp(sheet, { raw: { width, height, channels: 4 } }).toFile(
    outputImage,
  );

  const out: Icons = {};

  for (const [digest, paths] of Object.entries(pathHashes)) {
    for (const realPath of paths) {
      for (const key of wanted[realPath]!) {
        out[key] = coordinates[digest]!;
      }
    }
  }

  await writeFile(join(root, 'icons.json'), JSON.stringify(out));

  console.log('wrote', outputImage, 'and .json');
}

await main();
