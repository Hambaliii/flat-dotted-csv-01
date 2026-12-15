import * as fs from 'node:fs';
import * as path from 'node:path';

const NEEDS_QUOTE = /[,"\n\r]/;
const isArray = Array.isArray;

function escapeField(s) {
  if (!NEEDS_QUOTE.test(s)) {
    return s;
  }
  if (s.indexOf('"') === -1) {
    return '"' + s + '"';
  }
  return '"' + s.replaceAll('"', '""') + '"';
}

function processText(text) {
  const rows = JSON.parse(text);
  const rowCount = rows.length;

  // Interned dotted paths: path id -> full dotted name, cached column slot,
  // and a per-parent dictionary from raw key to child path id. Column
  // identity is the dotted name, so a literal "a.b" key and a nested
  // a -> b path resolve to the same column.
  const pathNames = [];
  const pathSlots = [];
  const childrenMaps = [];
  const rootMap = new Map();

  // Provisional columns, keyed by dotted name.
  const colNames = [];
  const nameToSlot = new Map();

  const rowsCells = new Array(rowCount);

  // Walk stack: parallel arrays reused across every row, driven by an
  // explicit top index so the hot loop never reallocates or resizes.
  const stackObjs = [];
  const stackParents = [];

  for (let r = 0; r < rowCount; r++) {
    const cells = [];
    rowsCells[r] = cells;
    let top = 0;
    stackObjs[top] = rows[r];
    stackParents[top] = -1;
    top++;

    while (top > 0) {
      top--;
      const obj = stackObjs[top];
      const parentPath = stackParents[top];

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
      const keyCount = keys.length;
      for (let i = 0; i < keyCount; i++) {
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

        if (val !== null && typeof val === 'object' && !isArray(val)) {
          stackObjs[top] = val;
          stackParents[top] = pathId;
          top++;
          continue;
        }

        // Leaf: resolve (once per path) the column slot for its dotted
        // name. Resolving before the empty check registers the column
        // for null and empty-string leaves too.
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
          // Arrays (the only remaining JSON leaf type): JSON text.
          // '[]' is non-empty and must be stored; escaping quotes it
          // only when it contains a comma, quote, LF, or CR.
          cells.push(slot, escapeField(JSON.stringify(val)));
        }
      }
    }
  }

  // Final column order: JavaScript default string sort (UTF-16 code
  // units). Each header name is escaped exactly once, here.
  const sortedNames = colNames.slice().sort();
  const nCols = sortedNames.length;
  const remap = new Int32Array(nCols);
  const headerCells = new Array(nCols);
  for (let i = 0; i < nCols; i++) {
    const name = sortedNames[i];
    remap[nameToSlot.get(name)] = i;
    headerCells[i] = escapeField(name);
  }

  const parts = new Array(rowCount + 1);
  parts[0] = headerCells.join(',');

  // Dense emit: one scratch row reused for every output line; only the
  // slots a row touched are cleared afterwards.
  const scratch = new Array(nCols).fill('');
  const touched = [];
  for (let r = 0; r < rowCount; r++) {
    const cells = rowsCells[r];
    const cellCount = cells.length;
    for (let j = 0; j < cellCount; j += 2) {
      const f = remap[cells[j]];
      scratch[f] = cells[j + 1];
      touched.push(f);
    }
    parts[r + 1] = scratch.join(',');
    const touchedCount = touched.length;
    for (let k = 0; k < touchedCount; k++) {
      scratch[touched[k]] = '';
    }
    touched.length = 0;
  }

  return parts.join('\n') + '\n';
}

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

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
