(function attachDocxExporter(root, factory) {
  const api = factory();

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  root.DsfDocxExporter = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createDocxExporter() {
  "use strict";

  const WORD_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const textEncoder = new TextEncoder();
  const crcTable = makeCrcTable();

  function makeCrcTable() {
    const table = new Uint32Array(256);

    for (let index = 0; index < 256; index += 1) {
      let value = index;

      for (let bit = 0; bit < 8; bit += 1) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }

      table[index] = value >>> 0;
    }

    return table;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;

    for (const byte of bytes) {
      crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }

    return (crc ^ 0xffffffff) >>> 0;
  }

  function encode(value) {
    return value instanceof Uint8Array ? value : textEncoder.encode(String(value));
  }

  function xmlEscape(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function cleanText(value) {
    return String(value ?? "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function uniqueTexts(texts) {
    const seen = new Set();
    const output = [];

    for (const value of texts.map(cleanText)) {
      if (!value || seen.has(value)) {
        continue;
      }

      seen.add(value);
      output.push(value);
    }

    return output;
  }

  function splitRecoveredTexts(result) {
    const recovered = result.designerPreview?.texts?.map((item) => item.text) || [];
    const fallback = result.extractedStrings?.map((item) => item.value) || [];
    const texts = uniqueTexts(recovered.length ? recovered : fallback);
    const titleIndex = texts.findIndex((text) => /wykaz|rwm/i.test(text));
    const title = titleIndex >= 0 ? texts[titleIndex] : result.fileName || "Eksport DSF";
    const dateIndex = texts.findIndex((text) => /^\d{1,2}\.\s*\d{1,2}\.\s*\d{4}$/.test(text));
    const date = dateIndex >= 0 ? texts[dateIndex] : "";
    const body = texts.filter((_, index) => index !== titleIndex && index !== dateIndex);

    return {
      title,
      date,
      body,
    };
  }

  function parseItemLine(text) {
    const match = text.match(/^(.+?)\s+-\s+(.+)$/);

    if (!match) {
      return {
        name: text,
        quantity: "",
      };
    }

    return {
      name: cleanText(match[1]),
      quantity: cleanText(match[2]),
    };
  }

  function runXml(text, options = {}) {
    const runProps = [];

    if (options.bold) {
      runProps.push("<w:b/>");
    }

    if (options.size) {
      runProps.push(`<w:sz w:val="${options.size}"/>`);
    }

    if (options.color) {
      runProps.push(`<w:color w:val="${options.color}"/>`);
    }

    if (options.font) {
      runProps.push(
        `<w:rFonts w:ascii="${xmlEscape(options.font)}" w:hAnsi="${xmlEscape(options.font)}" w:cs="${xmlEscape(options.font)}"/>`,
      );
    }

    return `<w:r>${runProps.length ? `<w:rPr>${runProps.join("")}</w:rPr>` : ""}<w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`;
  }

  function paragraphXml(text, options = {}) {
    const props = [];

    if (options.align) {
      props.push(`<w:jc w:val="${options.align}"/>`);
    }

    if (options.spacingAfter !== undefined || options.spacingBefore !== undefined) {
      props.push(
        `<w:spacing w:before="${options.spacingBefore || 0}" w:after="${options.spacingAfter || 0}" w:line="276" w:lineRule="auto"/>`,
      );
    }

    return `<w:p>${props.length ? `<w:pPr>${props.join("")}</w:pPr>` : ""}${runXml(text, options)}</w:p>`;
  }

  function tableCellXml(text, options = {}) {
    const width = options.width || 4500;
    const shading = options.shading ? `<w:shd w:fill="${options.shading}"/>` : "";
    const cellProps = `<w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${shading}</w:tcPr>`;

    return `<w:tc>${cellProps}${paragraphXml(text, {
      bold: options.bold,
      size: options.size || 22,
      align: options.align,
      spacingAfter: 0,
      font: "Times New Roman",
    })}</w:tc>`;
  }

  function tableXml(rows) {
    const header = `<w:tr>${tableCellXml("Materiał", {
      bold: true,
      shading: "E7EEF3",
      width: 7000,
    })}${tableCellXml("Ilość", {
      bold: true,
      shading: "E7EEF3",
      width: 2200,
    })}</w:tr>`;
    const bodyRows = rows
      .map(
        (row) =>
          `<w:tr>${tableCellXml(row.name, { width: 7000 })}${tableCellXml(row.quantity, {
            width: 2200,
            align: "right",
          })}</w:tr>`,
      )
      .join("");

    return `
      <w:tbl>
        <w:tblPr>
          <w:tblW w:w="0" w:type="auto"/>
          <w:tblBorders>
            <w:top w:val="single" w:sz="6" w:space="0" w:color="9AA9B4"/>
            <w:left w:val="single" w:sz="6" w:space="0" w:color="9AA9B4"/>
            <w:bottom w:val="single" w:sz="6" w:space="0" w:color="9AA9B4"/>
            <w:right w:val="single" w:sz="6" w:space="0" w:color="9AA9B4"/>
            <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CFD8DF"/>
            <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CFD8DF"/>
          </w:tblBorders>
          <w:tblCellMar>
            <w:top w:w="110" w:type="dxa"/>
            <w:left w:w="110" w:type="dxa"/>
            <w:bottom w:w="110" w:type="dxa"/>
            <w:right w:w="110" w:type="dxa"/>
          </w:tblCellMar>
        </w:tblPr>
        ${header}${bodyRows}
      </w:tbl>`;
  }

  function documentXml(result) {
    const content = splitRecoveredTexts(result);
    const rows = content.body.map(parseItemLine);
    const documentParts = [
      paragraphXml(content.title, {
        bold: true,
        size: 34,
        align: "center",
        spacingAfter: 360,
        font: "Times New Roman",
      }),
    ];

    if (rows.length) {
      documentParts.push(tableXml(rows));
    } else {
      for (const line of content.body) {
        documentParts.push(paragraphXml(line, { size: 24, spacingAfter: 120, font: "Times New Roman" }));
      }
    }

    if (content.date) {
      documentParts.push(
        paragraphXml(content.date, {
          size: 22,
          align: "right",
          spacingBefore: 360,
          spacingAfter: 120,
          font: "Times New Roman",
        }),
      );
    }

    documentParts.push(
      paragraphXml(`Źródło: ${result.fileName || "plik DSF"}`, {
        size: 18,
        color: "5D6B76",
        spacingBefore: 360,
        font: "Times New Roman",
      }),
    );

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          ${documentParts.join("")}
          <w:sectPr>
            <w:pgSz w:w="11906" w:h="16838"/>
            <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>
          </w:sectPr>
        </w:body>
      </w:document>`;
  }

  function contentTypesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
        <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
        <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
      </Types>`;
  }

  function packageRelationshipsXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
        <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
      </Relationships>`;
  }

  function corePropertiesXml(result) {
    const now = new Date().toISOString();

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <cp:coreProperties
        xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
        xmlns:dc="http://purl.org/dc/elements/1.1/"
        xmlns:dcterms="http://purl.org/dc/terms/"
        xmlns:dcmitype="http://purl.org/dc/dcmitype/"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
        <dc:title>${xmlEscape(result.fileName || "Eksport DSF")}</dc:title>
        <dc:creator>DSF Converter</dc:creator>
        <cp:lastModifiedBy>DSF Converter</cp:lastModifiedBy>
        <dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>
        <dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>
      </cp:coreProperties>`;
  }

  function appPropertiesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"
        xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
        <Application>DSF Converter</Application>
        <DocSecurity>0</DocSecurity>
        <ScaleCrop>false</ScaleCrop>
      </Properties>`;
  }

  function wordRelationshipsXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`;
  }

  function dosDateTime(date) {
    const year = Math.max(1980, date.getFullYear());
    const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);

    return {
      date: dosDate,
      time: dosTime,
    };
  }

  function writeUInt16LE(bytes, offset, value) {
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = (value >>> 8) & 0xff;
  }

  function writeUInt32LE(bytes, offset, value) {
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = (value >>> 8) & 0xff;
    bytes[offset + 2] = (value >>> 16) & 0xff;
    bytes[offset + 3] = (value >>> 24) & 0xff;
  }

  function concat(chunks) {
    const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const output = new Uint8Array(length);
    let offset = 0;

    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.length;
    }

    return output;
  }

  function localHeader(file, offset) {
    const header = new Uint8Array(30 + file.nameBytes.length);

    writeUInt32LE(header, 0, 0x04034b50);
    writeUInt16LE(header, 4, 20);
    writeUInt16LE(header, 6, 0x0800);
    writeUInt16LE(header, 8, 0);
    writeUInt16LE(header, 10, file.dos.time);
    writeUInt16LE(header, 12, file.dos.date);
    writeUInt32LE(header, 14, file.crc);
    writeUInt32LE(header, 18, file.bytes.length);
    writeUInt32LE(header, 22, file.bytes.length);
    writeUInt16LE(header, 26, file.nameBytes.length);
    writeUInt16LE(header, 28, 0);
    header.set(file.nameBytes, 30);
    file.localHeaderOffset = offset;

    return header;
  }

  function centralHeader(file) {
    const header = new Uint8Array(46 + file.nameBytes.length);

    writeUInt32LE(header, 0, 0x02014b50);
    writeUInt16LE(header, 4, 20);
    writeUInt16LE(header, 6, 20);
    writeUInt16LE(header, 8, 0x0800);
    writeUInt16LE(header, 10, 0);
    writeUInt16LE(header, 12, file.dos.time);
    writeUInt16LE(header, 14, file.dos.date);
    writeUInt32LE(header, 16, file.crc);
    writeUInt32LE(header, 20, file.bytes.length);
    writeUInt32LE(header, 24, file.bytes.length);
    writeUInt16LE(header, 28, file.nameBytes.length);
    writeUInt16LE(header, 30, 0);
    writeUInt16LE(header, 32, 0);
    writeUInt16LE(header, 34, 0);
    writeUInt16LE(header, 36, 0);
    writeUInt32LE(header, 38, 0);
    writeUInt32LE(header, 42, file.localHeaderOffset);
    header.set(file.nameBytes, 46);

    return header;
  }

  function endOfCentralDirectory(fileCount, centralSize, centralOffset) {
    const header = new Uint8Array(22);

    writeUInt32LE(header, 0, 0x06054b50);
    writeUInt16LE(header, 4, 0);
    writeUInt16LE(header, 6, 0);
    writeUInt16LE(header, 8, fileCount);
    writeUInt16LE(header, 10, fileCount);
    writeUInt32LE(header, 12, centralSize);
    writeUInt32LE(header, 16, centralOffset);
    writeUInt16LE(header, 20, 0);

    return header;
  }

  function makeZip(inputFiles) {
    const now = new Date();
    const dos = dosDateTime(now);
    const files = inputFiles.map((file) => {
      const bytes = encode(file.content);

      return {
        path: file.path,
        nameBytes: encode(file.path),
        bytes,
        crc: crc32(bytes),
        dos,
        localHeaderOffset: 0,
      };
    });
    const localParts = [];
    let offset = 0;

    for (const file of files) {
      const header = localHeader(file, offset);
      localParts.push(header, file.bytes);
      offset += header.length + file.bytes.length;
    }

    const centralOffset = offset;
    const centralParts = files.map(centralHeader);
    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const eocd = endOfCentralDirectory(files.length, centralSize, centralOffset);

    return concat([...localParts, ...centralParts, eocd]);
  }

  function createDocx(result) {
    return makeZip([
      { path: "[Content_Types].xml", content: contentTypesXml() },
      { path: "_rels/.rels", content: packageRelationshipsXml() },
      { path: "docProps/core.xml", content: corePropertiesXml(result) },
      { path: "docProps/app.xml", content: appPropertiesXml() },
      { path: "word/_rels/document.xml.rels", content: wordRelationshipsXml() },
      { path: "word/document.xml", content: documentXml(result) },
    ]);
  }

  return {
    WORD_MIME,
    createDocx,
    splitRecoveredTexts,
  };
});
