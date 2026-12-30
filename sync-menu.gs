// Menu button for the sheet "MT Logs - Text Fixes To Review".
// Adds the menu "MT Sync" > "Sync now". It starts the Claude nightly sync task.
//
// SETUP (once):
// 1. In the sheet: Extensions > Apps Script. Paste this whole file. Save.
// 2. Project Settings (gear) > Script Properties > Add:
//      FIRE_URL   = the "API trigger" URL from the task's page in Claude
//      FIRE_TOKEN = the secret token from the same place
// 3. Reload the sheet. The "MT Sync" menu appears. First click asks you to allow access.

var BETA_HEADER = 'experimental-cc-routine-2026-04-01'; // may need updating if Claude changes it

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('MT Sync')
    .addItem('Sync now', 'syncNow')
    .addToUi();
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
    var info = SpreadsheetApp.getActive().getSheetByName('Sync info');
    if (info) {
      info.getRange('A8:B8').setValues([[
        'Sync requested from menu',
        Utilities.formatDate(new Date(), 'America/Chicago', 'yyyy-MM-dd h:mm a') + ' (results appear here in a few minutes)'
      ]]);
    }
    ui.alert('Sync started. It takes a few minutes. Look at the "Sync info" tab when it is done.');
  } else {
    ui.alert('Could not start the sync. Code ' + code + ': ' + res.getContentText().slice(0, 300));
  }
}
