(function attachDsfParser(root, factory) {
  const api = factory();

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  root.DsfParser = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createDsfParser() {
  "use strict";

  const CFB_SIGNATURE = "d0cf11e0a1b11ae1";
  const FREESECT = 0xffffffff;
  const ENDOFCHAIN = 0xfffffffe;
  const FATSECT = 0xfffffffd;
  const DIFSECT = 0xfffffffc;
  const MAX_CHAIN_STEPS = 1_000_000;
  const WINDOWS_1250_EXTENSIONS = {
    0x80: "€",
    0x82: "‚",
    0x84: "„",
    0x85: "…",
    0x86: "†",
    0x87: "‡",
    0x89: "‰",
    0x8a: "Š",
    0x8b: "‹",
    0x8c: "Ś",
    0x8d: "Ť",
    0x8e: "Ž",
    0x8f: "Ź",
    0x91: "‘",
    0x92: "’",
    0x93: "“",
    0x94: "”",
    0x95: "•",
    0x96: "–",
    0x97: "—",
    0x99: "™",
    0x9a: "š",
    0x9b: "›",
    0x9c: "ś",
    0x9d: "ť",
    0x9e: "ž",
    0x9f: "ź",
    0xa0: "\u00a0",
    0xa1: "ˇ",
    0xa2: "˘",
    0xa3: "Ł",
    0xa4: "¤",
    0xa5: "Ą",
    0xa6: "¦",
    0xa7: "§",
    0xa8: "¨",
    0xa9: "©",
    0xaa: "Ş",
    0xab: "«",
    0xac: "¬",
    0xad: "\u00ad",
    0xae: "®",
    0xaf: "Ż",
    0xb0: "°",
    0xb1: "±",
    0xb2: "˛",
    0xb3: "ł",
    0xb4: "´",
    0xb5: "µ",
    0xb6: "¶",
    0xb7: "·",
    0xb8: "¸",
    0xb9: "ą",
    0xba: "ş",
    0xbb: "»",
    0xbc: "Ľ",
    0xbd: "˝",
    0xbe: "ľ",
    0xbf: "ż",
    0xc0: "Ŕ",
    0xc1: "Á",
    0xc2: "Â",
    0xc3: "Ă",
    0xc4: "Ä",
    0xc5: "Ĺ",
    0xc6: "Ć",
    0xc7: "Ç",
    0xc8: "Č",
    0xc9: "É",
    0xca: "Ę",
    0xcb: "Ë",
    0xcc: "Ě",
    0xcd: "Í",
    0xce: "Î",
    0xcf: "Ď",
    0xd0: "Đ",
    0xd1: "Ń",
    0xd2: "Ň",
    0xd3: "Ó",
    0xd4: "Ô",
    0xd5: "Ő",
    0xd6: "Ö",
    0xd7: "×",
    0xd8: "Ř",
    0xd9: "Ů",
    0xda: "Ú",
    0xdb: "Ű",
    0xdc: "Ü",
    0xdd: "Ý",
    0xde: "Ţ",
    0xdf: "ß",
    0xe0: "ŕ",
    0xe1: "á",
    0xe2: "â",
    0xe3: "ă",
    0xe4: "ä",
    0xe5: "ĺ",
    0xe6: "ć",
    0xe7: "ç",
    0xe8: "č",
    0xe9: "é",
    0xea: "ę",
    0xeb: "ë",
    0xec: "ě",
    0xed: "í",
    0xee: "î",
    0xef: "ď",
    0xf0: "đ",
    0xf1: "ń",
    0xf2: "ň",
    0xf3: "ó",
    0xf4: "ô",
    0xf5: "ő",
    0xf6: "ö",
    0xf7: "÷",
    0xf8: "ř",
    0xf9: "ů",
    0xfa: "ú",
    0xfb: "ű",
    0xfc: "ü",
    0xfd: "ý",
    0xfe: "ţ",
    0xff: "˙",
  };

  function toBytes(input) {
    if (input instanceof Uint8Array) {
      return input;
    }

    if (input instanceof ArrayBuffer) {
      return new Uint8Array(input);
    }

    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }

    throw new TypeError("Unsupported input type");
  }

  function readUInt16LE(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
  }

  function readUInt32LE(bytes, offset) {
    return (
      (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>>
      0
    );
  }

  function readInt32LE(bytes, offset) {
    const value = readUInt32LE(bytes, offset);
    return value > 0x7fffffff ? value - 0x100000000 : value;
  }

  function readUInt64LE(bytes, offset) {
    const low = readUInt32LE(bytes, offset);
    const high = readUInt32LE(bytes, offset + 4);
    return high * 0x100000000 + low;
  }

  function asciiAt(bytes, offset, length) {
    let result = "";

    for (let index = 0; index < length && offset + index < bytes.length; index += 1) {
      result += String.fromCharCode(bytes[offset + index]);
    }

    return result;
  }

  function bytesToHex(bytes, offset = 0, length = bytes.length - offset) {
    let result = "";
    const end = Math.min(bytes.length, offset + length);

    for (let index = offset; index < end; index += 1) {
      result += bytes[index].toString(16).padStart(2, "0");
    }

    return result;
  }

  function isOleCompoundFile(bytes) {
    return bytes.length >= 8 && bytesToHex(bytes, 0, 8) === CFB_SIGNATURE;
  }

  function decodeUtf16LeName(bytes, offset, byteLength) {
    const chars = [];
    const end = Math.min(bytes.length, offset + Math.max(0, byteLength - 2));

    for (let index = offset; index + 1 < end; index += 2) {
      const code = readUInt16LE(bytes, index);

      if (code === 0) {
        break;
      }

      chars.push(String.fromCharCode(code));
    }

    return chars.join("");
  }

  function formatBytes(size) {
    if (!Number.isFinite(size)) {
      return "0 B";
    }

    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = size;
    let unit = 0;

    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit += 1;
    }

    return unit === 0 ? `${value} ${units[unit]}` : `${value.toFixed(1)} ${units[unit]}`;
  }

  function decodeWindows1250Byte(byte) {
    if (byte < 0x80) {
      return String.fromCharCode(byte);
    }

    return WINDOWS_1250_EXTENSIONS[byte] || "";
  }

  function decodeWindows1250Bytes(bytes) {
    return Array.from(bytes, decodeWindows1250Byte).join("");
  }

  function formatClsid(bytes, offset) {
    const clsid = bytes.subarray(offset, offset + 16);

    if (clsid.length < 16 || clsid.every((byte) => byte === 0)) {
      return "";
    }

    const part1 = bytesToHex(clsid, 3, 1) + bytesToHex(clsid, 2, 1) + bytesToHex(clsid, 1, 1) + bytesToHex(clsid, 0, 1);
    const part2 = bytesToHex(clsid, 5, 1) + bytesToHex(clsid, 4, 1);
    const part3 = bytesToHex(clsid, 7, 1) + bytesToHex(clsid, 6, 1);
    const part4 = bytesToHex(clsid, 8, 2);
    const part5 = bytesToHex(clsid, 10, 6);

    return `{${part1}-${part2}-${part3}-${part4}-${part5}}`;
  }

  function isValidSector(sector, sectorCount) {
    return Number.isInteger(sector) && sector >= 0 && sector < sectorCount;
  }

  function isEndOfChain(value) {
    return value === ENDOFCHAIN || value === FREESECT || value === FATSECT || value === DIFSECT;
  }

  function concatChunks(chunks, expectedSize) {
    const totalSize = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const outputSize = typeof expectedSize === "number" ? Math.min(expectedSize, totalSize) : totalSize;
    const output = new Uint8Array(outputSize);
    let offset = 0;

    for (const chunk of chunks) {
      if (offset >= outputSize) {
        break;
      }

      const slice = chunk.subarray(0, Math.min(chunk.length, outputSize - offset));
      output.set(slice, offset);
      offset += slice.length;
    }

    return output;
  }

  function makeHexDump(bytes, offset = 0, length = 512) {
    const safeOffset = Math.max(0, Math.min(offset, bytes.length));
    const safeLength = Math.max(0, Math.min(length, bytes.length - safeOffset));
    const lines = [];
    const end = safeOffset + safeLength;

    for (let lineOffset = safeOffset; lineOffset < end; lineOffset += 16) {
      const row = bytes.subarray(lineOffset, Math.min(end, lineOffset + 16));
      const hex = Array.from(row)
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join(" ")
        .padEnd(47, " ");
      const ascii = Array.from(row)
        .map((byte) => (byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : "."))
        .join("");

      lines.push(`${lineOffset.toString(16).padStart(8, "0")}  ${hex}  ${ascii}`);
    }

    return lines.join("\n");
  }

  function normalizeString(value) {
    return value.replace(/\s+/g, " ").trim();
  }

  function looksUsefulString(value) {
    if (value.length < 4) {
      return false;
    }

    const letters = value.match(/[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g);
    const letterRatio = letters ? letters.length / value.length : 0;
    const uniqueChars = new Set(value).size;

    return letterRatio >= 0.35 && uniqueChars >= 3;
  }

  function pushExtractedString(output, seen, item, limit) {
    const value = normalizeString(item.value);

    if (!looksUsefulString(value)) {
      return;
    }

    const key = `${item.kind}:${value}`;

    if (seen.has(key)) {
      seen.get(key).count += 1;
      return;
    }

    if (output.length >= limit) {
      return;
    }

    const next = {
      kind: item.kind,
      value,
      offset: item.offset,
      count: 1,
    };

    output.push(next);
    seen.set(key, next);
  }

  function extractAsciiStrings(bytes, minLength, output, seen, limit) {
    let start = -1;
    let chars = [];

    function flush(offset) {
      if (chars.length >= minLength) {
        pushExtractedString(
          output,
          seen,
          {
            kind: "ascii",
            value: chars.join(""),
            offset: start,
          },
          limit,
        );
      }

      start = -1;
      chars = [];
    }

    for (let index = 0; index < bytes.length; index += 1) {
      const byte = bytes[index];
      const printable = byte === 9 || byte === 10 || byte === 13 || (byte >= 32 && byte <= 126);

      if (printable) {
        if (start === -1) {
          start = index;
        }

        chars.push(String.fromCharCode(byte));
      } else if (start !== -1) {
        flush(index);
      }
    }

    if (start !== -1) {
      flush(bytes.length);
    }
  }

  function isPrintableUtf16Code(code) {
    return (
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 32 && code <= 126) ||
      (code >= 160 && code <= 0x024f) ||
      (code >= 0x2010 && code <= 0x2044)
    );
  }

  function extractUtf16LeStrings(bytes, minLength, output, seen, limit) {
    for (const alignment of [0, 1]) {
      let start = -1;
      let chars = [];

      function flush() {
        if (chars.length >= minLength) {
          pushExtractedString(
            output,
            seen,
            {
              kind: "utf16le",
              value: chars.join(""),
              offset: start,
            },
            limit,
          );
        }

        start = -1;
        chars = [];
      }

      for (let index = alignment; index + 1 < bytes.length; index += 2) {
        const code = readUInt16LE(bytes, index);

        if (isPrintableUtf16Code(code)) {
          if (start === -1) {
            start = index;
          }

          chars.push(String.fromCharCode(code));
        } else if (start !== -1) {
          flush();
        }
      }

      if (start !== -1) {
        flush();
      }
    }
  }

  function extractTextStrings(bytes, options = {}) {
    const limit = options.limit || 2000;
    const minLength = options.minLength || 4;
    const output = [];
    const seen = new Map();

    extractAsciiStrings(bytes, minLength, output, seen, limit);
    extractUtf16LeStrings(bytes, minLength, output, seen, limit);

    return output.sort((left, right) => left.offset - right.offset || left.value.localeCompare(right.value));
  }

  function isDesignerTextByte(byte) {
    return byte >= 0x20 && byte !== 0x83 && byte !== 0x85;
  }

  function designerTextTokenAt(bytes, offset) {
    if (
      offset + 3 < bytes.length &&
      bytes[offset] === 0x01 &&
      isDesignerTextByte(bytes[offset + 1]) &&
      bytes[offset + 2] === 0x83 &&
      bytes[offset + 3] === 0x00
    ) {
      return {
        byte: bytes[offset + 1],
        length: 4,
        type: "char",
      };
    }

    if (
      offset + 5 < bytes.length &&
      bytes[offset] === 0x03 &&
      bytes[offset + 2] === 0x00 &&
      isDesignerTextByte(bytes[offset + 3]) &&
      bytes[offset + 4] === 0x83 &&
      bytes[offset + 5] === 0x00
    ) {
      return {
        byte: bytes[offset + 3],
        length: 6,
        type: "line-start",
        meta: bytes[offset + 1],
      };
    }

    if (
      offset + 5 < bytes.length &&
      bytes[offset] === 0x03 &&
      isDesignerTextByte(bytes[offset + 1]) &&
      bytes[offset + 2] === 0x00 &&
      bytes[offset + 4] === 0x85 &&
      bytes[offset + 5] === 0x00
    ) {
      return {
        byte: bytes[offset + 1],
        length: 6,
        type: "line-end",
        meta: bytes[offset + 3],
      };
    }

    return null;
  }

  function findDesignerTextCoordinate(bytes, textOffset) {
    const start = Math.max(0, textOffset - 64);
    let coordinate = null;

    for (let offset = start; offset + 7 < textOffset; offset += 1) {
      if (
        bytes[offset] === 0x05 &&
        (bytes[offset + 3] === 0x52 || bytes[offset + 3] === 0x09) &&
        bytes[offset + 6] === 0x89 &&
        bytes[offset + 7] === 0x00
      ) {
        coordinate = {
          offset,
          x: readUInt16LE(bytes, offset + 1),
          y: (bytes[offset + 4] << 8) | bytes[offset + 5],
          marker: bytes[offset + 3] === 0x52 ? "text-position" : "alternate-position",
        };
      }
    }

    return coordinate;
  }

  function extractDesignerEncodedTexts(bytes) {
    const texts = [];

    for (let offset = 0; offset < bytes.length; offset += 1) {
      const firstToken = designerTextTokenAt(bytes, offset);

      if (!firstToken) {
        continue;
      }

      let cursor = offset;
      const textBytes = [];
      const tokenTypes = [];

      while (cursor < bytes.length) {
        const token = designerTextTokenAt(bytes, cursor);

        if (!token) {
          break;
        }

        textBytes.push(token.byte);
        tokenTypes.push(token.type);
        cursor += token.length;
      }

      const rawText = decodeWindows1250Bytes(textBytes);
      const text = normalizeString(rawText);

      if (text.length >= 3 && looksUsefulString(text)) {
        texts.push({
          offset,
          endOffset: cursor,
          text,
          rawText,
          byteLength: cursor - offset,
          charCount: textBytes.length,
          tokenTypes: Array.from(new Set(tokenTypes)),
          coordinate: findDesignerTextCoordinate(bytes, offset),
        });
        offset = cursor - 1;
      }
    }

    return texts;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function recoverDesignerDocPreview(bytes) {
    if (asciiAt(bytes, 0, 11) !== "DESIGNERDOC") {
      return null;
    }

    const encodedTexts = extractDesignerEncodedTexts(bytes);
    const positioned = encodedTexts.filter((item) => item.coordinate && item.coordinate.marker === "text-position");
    const xValues = positioned.map((item) => item.coordinate.x);
    const yValues = positioned.map((item) => item.coordinate.y);
    const minX = xValues.length ? Math.min(...xValues) : 0;
    const maxX = xValues.length ? Math.max(...xValues) : 1;
    const minY = yValues.length ? Math.min(...yValues) : 0;
    const maxY = yValues.length ? Math.max(...yValues) : 1;
    const xSpan = Math.max(1, maxX - minX);
    const ySpan = Math.max(1, maxY - minY);
    const nonTitleCount = Math.max(1, encodedTexts.length - 1);

    const texts = encodedTexts.map((item, index) => {
      const isTitle = index === 0 || /wykaz/i.test(item.text);
      const isDate = /^\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/.test(item.text);
      let x = 0.16;
      let y = 0.22 + (index / Math.max(1, encodedTexts.length - 1)) * 0.6;

      if (item.coordinate && item.coordinate.marker === "text-position") {
        const normalizedX = (item.coordinate.x - minX) / xSpan;
        const normalizedY = (maxY - item.coordinate.y) / ySpan;

        x = 0.13 + clamp(normalizedX, 0, 1) * 0.12;
        y = 0.24 + clamp(normalizedY, 0, 1) * 0.58;
      } else if (isTitle) {
        x = 0.5;
        y = 0.11;
      } else {
        y = 0.25 + ((index - 1) / nonTitleCount) * 0.58;
      }

      if (isDate) {
        x = 0.17;
        y = Math.max(y, 0.84);
      }

      return {
        text: item.text,
        rawText: item.rawText,
        offset: item.offset,
        endOffset: item.endOffset,
        x,
        y,
        align: isTitle ? "center" : "left",
        fontSize: isTitle ? 20 : 15,
        weight: isTitle ? 700 : 400,
        coordinate: item.coordinate,
      };
    });

    return {
      kind: "heuristic-designer-render",
      label: "Eksperymentalny render DesignerDoc",
      confidence: texts.length ? "partial" : "low",
      texts,
      textCount: texts.length,
      coordinateRange: positioned.length
        ? {
            minX,
            maxX,
            minY,
            maxY,
          }
        : null,
      thumbnail:
        bytes.length >= 0x3000
          ? {
              offset: 0,
              length: 0x3000,
              width: 64,
              height: 64,
              channels: 3,
              colorOrder: "bgr",
            }
          : null,
    };
  }

  function parseHeader(bytes) {
    const sectorShift = readUInt16LE(bytes, 30);
    const miniSectorShift = readUInt16LE(bytes, 32);

    return {
      minorVersion: readUInt16LE(bytes, 24),
      majorVersion: readUInt16LE(bytes, 26),
      byteOrder: readUInt16LE(bytes, 28),
      sectorShift,
      miniSectorShift,
      sectorSize: 2 ** sectorShift,
      miniSectorSize: 2 ** miniSectorShift,
      directorySectorCount: readUInt32LE(bytes, 40),
      fatSectorCount: readUInt32LE(bytes, 44),
      firstDirectorySector: readUInt32LE(bytes, 48),
      miniStreamCutoffSize: readUInt32LE(bytes, 56),
      firstMiniFatSector: readUInt32LE(bytes, 60),
      miniFatSectorCount: readUInt32LE(bytes, 64),
      firstDifatSector: readUInt32LE(bytes, 68),
      difatSectorCount: readUInt32LE(bytes, 72),
    };
  }

  function parseDifat(bytes, header, sectorCount, readSector, warnings) {
    const fatSectorIds = [];

    for (let offset = 76; offset < 512; offset += 4) {
      const value = readUInt32LE(bytes, offset);

      if (isValidSector(value, sectorCount)) {
        fatSectorIds.push(value);
      }
    }

    let nextDifatSector = header.firstDifatSector;
    const entriesPerDifatSector = header.sectorSize / 4 - 1;
    const seen = new Set();

    for (let count = 0; count < header.difatSectorCount; count += 1) {
      if (!isValidSector(nextDifatSector, sectorCount)) {
        break;
      }

      if (seen.has(nextDifatSector)) {
        warnings.push("Przerwany odczyt DIFAT: wykryto cykl sektorów.");
        break;
      }

      seen.add(nextDifatSector);

      const sector = readSector(nextDifatSector);

      for (let entry = 0; entry < entriesPerDifatSector; entry += 1) {
        const value = readUInt32LE(sector, entry * 4);

        if (isValidSector(value, sectorCount)) {
          fatSectorIds.push(value);
        }
      }

      nextDifatSector = readUInt32LE(sector, header.sectorSize - 4);
    }

    return fatSectorIds.slice(0, header.fatSectorCount || fatSectorIds.length);
  }

  function parseFat(fatSectorIds, readSector, header) {
    const fat = [];

    for (const sectorId of fatSectorIds) {
      const sector = readSector(sectorId);

      for (let offset = 0; offset < header.sectorSize; offset += 4) {
        fat.push(readUInt32LE(sector, offset));
      }
    }

    return fat;
  }

  function parseMiniFat(header, fat, readRegularChain, warnings) {
    if (header.firstMiniFatSector === ENDOFCHAIN || header.miniFatSectorCount === 0) {
      return [];
    }

    const miniFatBytes = readRegularChain(header.firstMiniFatSector, header.miniFatSectorCount * header.sectorSize).bytes;
    const miniFat = [];

    for (let offset = 0; offset + 3 < miniFatBytes.length; offset += 4) {
      miniFat.push(readUInt32LE(miniFatBytes, offset));
    }

    if (miniFat.length === 0) {
      warnings.push("Nie udało się odczytać MiniFAT.");
    }

    return miniFat;
  }

  function parseDirectory(directoryBytes, header) {
    const entries = [];
    const typeNames = {
      0: "empty",
      1: "storage",
      2: "stream",
      5: "root",
    };

    for (let offset = 0; offset + 127 < directoryBytes.length; offset += 128) {
      const nameLength = readUInt16LE(directoryBytes, offset + 64);
      const objectType = directoryBytes[offset + 66];

      if (objectType === 0 && nameLength === 0) {
        continue;
      }

      const sizeLow = readUInt32LE(directoryBytes, offset + 120);
      const sizeHigh = header.majorVersion >= 4 ? readUInt32LE(directoryBytes, offset + 124) : 0;

      entries.push({
        index: offset / 128,
        name: decodeUtf16LeName(directoryBytes, offset, nameLength),
        type: objectType,
        typeName: typeNames[objectType] || `unknown-${objectType}`,
        leftSibling: readInt32LE(directoryBytes, offset + 68),
        rightSibling: readInt32LE(directoryBytes, offset + 72),
        child: readInt32LE(directoryBytes, offset + 76),
        clsid: formatClsid(directoryBytes, offset + 80),
        stateBits: readUInt32LE(directoryBytes, offset + 96),
        startSector: readUInt32LE(directoryBytes, offset + 116),
        size: sizeHigh * 0x100000000 + sizeLow,
        path: [],
        pathText: "",
      });
    }

    return entries;
  }

  function assignPaths(entries) {
    const byIndex = new Map(entries.map((entry) => [entry.index, entry]));
    const visitedTrees = new Set();

    function collectTree(index) {
      if (index < 0 || !byIndex.has(index) || visitedTrees.has(index)) {
        return [];
      }

      visitedTrees.add(index);
      const entry = byIndex.get(index);

      return [...collectTree(entry.leftSibling), entry, ...collectTree(entry.rightSibling)];
    }

    function walkChildren(parent, parentPath) {
      const children = collectTree(parent.child);

      for (const child of children) {
        const path = child.typeName === "root" ? [] : [...parentPath, child.name].filter(Boolean);
        child.path = path;
        child.pathText = path.join("/");

        if (child.child >= 0) {
          walkChildren(child, path);
        }
      }
    }

    const root = entries.find((entry) => entry.typeName === "root") || entries[0];

    if (root) {
      root.path = [];
      root.pathText = root.name || "Root Entry";
      walkChildren(root, []);
    }

    for (const entry of entries) {
      if (!entry.pathText) {
        entry.path = entry.name ? [entry.name] : [];
        entry.pathText = entry.path.join("/");
      }
    }
  }

  function parseCompoundFile(bytes, fileName) {
    const warnings = [];
    const header = parseHeader(bytes);

    if (header.byteOrder !== 0xfffe) {
      warnings.push("Nietypowy porządek bajtów w nagłówku OLE.");
    }

    if (![512, 4096].includes(header.sectorSize)) {
      warnings.push(`Nietypowy rozmiar sektora: ${header.sectorSize} B.`);
    }

    const sectorCount = Math.floor((bytes.length - 512) / header.sectorSize);
    const readSector = (sectorId) => {
      const offset = 512 + sectorId * header.sectorSize;
      return bytes.subarray(offset, Math.min(bytes.length, offset + header.sectorSize));
    };

    const fatSectorIds = parseDifat(bytes, header, sectorCount, readSector, warnings);
    const fat = parseFat(fatSectorIds, readSector, header);

    function readRegularChain(startSector, expectedSize) {
      const chunks = [];
      const sectors = [];
      const seen = new Set();
      let sector = startSector;
      let steps = 0;

      while (isValidSector(sector, sectorCount) && !isEndOfChain(sector) && steps < MAX_CHAIN_STEPS) {
        if (seen.has(sector)) {
          warnings.push(`Przerwany odczyt łańcucha sektorów: cykl przy sektorze ${sector}.`);
          break;
        }

        seen.add(sector);
        sectors.push(sector);
        chunks.push(readSector(sector));

        const nextSector = fat[sector];

        if (typeof nextSector !== "number" || isEndOfChain(nextSector)) {
          break;
        }

        sector = nextSector;
        steps += 1;
      }

      return {
        bytes: concatChunks(chunks, expectedSize),
        sectors,
      };
    }

    const directoryChain = readRegularChain(header.firstDirectorySector);
    const entries = parseDirectory(directoryChain.bytes, header);
    assignPaths(entries);

    const rootEntry = entries.find((entry) => entry.typeName === "root");
    const miniFat = parseMiniFat(header, fat, readRegularChain, warnings);
    const rootMiniStream =
      rootEntry && rootEntry.size > 0 && isValidSector(rootEntry.startSector, sectorCount)
        ? readRegularChain(rootEntry.startSector, rootEntry.size).bytes
        : new Uint8Array();

    function readMiniChain(startMiniSector, expectedSize) {
      const chunks = [];
      const seen = new Set();
      let miniSector = startMiniSector;
      let steps = 0;

      while (
        Number.isInteger(miniSector) &&
        miniSector >= 0 &&
        miniSector < miniFat.length &&
        !isEndOfChain(miniSector) &&
        steps < MAX_CHAIN_STEPS
      ) {
        if (seen.has(miniSector)) {
          warnings.push(`Przerwany odczyt MiniFAT: cykl przy sektorze ${miniSector}.`);
          break;
        }

        seen.add(miniSector);

        const offset = miniSector * header.miniSectorSize;
        chunks.push(rootMiniStream.subarray(offset, offset + header.miniSectorSize));

        const nextMiniSector = miniFat[miniSector];

        if (typeof nextMiniSector !== "number" || isEndOfChain(nextMiniSector)) {
          break;
        }

        miniSector = nextMiniSector;
        steps += 1;
      }

      return {
        bytes: concatChunks(chunks, expectedSize),
        sectors: Array.from(seen),
      };
    }

    const streams = entries
      .filter((entry) => entry.typeName === "stream")
      .map((entry) => {
        const useMiniStream =
          entry.size > 0 &&
          entry.size < header.miniStreamCutoffSize &&
          miniFat.length > 0 &&
          rootMiniStream.length > 0;
        const content = useMiniStream
          ? readMiniChain(entry.startSector, entry.size)
          : readRegularChain(entry.startSector, entry.size);
        const strings = extractTextStrings(content.bytes, { limit: 1000 }).map((item) => ({
          ...item,
          sourcePath: entry.pathText || entry.name,
        }));

        return {
          index: entry.index,
          name: entry.name,
          path: entry.path,
          pathText: entry.pathText || entry.name,
          size: entry.size,
          formattedSize: formatBytes(entry.size),
          startSector: entry.startSector,
          sectorCount: content.sectors.length,
          storage: useMiniStream ? "mini" : "fat",
          strings,
          hexPreview: makeHexDump(content.bytes, 0, Math.min(512, content.bytes.length)),
          data: content.bytes,
        };
      });

    const designerDoc = streams.find((stream) => stream.name.toLowerCase() === "designerdoc");
    const designerPreview = designerDoc ? recoverDesignerDocPreview(designerDoc.data) : null;
    const format = designerDoc
      ? {
          kind: "ole-designer-dsf",
          label: "DSF DesignerDoc (OLE/Compound File)",
          detail: "Kontener OLE ze strumieniem DesignerDoc",
        }
      : {
          kind: "ole-compound-file",
          label: "OLE/Compound File",
          detail: "Kontener Microsoft Compound File",
        };

    const extractedStrings = streams.flatMap((stream) => stream.strings);

    return {
      fileName,
      fileSize: bytes.length,
      formattedFileSize: formatBytes(bytes.length),
      signature: bytesToHex(bytes, 0, Math.min(16, bytes.length)),
      format,
      header,
      fatSectorIds,
      directorySectorCount: directoryChain.sectors.length,
      entries,
      streams,
      extractedStrings,
      designerPreview,
      warnings,
      hexPreview: makeHexDump(bytes, 0, Math.min(512, bytes.length)),
    };
  }

  function estimateTextRatio(bytes) {
    if (bytes.length === 0) {
      return 0;
    }

    const sampleLength = Math.min(bytes.length, 4096);
    let printable = 0;

    for (let index = 0; index < sampleLength; index += 1) {
      const byte = bytes[index];

      if (byte === 9 || byte === 10 || byte === 13 || (byte >= 32 && byte <= 126)) {
        printable += 1;
      }
    }

    return printable / sampleLength;
  }

  function parsePlainOrUnknown(bytes, fileName) {
    const decoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;
    const textRatio = estimateTextRatio(bytes);
    const text = decoder && textRatio > 0.75 ? decoder.decode(bytes) : "";
    let parsedJson = null;
    let format = {
      kind: "binary",
      label: "Nieznany DSF/binarny",
      detail: "Nie rozpoznano podpisu OLE, JSON, ZIP, GZIP ani DSD.",
    };

    if (asciiAt(bytes, 0, 4) === "DSD ") {
      format = {
        kind: "dsd-audio",
        label: "DSF audio (DSD)",
        detail: "Plik audio DSD Storage Facility",
      };
    } else if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      format = {
        kind: "gzip",
        label: "GZIP",
        detail: "Skompresowany plik GZIP",
      };
    } else if (asciiAt(bytes, 0, 2) === "PK") {
      format = {
        kind: "zip",
        label: "ZIP",
        detail: "Archiwum ZIP",
      };
    } else if (text) {
      const trimmed = text.trim();

      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          parsedJson = JSON.parse(trimmed);
          format = {
            kind: "json",
            label: "DSF JSON/tekst",
            detail: "Tekstowy dokument JSON",
          };
        } catch (error) {
          format = {
            kind: "text",
            label: "Tekst",
            detail: "Tekstowy plik DSF",
          };
        }
      } else {
        format = {
          kind: "text",
          label: "Tekst",
          detail: "Tekstowy plik DSF",
        };
      }
    }

    const strings = extractTextStrings(bytes, { limit: 2000 }).map((item) => ({
      ...item,
      sourcePath: fileName || "plik",
    }));

    return {
      fileName,
      fileSize: bytes.length,
      formattedFileSize: formatBytes(bytes.length),
      signature: bytesToHex(bytes, 0, Math.min(16, bytes.length)),
      format,
      text,
      parsedJson,
      streams: [
        {
          index: 0,
          name: fileName || "plik",
          path: [fileName || "plik"],
          pathText: fileName || "plik",
          size: bytes.length,
          formattedSize: formatBytes(bytes.length),
          startSector: null,
          sectorCount: 0,
          storage: "raw",
          strings,
          hexPreview: makeHexDump(bytes, 0, Math.min(512, bytes.length)),
          data: bytes,
        },
      ],
      entries: [],
      extractedStrings: strings,
      designerPreview: null,
      warnings: [],
      hexPreview: makeHexDump(bytes, 0, Math.min(512, bytes.length)),
    };
  }

  function parseFileBuffer(input, fileName = "") {
    const bytes = toBytes(input);

    if (bytes.length < 8) {
      return parsePlainOrUnknown(bytes, fileName);
    }

    if (isOleCompoundFile(bytes)) {
      return parseCompoundFile(bytes, fileName);
    }

    return parsePlainOrUnknown(bytes, fileName);
  }

  return {
    parseFileBuffer,
    extractTextStrings,
    extractDesignerEncodedTexts,
    recoverDesignerDocPreview,
    makeHexDump,
    formatBytes,
    isOleCompoundFile,
  };
});
