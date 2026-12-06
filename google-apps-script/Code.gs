/**
 * Trade Log — Google Apps Script Backend
 *
 * Connects the Trade Log mobile website / PWA to a Google Sheet
 * so multiple users can read, add, edit, and delete trades in real time.
 *
 * Setup:
 * 1. Create a Google Sheet (e.g. "Trade Log").
 * 2. Open Extensions -> Apps Script.
 * 3. Paste this entire file into Code.gs and Save.
 * 4. Click Deploy -> New deployment -> Type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Authorize when prompted, then copy the Web App URL.
 * 6. Paste that URL into trade-log/config.js (or inside the app's Settings).
 */

const SHEET_NAME = "Trades";
const HEADERS = [
  "id",
  "side",
  "entry",
  "exit",
  "pts",
  "lot",
  "pnl",
  "strat",
  "status",
  "d1",
  "t1",
  "d2",
  "t2",
  "by",
  "createdAt"
];

const TEXT_COLUMNS = {
  id: true,
  side: true,
  strat: true,
  status: true,
  d1: true,
  t1: true,
  d2: true,
  t2: true,
  by: true
};

const NUMBER_COLUMNS = {
  entry: true,
  exit: true,
  pts: true,
  lot: true,
  pnl: true,
  createdAt: true
};

function getOrCreateSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange.setFontWeight("bold");
    headerRange.setBackground("#eef2ff");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function toNumberOrNull_(val) {
  if (val === "" || val === null || val === undefined) return null;
  const n = Number(val);
  return isNaN(n) ? null : n;
}

function rowToTrade_(rawRow, displayRow) {
  const trade = {};
  for (let i = 0; i < HEADERS.length; i++) {
    const key = HEADERS[i];
    if (NUMBER_COLUMNS[key]) {
      trade[key] = toNumberOrNull_(rawRow[i]);
    } else {
      trade[key] = displayRow[i] !== undefined && displayRow[i] !== null ? String(displayRow[i]) : "";
    }
  }
  return trade;
}

function tradeToRow_(trade) {
  return HEADERS.map(function (key) {
    const val = trade[key];
    if (NUMBER_COLUMNS[key]) {
      return val === null || val === undefined || val === "" ? "" : Number(val);
    }
    return val === null || val === undefined ? "" : String(val);
  });
}

function writeRowWithFormatting_(sheet, rowNumber, trade) {
  const rowValues = tradeToRow_(trade);
  const range = sheet.getRange(rowNumber, 1, 1, HEADERS.length);

  // Force plain-text format on date/time/string columns before writing
  // so Google Sheets does not convert "2026-12-06" or "09:30" into Date objects.
  for (let i = 0; i < HEADERS.length; i++) {
    if (TEXT_COLUMNS[HEADERS[i]]) {
      sheet.getRange(rowNumber, i + 1).setNumberFormat("@");
    }
  }
  range.setValues([rowValues]);
}

function listTrades_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  const numRows = lastRow - 1;
  const range = sheet.getRange(2, 1, numRows, HEADERS.length);
  const rawValues = range.getValues();
  const displayValues = range.getDisplayValues();

  const trades = [];
  for (let r = 0; r < numRows; r++) {
    const id = String(displayValues[r][0] || "").trim();
    if (!id) continue;
    trades.push(rowToTrade_(rawValues[r], displayValues[r]));
  }
  return trades;
}

function findRowById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === String(id).trim()) {
      return i + 2;
    }
  }
  return -1;
}

function sanitizeTrade_(input, existingTrade) {
  const base = existingTrade || {};
  const id = String(input.id || base.id || ("t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6))).trim();
  const createdAt = toNumberOrNull_(input.createdAt !== undefined ? input.createdAt : base.createdAt) || Date.now();

  return {
    id: id,
    side: String(input.side || base.side || "Buy"),
    entry: toNumberOrNull_(input.entry !== undefined ? input.entry : base.entry),
    exit: toNumberOrNull_(input.exit !== undefined ? input.exit : base.exit),
    pts: toNumberOrNull_(input.pts !== undefined ? input.pts : base.pts),
    lot: toNumberOrNull_(input.lot !== undefined ? input.lot : base.lot),
    pnl: toNumberOrNull_(input.pnl !== undefined ? input.pnl : base.pnl),
    strat: String(input.strat !== undefined ? input.strat : (base.strat || "")).trim(),
    status: String(input.status !== undefined ? input.status : (base.status || "")).trim(),
    d1: String(input.d1 !== undefined ? input.d1 : (base.d1 || "")).trim(),
    t1: String(input.t1 !== undefined ? input.t1 : (base.t1 || "")).trim(),
    d2: String(input.d2 !== undefined ? input.d2 : (base.d2 || "")).trim(),
    t2: String(input.t2 !== undefined ? input.t2 : (base.t2 || "")).trim(),
    by: String(input.by !== undefined ? input.by : (base.by || "")).trim(),
    createdAt: createdAt
  };
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : "list";
    const sheet = getOrCreateSheet_();
    if (action === "ping") {
      return jsonResponse_({ ok: true, sheet: SHEET_NAME, count: Math.max(0, sheet.getLastRow() - 1) });
    }
    return jsonResponse_({ ok: true, trades: listTrades_(sheet) });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const body = e && e.postData && e.postData.contents ? JSON.parse(e.postData.contents) : {};
    const action = body.action || "create";
    const sheet = getOrCreateSheet_();

    if (action === "create") {
      const trade = sanitizeTrade_(body.trade || {});
      if (trade.entry === null || trade.exit === null || trade.lot === null || trade.pnl === null || !trade.d1 || !trade.t1) {
        return jsonResponse_({ ok: false, error: "Missing required trade fields." });
      }
      const existingRow = findRowById_(sheet, trade.id);
      if (existingRow !== -1) {
        writeRowWithFormatting_(sheet, existingRow, trade);
      } else {
        const nextRow = Math.max(2, sheet.getLastRow() + 1);
        writeRowWithFormatting_(sheet, nextRow, trade);
      }
      return jsonResponse_({ ok: true, trade: trade });
    }

    if (action === "update") {
      const input = body.trade || {};
      if (!input.id) {
        return jsonResponse_({ ok: false, error: "Missing trade id." });
      }
      const rowIndex = findRowById_(sheet, input.id);
      if (rowIndex === -1) {
        return jsonResponse_({ ok: false, error: "Trade not found." });
      }
      const rawRow = sheet.getRange(rowIndex, 1, 1, HEADERS.length).getValues()[0];
      const displayRow = sheet.getRange(rowIndex, 1, 1, HEADERS.length).getDisplayValues()[0];
      const existing = rowToTrade_(rawRow, displayRow);
      const updated = sanitizeTrade_(input, existing);
      writeRowWithFormatting_(sheet, rowIndex, updated);
      return jsonResponse_({ ok: true, trade: updated });
    }

    if (action === "delete") {
      const id = body.id || (body.trade && body.trade.id);
      if (!id) {
        return jsonResponse_({ ok: false, error: "Missing trade id." });
      }
      const rowIndex = findRowById_(sheet, id);
      if (rowIndex === -1) {
        return jsonResponse_({ ok: false, error: "Trade not found." });
      }
      sheet.deleteRow(rowIndex);
      return jsonResponse_({ ok: true, id: String(id) });
    }

    if (action === "bulkImport") {
      const items = Array.isArray(body.trades) ? body.trades : [];
      let added = 0;
      for (let i = 0; i < items.length; i++) {
        const trade = sanitizeTrade_(items[i]);
        if (findRowById_(sheet, trade.id) === -1) {
          const nextRow = Math.max(2, sheet.getLastRow() + 1);
          writeRowWithFormatting_(sheet, nextRow, trade);
          added++;
        }
      }
      return jsonResponse_({ ok: true, added: added, trades: listTrades_(sheet) });
    }

    return jsonResponse_({ ok: false, error: "Unsupported action: " + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}
