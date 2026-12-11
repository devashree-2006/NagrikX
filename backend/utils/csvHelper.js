/**
 * Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) and quote per RFC 4180.
 */
const escapeCsvCell = (value) => {
  let str = String(value ?? "");

  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
};

const buildCsvDocument = (headers, rows) => {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return lines.join("\n");
};

const sendCsvDownload = (res, filename, headers, rows) => {
  const safeFilename = String(filename || "report.csv").replace(
    /[^a-zA-Z0-9._-]/g,
    "_"
  );
  const csv = buildCsvDocument(headers, rows);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${safeFilename}"`);
  return res.status(200).send(csv);
};

module.exports = {
  escapeCsvCell,
  buildCsvDocument,
  sendCsvDownload,
};
