// Paste into Extensions > Apps Script of a PRIVATE Google Sheet.
// Run setupAICharacters once, then deploy as a Web App (execute as yourself,
// access Anyone). Authentication is this server-only shared secret.
function setupAICharacters() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('AI_SPREADSHEET_ID', SpreadsheetApp.getActiveSpreadsheet().getId());
  if (!props.getProperty('AI_SHEETS_SECRET')) props.setProperty('AI_SHEETS_SECRET', Utilities.getUuid() + Utilities.getUuid());
  var book = SpreadsheetApp.openById(props.getProperty('AI_SPREADSHEET_ID'));
  aiSheet(book, 'AICharacters', ['id', 'revision', 'updatedAt', 'name', 'company', 'type', 'plan', 'enabled', 'place', 'detailsJSON', 'adminId']);
  aiSheet(book, 'AIChats-' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM'), ['at', 'characterId', 'kind', 'visitorHash', 'language', 'question', 'answer', 'source']);
  console.log('Setup complete. Copy AI_SHEETS_SECRET from Project Settings > Script properties into the app server environment. Keep the Sheet private.');
}
function aiSheet(book, name, headers) {
  var sheet = book.getSheetByName(name);
  if (!sheet) sheet = book.insertSheet(name);
  if (!sheet.getLastRow()) { sheet.appendRow(headers); sheet.setFrozenRows(1); }
  return sheet;
}
function aiJSON(data) { return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON); }
function aiEqual(a, b) {
  var aa = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(a));
  var bb = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(b));
  var diff = 0; for (var i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i]; return diff === 0;
}
// Prevent Sheet formulas (and formula injection on later CSV exports).
function aiCell(v) { var s = String(v == null ? '' : v); return /^[\s]*[=+\-@]/.test(s) ? "'" + s : s; }
function doPost(e) {
  var lock, props = PropertiesService.getScriptProperties();
  try {
    if (!e || !e.postData || e.postData.contents.length > 28000) return aiJSON({ ok: false, status: 400, error: 'Invalid request.' });
    var input = JSON.parse(e.postData.contents), secret = props.getProperty('AI_SHEETS_SECRET');
    if (!secret || !input.secret || !aiEqual(input.secret, secret)) return aiJSON({ ok: false, status: 403, error: 'Access denied.' });
    if (input.action === 'reserve') {
      lock = LockService.getScriptLock(); lock.waitLock(5000);
      return aiJSON(aiReserve(input, props));
    }
    var book = SpreadsheetApp.openById(props.getProperty('AI_SPREADSHEET_ID'));
    var sheet = book.getSheetByName('AICharacters');
    if (!sheet) throw Error('Run setupAICharacters first.');
    if (input.action === 'list') {
      var rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 11).getValues() : [];
      var characters = rows.filter(function (r) { return r[0]; }).map(function (r) { return JSON.parse(r[9]); });
      return aiJSON({ ok: true, characters: characters, lastLogError: props.getProperty('AI_LAST_LOG_ERROR') || '' });
    }
    if (input.action === 'save') {
      lock = LockService.getScriptLock(); lock.waitLock(5000);
      var c = input.character;
      if (!c || !/^[a-zA-Z0-9-]{1,80}$/.test(c.id) || !Array.isArray(c.facts) || !c.facts.length) return aiJSON({ ok: false, status: 400, error: 'Invalid character.' });
      var ids = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues() : [];
      var index = ids.findIndex(function (r) { return r[0] === c.id; });
      var revision = index < 0 ? 0 : Number(ids[index][1]);
      if (revision !== input.expectedRevision) return aiJSON({ ok: false, status: 409, error: 'Another admin changed this character. Reload before saving.' });
      if (index < 0 && ids.length >= 100) return aiJSON({ ok: false, status: 400, error: 'Limit: 100 characters. Reuse or pause existing campaigns.' });
      c.revision = revision + 1; c.updatedAt = new Date().toISOString();
      var row = [c.id, c.revision, c.updatedAt, aiCell(c.name), aiCell(c.company), c.type, c.plan, c.enabled, c.place, JSON.stringify(c), input.actor || ''];
      sheet.getRange(index < 0 ? sheet.getLastRow() + 1 : index + 2, 1, 1, row.length).setValues([row]);
      SpreadsheetApp.flush();
      return aiJSON({ ok: true, character: c });
    }
    if (input.action === 'log') {
      lock = LockService.getScriptLock(); lock.waitLock(5000);
      var r = input.record || {}, date = new Date();
      if (!r.characterId || !['campaign', 'resident', 'twin', 'preview'].includes(r.kind)) return aiJSON({ ok: false, status: 400, error: 'Invalid log.' });
      var chat = aiSheet(book, 'AIChats-' + Utilities.formatDate(date, 'Asia/Kolkata', 'yyyy-MM'), ['at', 'characterId', 'kind', 'visitorHash', 'language', 'question', 'answer', 'source']);
      chat.getRange(chat.getLastRow() + 1, 1, 1, 8).setValues([[r.at || date.toISOString(), r.characterId, r.kind, r.visitorHash, r.language, aiCell(String(r.question || '').slice(0, 600)), aiCell(String(r.answer || '').slice(0, 3500)), r.source || 'gemini']]);
      props.deleteProperty('AI_LAST_LOG_ERROR');
      return aiJSON({ ok: true });
    }
    return aiJSON({ ok: false, status: 400, error: 'Unknown action.' });
  } catch (err) {
    if (input && input.action === 'log') props.setProperty('AI_LAST_LOG_ERROR', new Date().toISOString());
    return aiJSON({ ok: false, status: 503, error: 'Sheet operation failed. Check deployment and Sheet capacity.' });
  } finally { if (lock && lock.hasLock()) lock.releaseLock(); }
}
function aiReserve(input, props) {
  var now = Date.now(), day = Utilities.formatDate(new Date(now), 'America/Los_Angeles', 'yyyy-MM-dd');
  var key = 'AI_BUDGET', b = JSON.parse(props.getProperty(key) || '{}');
  if (b.day !== day) { b.day = day; b.count = 0; }
  b.recent = (b.recent || []).filter(function (t) { return now - t < 60000; });
  b.visitors = b.visitors || {};
  Object.keys(b.visitors).forEach(function (k) { if (now - b.visitors[k] >= 10000) delete b.visitors[k]; });
  var rpm = Math.max(1, Math.min(60, Number(input.rpm) || 5)), rpd = Math.max(1, Math.min(10000, Number(input.rpd) || 20));
  if (b.count >= rpd) return { ok: true, allowed: false, retryAfter: 3600 };
  if (b.recent.length >= rpm) return { ok: true, allowed: false, retryAfter: Math.max(1, Math.ceil((60000 - now + b.recent[0]) / 1000)) };
  if (!/^[a-f0-9]{32}$/.test(input.visitorHash || '')) return { ok: false, status: 400, error: 'Invalid visitor.' };
  if (b.visitors[input.visitorHash]) return { ok: true, allowed: false, retryAfter: 10 };
  b.count++; b.recent.push(now); b.visitors[input.visitorHash] = now;
  props.setProperty(key, JSON.stringify(b));
  return { ok: true, allowed: true, remainingToday: rpd - b.count };
}
