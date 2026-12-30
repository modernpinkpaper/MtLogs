// Tools for the sheet "MT Logs - Text Fixes To Review".
//
// What this does:
//  1. Menu "MT Sync": "Sync now" (starts the Claude nightly task) and "Tidy rows now".
//  2. When you pick a Status:
//       - "pass to erika": copies the row to the ERIKA tab as a new "please fix" line
//         (column R says which tab it came from), then hides the row here.
//       - "fixed" or "dismiss": hides the row.
//       - "please fix": shows the row again.
//  3. On the 4 review tabs, hides rows whose order number is NOT an Amazon order number
//     (Etsy and Shopify orders). The 'Create Files Errors' and ERIKA tabs show all orders.
//     Their Status stays "please fix".
//  4. An hourly timer runs the tidy-up, so rows added by the nightly sync get hidden too.
//
// SETUP (once):
//  1. Extensions > Apps Script. Replace ALL the code with this file. Save.
//  2. Script Properties (gear > Project Settings) must still have FIRE_URL and FIRE_TOKEN.
//  3. Pick the function "installTriggers" in the top bar and click Run (allow access).
//  4. Reload the sheet.

var BETA_HEADER = 'experimental-cc-routine-2026-04-01';
var FIRST_DATA_ROW = 3;      // row 1 = instructions, row 2 = headers
var LAST_COL = 18;           // A..R
var ERIKA_TAB = 'ERIKA';
var WORK_TABS = [
  'NO ALERTS, fixed in indesign',
  'YES ALERT, Keep as typed',
  'YES ALERT, type diff fix',
  'YES ALERT, used indesign instead \uD83D\uDEA9'
];
var ERRORS_TAB = 'Create Files Errors';   // shows ALL orders (Amazon, Etsy, Shopify)
var AMAZON = /^\d{3}-\d{7}-\d{7}/;

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('MT Sync')
    .addItem('Sync now', 'syncNow')
    .addItem('Tidy rows now', 'tidyAll')
    .addToUi();
}

function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'tidyAll') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('tidyAll').timeBased().everyHours(1).create();
  SpreadsheetApp.getUi().alert('Done. The sheet will tidy itself every hour.');
}

// Runs when someone edits a cell.
function onEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet();
  var name = sh.getName();
  var isWork = WORK_TABS.indexOf(name) >= 0 || name === ERRORS_TAB;
  if (!isWork && name !== ERIKA_TAB) return;
  if (e.range.getColumn() !== 1 || e.range.getRow() < FIRST_DATA_ROW) return;
  if (e.range.getNumRows() !== 1) return;

  var row = e.range.getRow();
  var status = String(e.range.getValue()).trim().toLowerCase();

  if (status === 'pass to erika' && isWork) {
    passToErika(sh, row);
    sh.hideRows(row);
  } else if (status === 'fixed' || status === 'dismiss') {
    sh.hideRows(row);
  } else if (status === 'please fix') {
    var order = String(sh.getRange(row, 2).getValue());
    if (!order || AMAZON.test(order) || WORK_TABS.indexOf(name) < 0) sh.showRows(row);
  }
}

function passToErika(sh, row) {
  var ss = sh.getParent();
  var erika = ss.getSheetByName(ERIKA_TAB);
  if (!erika) return;
  var target = Math.max(erika.getLastRow() + 1, FIRST_DATA_ROW);
  sh.getRange(row, 1, 1, LAST_COL).copyTo(
    erika.getRange(target, 1, 1, LAST_COL),
    SpreadsheetApp.CopyPasteType.PASTE_VALUES, false);
  // keep the screenshot link as a clickable formula
  var f = sh.getRange(row, 16).getFormula();
  if (f) erika.getRange(target, 16).setFormula(f);
  erika.getRange(target, 1).setValue('please fix');
  erika.getRange(target, 18).setValue(sh.getName());
  erika.getRange(target, 1, 1, LAST_COL).setBackground(null);
}

// Hide finished rows and non-Amazon orders on every tab. Show the others.
// Works in groups of rows (fast), not one row at a time.
function tidyAll() {
  var ss = SpreadsheetApp.getActive();
  WORK_TABS.concat([ERRORS_TAB, ERIKA_TAB]).forEach(function (name) {
    var hideNonAmazon = WORK_TABS.indexOf(name) >= 0;
    var sh = ss.getSheetByName(name);
    if (!sh) return;
    var vals = sh.getRange(FIRST_DATA_ROW, 1, sh.getMaxRows() - FIRST_DATA_ROW + 1, 2).getValues();
    var lastUsed = -1;
    for (var i = 0; i < vals.length; i++) {
      if (String(vals[i][0]).trim() || String(vals[i][1]).trim()) lastUsed = i;
    }
    if (lastUsed < 0) return;
    var hideGroups = [], showGroups = [];
    for (var j = 0; j <= lastUsed; j++) {
      var status = String(vals[j][0]).trim().toLowerCase();
      var order = String(vals[j][1]).trim();
      if (!status && !order) continue;
      var hide = (status === 'fixed' || status === 'dismiss' || status === 'pass to erika') ||
                 (hideNonAmazon && order !== '' && !AMAZON.test(order));
      var list = hide ? hideGroups : showGroups;
      var last = list[list.length - 1];
      if (last && last[0] + last[1] === j) last[1]++; else list.push([j, 1]);
    }
    hideGroups.forEach(function (g) { sh.hideRows(FIRST_DATA_ROW + g[0], g[1]); });
    showGroups.forEach(function (g) { sh.showRows(FIRST_DATA_ROW + g[0], g[1]); });
  });
}

function syncNow() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('FIRE_URL');
  var token = props.getProperty('FIRE_TOKEN');
  if (!url || !token) {
    ui.alert('Setup is not finished. Add FIRE_URL and FIRE_TOKEN in Script Properties.');
    return;
  }
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'Authorization': 'Bearer ' + token,
      'anthropic-beta': BETA_HEADER,
      'anthropic-version': '2023-06-01'
    },
    payload: JSON.stringify({ text: 'Run by hand from the sheet menu.' }),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code >= 200 && code < 300) {
    var info = SpreadsheetApp.getActive().getSheetByName('Sync Info');
    if (info) {
      info.getRange('A8:B8').setValues([[
        'Sync requested from menu',
        Utilities.formatDate(new Date(), 'America/Chicago', 'yyyy-MM-dd h:mm a') + ' (results appear here in a few minutes)'
      ]]);
    }
    ui.alert('Sync started. It takes a few minutes. Look at the "Sync Info" tab when it is done.');
  } else {
    ui.alert('Could not start the sync. Code ' + code + ': ' + res.getContentText().slice(0, 300));
  }
}
