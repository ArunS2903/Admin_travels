/**
 * Pure-browser OOXML (.xlsx) workbook generator.
 *
 * Writes a standards-compliant ZIP (STORE + CRC-32) containing ECMA-376
 * spreadsheet XML with inline strings, numeric cells, styled headers, and
 * auto-sized column widths. Opens cleanly in Microsoft Excel, LibreOffice Calc,
 * and Google Sheets with no external dependencies or file-extension warnings.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const textEncoder = new TextEncoder();

function encodeUtf8(value) {
  return textEncoder.encode(String(value));
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

/** Builds an uncompressed (STORE) ZIP archive as a Uint8Array. */
export function buildZip(entries) {
  const { dosTime, dosDate } = dosDateTime();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encodeUtf8(entry.name);
    const dataBytes =
      entry.data instanceof Uint8Array ? entry.data : encodeUtf8(entry.data);
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new ArrayBuffer(30);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);

    localParts.push(new Uint8Array(localHeader), nameBytes, dataBytes);

    const centralHeader = new ArrayBuffer(46);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);

    centralParts.push(new Uint8Array(centralHeader), nameBytes);
    offset += 30 + nameBytes.length + size;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const allParts = [...localParts, ...centralParts, new Uint8Array(eocd)];
  const totalBytes = allParts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const part of allParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

/** Strips XML-1.0 invalid control characters and escapes special characters. */
function escapeXml(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnLetters(indexZeroBased) {
  let n = indexZeroBased + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function sanitizeSheetName(name, fallback) {
  const cleaned = String(name || fallback)
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 31);
  return cleaned || fallback;
}

function buildStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0"/>
  </numFmts>
  <fonts count="3">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF312E81"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE2E8F0"/></left>
      <right style="thin"><color rgb="FFE2E8F0"/></right>
      <top style="thin"><color rgb="FFE2E8F0"/></top>
      <bottom style="thin"><color rgb="FFE2E8F0"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="164" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`;
}

/**
 * Note on `fonts` count attribute above: 4 fonts are listed, so ensure count="4".
 * Let's keep buildStylesXml exact with count="4".
 */
function buildExactStylesXml() {
  return buildStylesXml().replace('<fonts count="3">', '<fonts count="4">');
}

/**
 * Converts a 2D array of rows into worksheet XML.
 * Each cell may be a primitive (string/number/null) or `{ value, style }`.
 * Style indices:
 *   0 = normal text, 1 = table header, 2 = section/page title,
 *   3 = formatted integer, 4 = bold/total label, 5 = bold/total integer
 */
function buildWorksheetXml(rows) {
  const colWidths = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    row.forEach((cell, colIndex) => {
      const raw = cell && typeof cell === 'object' && 'value' in cell ? cell.value : cell;
      const len = String(raw ?? '').length;
      colWidths[colIndex] = Math.min(44, Math.max(colWidths[colIndex] || 10, len + 3));
    });
  }

  const colsXml = colWidths.length
    ? `<cols>${colWidths
        .map(
          (w, idx) =>
            `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
        )
        .join('')}</cols>`
    : '';

  const rowsXml = rows
    .map((row, rowIdx) => {
      const rNum = rowIdx + 1;
      if (!Array.isArray(row) || row.length === 0) return `<row r="${rNum}"/>`;

      const cellsXml = row
        .map((cell, colIdx) => {
          const hasMeta = cell !== null && typeof cell === 'object' && 'value' in cell;
          const value = hasMeta ? cell.value : cell;
          const style = hasMeta && Number.isInteger(cell.style) ? cell.style : undefined;
          if (value === null || value === undefined || value === '') {
            return style ? `<c r="${columnLetters(colIdx)}${rNum}" s="${style}"/>` : '';
          }

          const ref = `${columnLetters(colIdx)}${rNum}`;
          if (typeof value === 'number' && Number.isFinite(value)) {
            const sAttr = ` s="${style ?? 3}"`;
            return `<c r="${ref}" t="n"${sAttr}><v>${value}</v></c>`;
          }

          const sAttr = style !== undefined ? ` s="${style}"` : '';
          return `<c r="${ref}" t="inlineStr"${sAttr}><is><t xml:space="preserve">${escapeXml(
            value
          )}</t></is></c>`;
        })
        .filter(Boolean)
        .join('');

      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

/**
 * Generates an `.xlsx` Uint8Array from `{ name, rows }[]`.
 */
export function buildXlsxBytes(sheets) {
  const safeSheets = sheets.map((s, idx) => ({
    name: sanitizeSheetName(s.name, `Sheet${idx + 1}`),
    rows: s.rows || [],
  }));

  const contentTypeOverrides = safeSheets
    .map(
      (_, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${contentTypeOverrides}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookSheetsXml = safeSheets
    .map(
      (sheet, idx) =>
        `<sheet name="${escapeXml(sheet.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    )
    .join('');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${workbookSheetsXml}</sheets>
</workbook>`;

  const sheetRels = safeSheets
    .map(
      (_, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('');

  const stylesRelId = safeSheets.length + 1;
  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheetRels}
  <Relationship Id="rId${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const entries = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/styles.xml', data: buildExactStylesXml() },
    ...safeSheets.map((sheet, idx) => ({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      data: buildWorksheetXml(sheet.rows),
    })),
  ];

  return buildZip(entries);
}

function headerRow(labels) {
  return labels.map((value) => ({ value, style: 1 }));
}

function formatIsoDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Builds a workbook from `{ name, rows }[]` and hands it to the browser.
 *
 * Factored out of `downloadRevenueExcel` so the Customers and Activity Logs
 * pages export through the same writer rather than each growing their own: the
 * file a reader opens should look the same whichever page produced it, and a
 * second implementation of the blob/anchor dance is a second place for a
 * leaked object URL to live.
 */
export function downloadXlsx(sheets, filename) {
  const bytes = buildXlsxBytes(sheets);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The styled header row every exported table starts with. */
export function sheetHeader(labels) {
  return headerRow(labels);
}

/** Today's date as `YYYY-MM-DD`, for an export filename. */
export function exportDateSlug() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Formats the `/admin/dashboard/report` payload into a 3-sheet Excel workbook
 * and triggers a browser file download.
 */
export function downloadRevenueExcel(report, { appName = 'PP Track' } = {}) {
  const summary = report?.summary || {};
  const filter = report?.filter || {};
  const breakdown = report?.breakdown || {};
  const bookings = report?.bookings || [];
  const symbol = summary.currencySymbol || '₹';

  const summaryRows = [
    [{ value: `${appName} — Revenue Report`, style: 2 }],
    ['Report period', filter.label || 'All time'],
    ['Filter mode', (filter.mode || 'all').toUpperCase()],
    ['Generated at', formatIsoDate(report?.generatedAt || new Date().toISOString())],
    ['Revenue basis', summary.basis || 'Completed bookings only'],
    [],
    headerRow(['Metric', `Value (${symbol})`]),
    ['Total revenue', { value: summary.totalRevenue ?? 0, style: 5 }],
    ['Completed bookings', { value: summary.completedBookings ?? 0, style: 3 }],
    ['Average fare (completed)', { value: summary.averageFare ?? 0, style: 3 }],
    ['Total bookings', { value: summary.totalBookings ?? 0, style: 3 }],
    ['Pending bookings', { value: summary.pendingBookings ?? 0, style: 3 }],
    ['In-progress bookings', { value: summary.activeBookings ?? 0, style: 3 }],
    ['Cancelled bookings', { value: summary.cancelledBookings ?? 0, style: 3 }],
    ['Collected payments (verified)', { value: summary.collectedPayments ?? 0, style: 3 }],
    ['Outstanding payments', { value: summary.outstandingPayments ?? 0, style: 3 }],
    ['Awaiting verification', { value: summary.awaitingVerification ?? 0, style: 3 }],
    [],
    headerRow(['Payment method', 'Total bookings', 'Completed bookings', `Revenue (${symbol})`]),
    ...(breakdown.byPaymentMethod || []).map((row) => [
      row.method,
      row.totalBookings,
      row.completedBookings,
      row.revenue,
    ]),
    [],
    headerRow(['Vehicle category', 'Total bookings', 'Completed bookings', `Revenue (${symbol})`]),
    ...(breakdown.byVehicleType || []).map((row) => [
      row.vehicleType,
      row.totalBookings,
      row.completedBookings,
      row.revenue,
    ]),
  ];

  const periodRows = filter.mode === 'all' ? breakdown.monthly || [] : breakdown.daily || [];
  const periodTitle = filter.mode === 'all' ? 'Monthly Revenue Breakdown' : 'Daily Revenue Breakdown';
  const periodColHeader = filter.mode === 'all' ? 'Month' : 'Date';

  const breakdownTotals = periodRows.reduce(
    (acc, row) => ({
      totalBookings: acc.totalBookings + (row.totalBookings || 0),
      completedBookings: acc.completedBookings + (row.completedBookings || 0),
      cancelledBookings: acc.cancelledBookings + (row.cancelledBookings || 0),
      revenue: acc.revenue + (row.revenue || 0),
      collected: acc.collected + (row.collected || 0),
    }),
    { totalBookings: 0, completedBookings: 0, cancelledBookings: 0, revenue: 0, collected: 0 }
  );

  const breakdownRows = [
    [{ value: periodTitle, style: 2 }],
    ['Period', filter.label || 'All time'],
    [],
    headerRow([
      periodColHeader,
      'Total Bookings',
      'Completed',
      'Cancelled',
      `Revenue (${symbol})`,
      `Collected (${symbol})`,
    ]),
    ...periodRows.map((row) => [
      row.label || row.date || row.month,
      row.totalBookings ?? 0,
      row.completedBookings ?? 0,
      row.cancelledBookings ?? 0,
      row.revenue ?? 0,
      row.collected ?? 0,
    ]),
    [
      { value: 'Total', style: 4 },
      { value: breakdownTotals.totalBookings, style: 5 },
      { value: breakdownTotals.completedBookings, style: 5 },
      { value: breakdownTotals.cancelledBookings, style: 5 },
      { value: breakdownTotals.revenue, style: 5 },
      { value: breakdownTotals.collected, style: 5 },
    ],
  ];

  const bookingTotals = bookings.reduce(
    (acc, b) => ({
      fare: acc.fare + (b.fare || 0),
      revenue: acc.revenue + (b.revenueRecognized || 0),
    }),
    { fare: 0, revenue: 0 }
  );

  const bookingRows = [
    [{ value: 'Bookings & Revenue Ledger', style: 2 }],
    ['Period', filter.label || 'All time'],
    [],
    headerRow([
      'Booking Code',
      'Created At',
      'Customer',
      'Phone',
      'Type',
      'Category',
      'Vehicle',
      'Pickup',
      'Destination',
      'Booking Status',
      'Payment Method',
      'Payment Status',
      `Fare (${symbol})`,
      `Revenue Recognized (${symbol})`,
    ]),
    ...bookings.map((b) => [
      b.bookingCode,
      formatIsoDate(b.createdAt),
      b.customerName,
      b.customerPhone,
      b.bookingType,
      b.vehicleTypeName,
      [b.vehicleName, b.registrationNumber].filter(Boolean).join(' · '),
      b.pickupAddress,
      b.destinationAddress,
      b.bookingStatus,
      b.paymentMethod,
      b.paymentStatus,
      b.fare ?? 0,
      b.revenueRecognized ?? 0,
    ]),
    [
      { value: `Total (${bookings.length} bookings)`, style: 4 },
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      { value: bookingTotals.fare, style: 5 },
      { value: bookingTotals.revenue, style: 5 },
    ],
  ];

  const bytes = buildXlsxBytes([
    { name: 'Summary', rows: summaryRows },
    { name: 'Revenue Breakdown', rows: breakdownRows },
    { name: 'Bookings', rows: bookingRows },
  ]);

  const slug = String(filter.month || (filter.from && filter.to ? `${filter.from}_to_${filter.to}` : filter.from || filter.to || 'all-time'))
    .replace(/[^a-z0-9_-]+/gi, '-')
    .toLowerCase();

  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `revenue-report-${slug}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
