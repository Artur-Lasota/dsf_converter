(function startDsfApp() {
  "use strict";

  const parser = window.DsfParser;
  const state = {
    result: null,
    selectedTab: "preview",
    selectedStreamIndex: null,
  };

  const refs = {
    body: document.body,
    fileInput: document.getElementById("fileInput"),
    dropZone: document.getElementById("dropZone"),
    status: document.getElementById("status"),
    workspace: document.getElementById("workspace"),
    summaryGrid: document.getElementById("summaryGrid"),
    warningBox: document.getElementById("warningBox"),
    streamList: document.getElementById("streamList"),
    panelPreview: document.getElementById("panel-preview"),
    panelRender: document.getElementById("panel-render"),
    panelStreams: document.getElementById("panel-streams"),
    panelText: document.getElementById("panel-text"),
    panelHex: document.getElementById("panel-hex"),
    panelExport: document.getElementById("panel-export"),
    exportDocx: document.getElementById("exportDocx"),
    exportJson: document.getElementById("exportJson"),
    exportTxt: document.getElementById("exportTxt"),
    exportCsv: document.getElementById("exportCsv"),
    exportStream: document.getElementById("exportStream"),
  };

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatNumber(value) {
    return new Intl.NumberFormat("pl-PL").format(value);
  }

  function formatOffset(value) {
    return typeof value === "number" ? `0x${value.toString(16).toUpperCase()}` : "";
  }

  function safeFileName(value) {
    return String(value || "plik")
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-z0-9ąćęłńóśźż._-]+/gi, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 90);
  }

  function setStatus(label, mode) {
    refs.status.textContent = label;
    refs.status.dataset.mode = mode || "idle";
  }

  function selectTab(name) {
    state.selectedTab = name;

    document.querySelectorAll("[data-tab]").forEach((button) => {
      const active = button.dataset.tab === name;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });

    for (const panelName of ["preview", "render", "streams", "text", "hex", "export"]) {
      refs[`panel${panelName[0].toUpperCase()}${panelName.slice(1)}`].hidden = panelName !== name;
    }
  }

  function firstStream(result) {
    if (!result || result.streams.length === 0) {
      return null;
    }

    if (state.selectedStreamIndex === null) {
      return result.streams[0];
    }

    return result.streams.find((stream) => stream.index === state.selectedStreamIndex) || result.streams[0];
  }

  function getSelectedStream() {
    return firstStream(state.result);
  }

  async function handleFile(file) {
    if (!file) {
      return;
    }

    setStatus("Wczytywanie", "busy");

    try {
      const buffer = await file.arrayBuffer();
      const result = parser.parseFileBuffer(buffer, file.name);
      state.result = result;
      state.selectedStreamIndex = result.streams[0] ? result.streams[0].index : null;

      refs.workspace.hidden = false;
      refs.body.classList.add("has-file");
      render();
      setStatus("Gotowe", "ok");
    } catch (error) {
      console.error(error);
      setStatus("Błąd odczytu", "error");
      refs.warningBox.hidden = false;
      refs.warningBox.textContent = `Nie udało się odczytać pliku: ${error.message}`;
    }
  }

  function render() {
    const result = state.result;

    if (!result) {
      return;
    }

    renderSummary(result);
    renderWarnings(result);
    renderStreamList(result);
    renderPreview(result);
    renderRecovered(result);
    renderStreams(result);
    renderText(result);
    renderHex(result);
    renderExport(result);
    selectTab(state.selectedTab);
  }

  function renderSummary(result) {
    const items = [
      ["Plik", result.fileName || "bez nazwy"],
      ["Format", result.format.label],
      ["Rozmiar", result.formattedFileSize],
      ["Strumienie", formatNumber(result.streams.length)],
      ["Tekst", formatNumber(result.extractedStrings.length)],
      ["Render", result.designerPreview ? `${formatNumber(result.designerPreview.textCount)} elementów` : "brak"],
      ["Sygnatura", result.signature.slice(0, 16).toUpperCase()],
    ];

    refs.summaryGrid.innerHTML = items
      .map(
        ([label, value]) => `
          <div class="metric">
            <span>${escapeHtml(label)}</span>
            <strong>${escapeHtml(value)}</strong>
          </div>
        `,
      )
      .join("");
  }

  function renderWarnings(result) {
    if (!result.warnings.length) {
      refs.warningBox.hidden = true;
      refs.warningBox.textContent = "";
      return;
    }

    refs.warningBox.hidden = false;
    refs.warningBox.innerHTML = result.warnings.map((warning) => `<p>${escapeHtml(warning)}</p>`).join("");
  }

  function renderStreamList(result) {
    if (!result.streams.length) {
      refs.streamList.innerHTML = '<p class="muted">Brak strumieni.</p>';
      return;
    }

    refs.streamList.innerHTML = result.streams
      .map((stream) => {
        const active = stream.index === state.selectedStreamIndex ? " is-selected" : "";

        return `
          <button class="stream-button${active}" type="button" data-stream="${stream.index}">
            <span>${escapeHtml(stream.pathText || stream.name)}</span>
            <small>${escapeHtml(stream.formattedSize)} · ${escapeHtml(stream.storage)}</small>
          </button>
        `;
      })
      .join("");

    refs.streamList.querySelectorAll("[data-stream]").forEach((button) => {
      button.addEventListener("click", () => {
        state.selectedStreamIndex = Number(button.dataset.stream);
        renderStreamList(state.result);
        renderStreams(state.result);
        renderHex(state.result);
        renderExport(state.result);
      });
    });
  }

  function renderPreview(result) {
    const headerRows = [
      ["Rozpoznanie", result.format.detail || result.format.label],
      ["Rozmiar pliku", `${result.formattedFileSize} (${formatNumber(result.fileSize)} B)`],
      ["Sygnatura", result.signature.toUpperCase()],
    ];

    if (result.header) {
      headerRows.push(["Sektor OLE", `${result.header.sectorSize} B`]);
      headerRows.push(["Mini sektor", `${result.header.miniSectorSize} B`]);
      headerRows.push(["FAT", `${formatNumber(result.fatSectorIds.length)} sektor(y)`]);
    }

    const designerNote =
      result.format.kind === "ole-designer-dsf"
        ? `<div class="notice">
            Wykryto kontener OLE ze strumieniem <strong>DesignerDoc</strong>. Aplikacja wydobywa strukturę,
            tekst i surowe strumienie. Zakładka <strong>Render</strong> pokazuje eksperymentalny podgląd odzyskany
            z rekordów tekstowych i miniatury strumienia.
          </div>`
        : "";

    refs.panelPreview.innerHTML = `
      <div class="section-heading">
        <h2>${escapeHtml(result.fileName || "Plik DSF")}</h2>
        <span>${escapeHtml(result.format.label)}</span>
      </div>
      ${designerNote}
      <div class="detail-grid">
        ${headerRows
          .map(
            ([label, value]) => `
              <div>
                <span>${escapeHtml(label)}</span>
                <strong>${escapeHtml(value)}</strong>
              </div>
            `,
          )
          .join("")}
      </div>
      <div class="byte-map-wrap">
        <div class="section-heading compact">
          <h3>Mapa bajtów</h3>
          <span>wybrany strumień, pierwsze 9 KB</span>
        </div>
        <canvas id="byteMap" width="768" height="192" aria-label="Mapa bajtów pliku"></canvas>
      </div>
    `;

    const selected = getSelectedStream();
    drawByteMap(document.getElementById("byteMap"), selected ? selected.data : new Uint8Array());
  }

  function renderRecovered(result) {
    const preview = result.designerPreview;

    if (!preview || !preview.texts.length) {
      refs.panelRender.innerHTML = `
        <div class="section-heading">
          <h2>Render</h2>
          <span>brak danych</span>
        </div>
        <p class="empty">Nie znaleziono rekordów, które można ułożyć jako podgląd strony.</p>
      `;
      return;
    }

    refs.panelRender.innerHTML = `
      <div class="section-heading">
        <h2>Render odzyskany</h2>
        <span>${formatNumber(preview.textCount)} elementów tekstowych</span>
      </div>
      <div class="render-grid">
        <div class="render-stage">
          <canvas id="recoveredCanvas" class="recovered-canvas" width="900" height="640" aria-label="Odzyskany podgląd DSF"></canvas>
        </div>
        <aside class="render-side">
          <div>
            <h3>Miniatura</h3>
            <canvas id="designerThumb" class="designer-thumb" width="64" height="64" aria-label="Surowa miniatura DSF"></canvas>
          </div>
          <div>
            <h3>Tekst</h3>
            <ol class="recovered-text-list">
              ${preview.texts.map((item) => `<li>${escapeHtml(item.text)}</li>`).join("")}
            </ol>
          </div>
        </aside>
      </div>
    `;

    drawRecoveredPage(document.getElementById("recoveredCanvas"), preview);
    drawDesignerThumbnail(document.getElementById("designerThumb"), result);
  }

  function drawRecoveredPage(canvas, preview) {
    if (!canvas || !preview) {
      return;
    }

    const context = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;
    const pageX = 92;
    const pageY = 38;
    const pageWidth = 716;
    const pageHeight = 564;

    context.clearRect(0, 0, width, height);
    context.fillStyle = "#eef3f6";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#ffffff";
    context.fillRect(pageX, pageY, pageWidth, pageHeight);
    context.strokeStyle = "#aebbc6";
    context.lineWidth = 1;
    context.strokeRect(pageX + 0.5, pageY + 0.5, pageWidth, pageHeight);

    context.strokeStyle = "#e3e9ee";
    context.lineWidth = 1;

    for (const item of preview.texts.slice(1)) {
      const y = pageY + item.y * pageHeight + 8;
      context.beginPath();
      context.moveTo(pageX + 70, y);
      context.lineTo(pageX + pageWidth - 70, y);
      context.stroke();
    }

    for (const item of preview.texts) {
      const x = pageX + item.x * pageWidth;
      const y = pageY + item.y * pageHeight;

      context.fillStyle = "#16212a";
      context.textAlign = item.align || "left";
      context.textBaseline = "alphabetic";
      context.font = `${item.weight || 400} ${item.fontSize || 15}px "Times New Roman", serif`;
      context.fillText(item.text, x, y, pageWidth - 120);
    }
  }

  function drawDesignerThumbnail(canvas, result) {
    const preview = result.designerPreview;

    if (!canvas || !preview || !preview.thumbnail) {
      return;
    }

    const stream = result.streams.find((item) => item.name.toLowerCase() === "designerdoc");

    if (!stream || !stream.data) {
      return;
    }

    const thumb = preview.thumbnail;
    const context = canvas.getContext("2d");
    const image = context.createImageData(thumb.width, thumb.height);
    const pixels = thumb.width * thumb.height;

    for (let pixel = 0; pixel < pixels; pixel += 1) {
      const source = thumb.offset + pixel * thumb.channels;
      const target = pixel * 4;

      if (source + 2 >= stream.data.length || source >= thumb.offset + thumb.length) {
        image.data[target] = 255;
        image.data[target + 1] = 255;
        image.data[target + 2] = 255;
        image.data[target + 3] = 255;
        continue;
      }

      const first = stream.data[source];
      const second = stream.data[source + 1];
      const third = stream.data[source + 2];

      image.data[target] = thumb.colorOrder === "bgr" ? third : first;
      image.data[target + 1] = second;
      image.data[target + 2] = thumb.colorOrder === "bgr" ? first : third;
      image.data[target + 3] = 255;
    }

    context.imageSmoothingEnabled = false;
    context.putImageData(image, 0, 0);
  }

  function renderStreams(result) {
    const selected = getSelectedStream();
    const directoryRows = result.entries.length
      ? result.entries
          .map(
            (entry) => `
              <tr>
                <td>${escapeHtml(entry.pathText || entry.name || "(root)")}</td>
                <td>${escapeHtml(entry.typeName)}</td>
                <td class="num">${formatNumber(entry.size || 0)}</td>
                <td class="num">${entry.startSector === 0xffffffff ? "" : escapeHtml(entry.startSector)}</td>
                <td>${escapeHtml(entry.clsid || "")}</td>
              </tr>
            `,
          )
          .join("")
      : '<tr><td colspan="5">Brak katalogu OLE.</td></tr>';

    const selectedHtml = selected
      ? `
        <div class="selected-stream">
          <div class="section-heading compact">
            <h3>${escapeHtml(selected.pathText || selected.name)}</h3>
            <span>${escapeHtml(selected.formattedSize)}</span>
          </div>
          <dl class="facts">
            <div><dt>Start</dt><dd>${selected.startSector === null ? "raw" : escapeHtml(selected.startSector)}</dd></div>
            <div><dt>Sektory</dt><dd>${formatNumber(selected.sectorCount)}</dd></div>
            <div><dt>Magazyn</dt><dd>${escapeHtml(selected.storage)}</dd></div>
            <div><dt>Tekst</dt><dd>${formatNumber(selected.strings.length)}</dd></div>
          </dl>
        </div>
      `
      : "";

    refs.panelStreams.innerHTML = `
      ${selectedHtml}
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Ścieżka</th>
              <th>Typ</th>
              <th class="num">Bajty</th>
              <th class="num">Start</th>
              <th>CLSID</th>
            </tr>
          </thead>
          <tbody>${directoryRows}</tbody>
        </table>
      </div>
    `;
  }

  function renderText(result) {
    if (!result.extractedStrings.length) {
      refs.panelText.innerHTML = '<p class="empty">Nie znaleziono czytelnych ciągów tekstowych.</p>';
      return;
    }

    refs.panelText.innerHTML = `
      <div class="section-heading">
        <h2>Wydobyty tekst</h2>
        <span>${formatNumber(result.extractedStrings.length)} pozycji</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Źródło</th>
              <th>Typ</th>
              <th>Offset</th>
              <th>Tekst</th>
            </tr>
          </thead>
          <tbody>
            ${result.extractedStrings
              .slice(0, 500)
              .map(
                (item) => `
                  <tr>
                    <td>${escapeHtml(item.sourcePath || "")}</td>
                    <td>${escapeHtml(item.kind)}</td>
                    <td>${escapeHtml(formatOffset(item.offset))}</td>
                    <td>${escapeHtml(item.value)}${item.count > 1 ? ` <span class="count">x${item.count}</span>` : ""}</td>
                  </tr>
                `,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderHex(result) {
    const selected = getSelectedStream();
    const options = result.streams
      .map(
        (stream) => `
          <option value="${stream.index}" ${stream.index === state.selectedStreamIndex ? "selected" : ""}>
            ${escapeHtml(stream.pathText || stream.name)}
          </option>
        `,
      )
      .join("");

    refs.panelHex.innerHTML = `
      <div class="section-heading">
        <h2>Hex</h2>
        <label class="select-label">
          Strumień
          <select id="hexStream">${options}</select>
        </label>
      </div>
      <pre class="hex-dump">${escapeHtml(selected ? selected.hexPreview : result.hexPreview)}</pre>
    `;

    const select = document.getElementById("hexStream");

    if (select) {
      select.addEventListener("change", () => {
        state.selectedStreamIndex = Number(select.value);
        renderStreamList(state.result);
        renderStreams(state.result);
        renderHex(state.result);
        renderExport(state.result);
      });
    }
  }

  function renderExport(result) {
    const selected = getSelectedStream();

    refs.exportDocx.disabled = !result;
    refs.exportJson.disabled = !result;
    refs.exportTxt.disabled = !result;
    refs.exportCsv.disabled = !result;
    refs.exportStream.disabled = !selected;

    refs.panelExport.querySelector(".export-summary").innerHTML = `
      <strong>${escapeHtml(result.fileName || "plik")}</strong>
      <span>${escapeHtml(result.format.label)} · ${formatNumber(result.extractedStrings.length)} tekstów · ${formatNumber(result.streams.length)} strumieni</span>
    `;

    refs.panelExport.querySelector(".selected-export").textContent = selected
      ? `Wybrany strumień: ${selected.pathText || selected.name} (${selected.formattedSize})`
      : "Brak strumienia do eksportu binarnego.";
  }

  function drawByteMap(canvas, bytes) {
    if (!canvas || !bytes) {
      return;
    }

    const context = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;
    const columns = 192;
    const rows = 48;
    const cellWidth = width / columns;
    const cellHeight = height / rows;
    const maxBytes = Math.min(bytes.length, columns * rows);

    context.fillStyle = "#f5f7fb";
    context.fillRect(0, 0, width, height);

    for (let index = 0; index < maxBytes; index += 1) {
      const byte = bytes[index];
      const column = index % columns;
      const row = Math.floor(index / columns);

      if (byte === 0) {
        context.fillStyle = "#dfe7ef";
      } else if (byte >= 32 && byte <= 126) {
        context.fillStyle = "#197278";
      } else if (byte >= 128) {
        context.fillStyle = "#f25f5c";
      } else {
        context.fillStyle = "#3d5a80";
      }

      context.fillRect(column * cellWidth, row * cellHeight, Math.ceil(cellWidth), Math.ceil(cellHeight));
    }
  }

  function serializeResult(result) {
    return {
      fileName: result.fileName,
      fileSize: result.fileSize,
      formattedFileSize: result.formattedFileSize,
      signature: result.signature,
      format: result.format,
      warnings: result.warnings,
      header: result.header || null,
      entries: result.entries.map((entry) => ({
        index: entry.index,
        name: entry.name,
        path: entry.pathText,
        type: entry.typeName,
        clsid: entry.clsid,
        startSector: entry.startSector,
        size: entry.size,
      })),
      streams: result.streams.map((stream) => ({
        index: stream.index,
        name: stream.name,
        path: stream.pathText,
        size: stream.size,
        formattedSize: stream.formattedSize,
        startSector: stream.startSector,
        sectorCount: stream.sectorCount,
        storage: stream.storage,
        strings: stream.strings,
      })),
      designerPreview: result.designerPreview
        ? {
            kind: result.designerPreview.kind,
            label: result.designerPreview.label,
            confidence: result.designerPreview.confidence,
            textCount: result.designerPreview.textCount,
            coordinateRange: result.designerPreview.coordinateRange,
            thumbnail: result.designerPreview.thumbnail,
            texts: result.designerPreview.texts,
          }
        : null,
      extractedStrings: result.extractedStrings,
    };
  }

  function makeTextExport(result) {
    const lines = [
      `Plik: ${result.fileName || ""}`,
      `Format: ${result.format.label}`,
      `Rozmiar: ${result.formattedFileSize} (${result.fileSize} B)`,
      `Sygnatura: ${result.signature}`,
      "",
      "Strumienie:",
    ];

    for (const stream of result.streams) {
      lines.push(`- ${stream.pathText || stream.name}; ${stream.formattedSize}; ${stream.storage}`);
    }

    if (result.designerPreview && result.designerPreview.texts.length) {
      lines.push("", "Render odzyskany:");

      for (const item of result.designerPreview.texts) {
        lines.push(`- ${item.text}`);
      }
    }

    lines.push("", "Tekst:");

    for (const item of result.extractedStrings) {
      lines.push(`[${item.sourcePath || ""}] ${item.kind} ${formatOffset(item.offset)}: ${item.value}`);
    }

    return `${lines.join("\n")}\n`;
  }

  function csvEscape(value) {
    const text = String(value ?? "");

    if (/[",\n\r;]/.test(text)) {
      return `"${text.replace(/"/g, '""')}"`;
    }

    return text;
  }

  function makeCsvExport(result) {
    const rows = [["file", "source", "kind", "offset", "count", "value"]];

    for (const item of result.extractedStrings) {
      rows.push([
        result.fileName || "",
        item.sourcePath || "",
        item.kind,
        item.offset,
        item.count || 1,
        item.value,
      ]);
    }

    return `${rows.map((row) => row.map(csvEscape).join(";")).join("\n")}\n`;
  }

  function downloadBlob(fileName, mimeType, parts) {
    const blob = new Blob(parts, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function setupEvents() {
    refs.fileInput.addEventListener("change", (event) => {
      handleFile(event.target.files[0]);
    });

    refs.dropZone.addEventListener("click", () => refs.fileInput.click());

    refs.dropZone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        refs.fileInput.click();
      }
    });

    for (const eventName of ["dragenter", "dragover"]) {
      refs.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        refs.dropZone.classList.add("is-dragging");
      });
    }

    for (const eventName of ["dragleave", "drop"]) {
      refs.dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        refs.dropZone.classList.remove("is-dragging");
      });
    }

    refs.dropZone.addEventListener("drop", (event) => {
      handleFile(event.dataTransfer.files[0]);
    });

    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.addEventListener("click", () => selectTab(button.dataset.tab));
    });

    refs.exportDocx.addEventListener("click", () => {
      const result = state.result;
      const docx = window.DsfDocxExporter.createDocx(result);
      downloadBlob(`${safeFileName(result.fileName)}.docx`, window.DsfDocxExporter.WORD_MIME, [docx]);
    });

    refs.exportJson.addEventListener("click", () => {
      const result = state.result;
      downloadBlob(`${safeFileName(result.fileName)}.json`, "application/json", [
        JSON.stringify(serializeResult(result), null, 2),
      ]);
    });

    refs.exportTxt.addEventListener("click", () => {
      const result = state.result;
      downloadBlob(`${safeFileName(result.fileName)}.txt`, "text/plain;charset=utf-8", [makeTextExport(result)]);
    });

    refs.exportCsv.addEventListener("click", () => {
      const result = state.result;
      downloadBlob(`${safeFileName(result.fileName)}.csv`, "text/csv;charset=utf-8", [makeCsvExport(result)]);
    });

    refs.exportStream.addEventListener("click", () => {
      const stream = getSelectedStream();

      if (!stream) {
        return;
      }

      downloadBlob(
        `${safeFileName(state.result.fileName)}-${safeFileName(stream.pathText || stream.name)}.bin`,
        "application/octet-stream",
        [stream.data],
      );
    });
  }

  setupEvents();
  selectTab("preview");
  setStatus("Oczekuje na plik", "idle");
})();
