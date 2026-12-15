import * as fs from 'node:fs';
import * as path from 'node:path';

function escapeField(s) {
  if (s.indexOf('"') !== -1) {
    return '"' + s.replaceAll('"', '""') + '"';
  }
  if (s.indexOf(',') !== -1 || s.indexOf('\n') !== -1 || s.indexOf('\r') !== -1) {
    return '"' + s + '"';
  }
  return s;
}

function processText(text) {
  const rows = JSON.parse(text);
  const rowCount = rows.length;

  // Interned dotted paths: path id -> full dotted name, cached column slot,
  // and a per-parent dictionary from raw key to child path id.
  const pathNames = [];
  const pathSlots = [];
  const childrenMaps = [];
  const rootMap = new Map();

  // Provisional columns, keyed by dotted name.
  const colNames = [];
  const nameToSlot = new Map();

  const rowsCells = new Array(rowCount);

  // Explicit walk stack (parallel arrays, reused across rows).
  const stackObjs = [];
  const stackParents = [];

  for (let r = 0; r < rowCount; r++) {
    const cells = [];
    rowsCells[r] = cells;
    stackObjs.length = 0;
    stackParents.length = 0;
    stackObjs.push(rows[r]);
    stackParents.push(-1);

    while (stackObjs.length > 0) {
      const obj = stackObjs.pop();
      const parentPath = stackParents.pop();

      let cmap;
      if (parentPath === -1) {
        cmap = rootMap;
      } else {
        cmap = childrenMaps[parentPath];
        if (cmap === null) {
          cmap = new Map();
          childrenMaps[parentPath] = cmap;
        }
      }

      const keys = Object.keys(obj);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        let pathId = cmap.get(key);
        if (pathId === undefined) {
          pathId = pathNames.length;
          pathNames.push(parentPath === -1 ? key : pathNames[parentPath] + '.' + key);
          pathSlots.push(-1);
          childrenMaps.push(null);
          cmap.set(key, pathId);
        }

        const val = obj[key];

        if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
          stackObjs.push(val);
          stackParents.push(pathId);
          continue;
        }

        // Leaf: resolve (once per path) the column slot for its dotted name.
        let slot = pathSlots[pathId];
        if (slot === -1) {
          const name = pathNames[pathId];
          slot = nameToSlot.get(name);
          if (slot === undefined) {
            slot = colNames.length;
            colNames.push(name);
            nameToSlot.set(name, slot);
          }
          pathSlots[pathId] = slot;
        }

        if (val === null) {
          continue;
        }
        const t = typeof val;
        if (t === 'string') {
          if (val !== '') {
            cells.push(slot, escapeField(val));
          }
        } else if (t === 'number') {
          cells.push(slot, String(val));
        } else if (t === 'boolean') {
          cells.push(slot, val ? 'true' : 'false');
        } else {
          cells.push(slot, escapeField(JSON.stringify(val)));
        }
      }
    }
  }

  // Final column order: JavaScript default string sort.
  const sortedNames = colNames.slice().sort();
  const nCols = sortedNames.length;
  const remap = new Int32Array(nCols);
  const headerCells = new Array(nCols);
  for (let i = 0; i < nCols; i++) {
    remap[nameToSlot.get(sortedNames[i])] = i;
    headerCells[i] = escapeField(sortedNames[i]);
  }

  const parts = new Array(rowCount + 1);
  parts[0] = headerCells.join(',');

  const scratch = new Array(nCols).fill('');
  const touched = [];
  for (let r = 0; r < rowCount; r++) {
    const cells = rowsCells[r];
    for (let j = 0; j < cells.length; j += 2) {
      const f = remap[cells[j]];
      scratch[f] = cells[j + 1];
      touched.push(f);
    }
    parts[r + 1] = scratch.join(',');
    for (let k = 0; k < touched.length; k++) {
      scratch[touched[k]] = '';
    }
    touched.length = 0;
  }

  return parts.join('\n') + '\n';
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

fs.mkdirSync(outputDir, { recursive: true });

const entries = fs.readdirSync(inputDir);
for (let i = 0; i < entries.length; i++) {
  const name = entries[i];
  if (!name.endsWith('.in')) {
    continue;
  }
  const text = fs.readFileSync(path.join(inputDir, name), 'utf8');
  const out = processText(text);
  fs.writeFileSync(path.join(outputDir, name.slice(0, -3) + '.out'), out, 'utf8');
}
