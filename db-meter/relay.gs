/**
 * dB Meter report relay - Google Apps Script web app.
 * It sends report emails and syncs Planning Center plans into Supabase.
 *
 * SETUP (report email)
 * 1. Go to script.google.com and create a new project. Paste this file in as Code.gs.
 * 2. Replace the SECRET text below with your own shared secret.
 * 3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 * 4. Copy the /exec URL into dB Meter > Admin > Report relay (Web app URL), and put
 *    the same secret in Shared secret. Add at least one recipient.
 *
 * SETUP (Planning Center sync)
 * 1. Create a Personal Access Token at
 *    https://api.planningcenteronline.com/personal_access_tokens
 *    Name it "dB Meter", and give it the Services scope (read). Copy the
 *    Application ID and Secret.
 * 2. In the Apps Script editor: Project Settings (gear icon) > Script Properties.
 *    Add three properties:
 *      PCO_APP_ID  = your Application ID
 *      PCO_SECRET  = your Secret
 *      PCO_FOLDER  = folder name or folder path to sync, default "Greer".
 *                    Use / between folder names from the top folder down,
 *                    for example Greer/Adult Worship. That syncs service
 *                    types in the Adult Worship folder inside Greer, and in
 *                    its child folders. Spaces around each part are ignored.
 *                    The match is not case-sensitive. With no /, the text
 *                    can be part of the folder name and matches only the
 *                    direct folder. Only service types inside a matching
 *                    folder are synced.
 *    Do not put them in this file.
 * 3. Add the hourly trigger. In the editor pick the function
 *    installPcoTrigger and click Run once (approve access). This creates an
 *    hourly time trigger for syncPcoPlans. To check later: Triggers (clock icon).
 *    (If you prefer: Triggers > Add Trigger > syncPcoPlans > Time-driven >
 *    Hour timer > Every hour.)
 * 4. Deploy > Manage deployments > edit the web app > Version: New version > Deploy.
 *    The page can then force a refresh through the relay ("Sync PCO plans" in Admin).
 *
 * Do not change SUPABASE_* below. They use the dB Meter anon key and meter header.
 *
 * The page posts JSON with Content-Type text/plain (no CORS preflight):
 *   Email: { secret, recipients, subject, text, html, pdfBase64, pdfName }
 *   Sync:  { secret, action: "pcoSync" }
 *
 * IMPORTANT: pdfBase64 is clean base64 of the PDF file. It must be decoded to bytes
 * before it is attached. MailApp attaches a Blob. A Blob made from the base64 text
 * itself is not a PDF, and readers then show "Failed to load PDF document."
 * Correct: Utilities.newBlob(Utilities.base64Decode(data.pdfBase64), 'application/pdf', data.pdfName)
 */

var SECRET = 'PASTE-YOUR-SHARED-SECRET-HERE';
var FROM_NAME = 'dB Meter';

var SUPABASE_URL = 'https://kycemejgiwnqialjaohn.supabase.co/rest/v1/pco_plans';
var SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt5Y2VtZWpnaXducWlhbGphb2huIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4OTg0NzMsImV4cCI6MjExMzQ3NDQ3M30.YWCriSXBu6BsvoyTrNNESdU6aTAz_ebV3EFzHO7Had0';
var SUPABASE_METER_KEY = 'meter-3f8c2b7d-9a41-4e6c-b5d2-7f10c8ae63b9';

var PCO_API = 'https://api.planningcenteronline.com/services/v2';
var PCO_DAYS_AHEAD = 42;

function jsonReply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function dateKey_(d) {
  return d.getFullYear() + '-' + pad2_(d.getMonth() + 1) + '-' + pad2_(d.getDate());
}

function supabaseHeaders_(extra) {
  var h = {
    apikey: SUPABASE_ANON,
    Authorization: 'Bearer ' + SUPABASE_ANON,
    'x-meter-key': SUPABASE_METER_KEY,
    'Content-Type': 'application/json'
  };
  if (extra) {
    for (var k in extra) h[k] = extra[k];
  }
  return h;
}

/* ---------- Planning Center API (Basic auth with a Personal Access Token) ---------- */

var PCO_TOKEN_CACHE_ = null;

function pcoToken_() {
  if (PCO_TOKEN_CACHE_) return PCO_TOKEN_CACHE_;
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PCO_APP_ID');
  var secret = props.getProperty('PCO_SECRET');
  if (!id || !secret) {
    throw new Error('Missing PCO_APP_ID or PCO_SECRET in Script Properties.');
  }
  PCO_TOKEN_CACHE_ = Utilities.base64Encode(id + ':' + secret);
  return PCO_TOKEN_CACHE_;
}

function pcoGet_(pathOrUrl) {
  var url = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : PCO_API + pathOrUrl;
  var res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { Authorization: 'Basic ' + pcoToken_(), Accept: 'application/json' },
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var text = res.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error('Planning Center HTTP ' + code + ' for ' + url + ': ' + text.slice(0, 200));
  }
  return JSON.parse(text);
}

/* get every page of a list endpoint */
function pcoGetAll_(path) {
  var out = [];
  var url = path;
  var guard = 0;
  while (url && guard < 20) {
    guard += 1;
    var page = pcoGet_(url);
    var data = page && page.data ? page.data : [];
    for (var i = 0; i < data.length; i++) out.push(data[i]);
    var next = page && page.links && page.links.next ? page.links.next : '';
    url = next || '';
  }
  return out;
}

/* Id inside a to-one relationship (parent, ancestors). Returns '' when empty. */
function pcoRelId_(rels, name) {
  if (!rels || !rels[name]) return '';
  var d = rels[name].data;
  if (Array.isArray(d)) d = d.length ? d[d.length - 1] : null;
  return d && d.id ? String(d.id) : '';
}

/* Add one Folder object to the folder maps. folders: id -> name, parents: id -> parent id. */
function pcoStoreFolder_(folders, parents, folder) {
  if (!folder) return;
  if (folder.type && folder.type !== 'Folder') return;
  var id = folder.id ? String(folder.id) : '';
  if (!id) return;
  var name = String((folder.attributes && folder.attributes.name) || '').trim();
  if (name) folders[id] = name;
  var rel = folder.relationships || {};
  var parentId = pcoRelId_(rel, 'parent');
  if (!parentId) parentId = pcoRelId_(rel, 'ancestors');
  if (parentId && parentId !== id) parents[id] = parentId;
}

/* Read service types with their parent folder. Returns the type list, the
   folder names (id -> name) and the folder parents (id -> parent id). */
function pcoListTypesWithFolders_() {
  var types = [];
  var folders = {};
  var parents = {};
  var url = '/service_types?per_page=100&include=parent';
  var guard = 0;
  var page = null;
  try {
    page = pcoGet_(url);
  } catch (e) {
    console.log('PCO sync: include=parent failed, retrying without it: ' + (e && e.message ? e.message : e));
    url = '/service_types?per_page=100';
  }
  while (url && guard < 20) {
    guard += 1;
    if (!page) page = pcoGet_(url);
    var data = page && page.data ? page.data : [];
    for (var i = 0; i < data.length; i++) types.push(data[i]);
    var inc = page && page.included ? page.included : [];
    for (var k = 0; k < inc.length; k++) {
      pcoStoreFolder_(folders, parents, inc[k]);
    }
    var next = page && page.links && page.links.next ? page.links.next : '';
    page = null;
    url = next || '';
  }
  // Also read the folder list, to get every folder name and its parent folder.
  try {
    var list = pcoGetAll_('/folders?per_page=100');
    for (var f = 0; f < list.length; f++) {
      pcoStoreFolder_(folders, parents, list[f]);
    }
  } catch (e) {
    console.log('PCO sync: folder list could not be read: ' + (e && e.message ? e.message : e));
  }
  return { types: types, folders: folders, parents: parents };
}

/* Parent folder id of a service type, or '' when it has no folder. */
function pcoTypeFolderId_(type) {
  var rel = type && type.relationships ? type.relationships : {};
  return pcoRelId_(rel, 'parent');
}

/* Folder name for an id. Reads /folders/{id} once if the name is not known yet. */
function pcoFolderName_(folders, parents, id) {
  if (!id) return '';
  if (folders[id]) return folders[id];
  try {
    var res = pcoGet_('/folders/' + id);
    if (res && res.data) pcoStoreFolder_(folders, parents, res.data);
    return folders[id] || '';
  } catch (e) {
    return '';
  }
}

/* Folder names from the top folder down to this folder, for example
   ['Greer', 'Adult Worship']. Stops if a parent folder name is not known. */
function pcoFolderPath_(folders, parents, id) {
  var parts = [];
  var seen = {};
  var cur = String(id || '');
  while (cur && !seen[cur]) {
    seen[cur] = true;
    if (!folders[cur]) pcoFolderName_(folders, parents, cur);
    if (!folders[cur]) break;
    parts.unshift(folders[cur]);
    cur = parents[cur] || '';
  }
  return parts;
}

/* Planner Center plan date key (YYYY-MM-DD), or '' when the plan has no date. */
function planDateKey_(plan) {
  var pa = (plan && plan.attributes) || {};
  var d = String(pa.dates || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  var ms = timeMs_(pa.starts_at || pa.sort_date);
  return ms ? dateKey_(new Date(ms)) : '';
}

/* Read future plans for one service type. Follow pages, but stop early when the
   list is ordered by date and the page has already passed the window. */
function pcoFuturePlans_(typeId, startKey, endKey) {
  var out = [];
  var url = '/service_types/' + typeId + '/plans?filter=future&per_page=100';
  var guard = 0;
  var ascending = null;
  while (url && guard < 20) {
    guard += 1;
    var page = pcoGet_(url);
    var data = page && page.data ? page.data : [];
    for (var i = 0; i < data.length; i++) out.push(data[i]);
    if (!data.length) break;

    var minD = '';
    var maxD = '';
    for (var j = 0; j < data.length; j++) {
      var dk = planDateKey_(data[j]);
      if (!dk) continue;
      if (!minD || dk < minD) minD = dk;
      if (!maxD || dk > maxD) maxD = dk;
    }
    if (ascending === null && data.length > 1) {
      var firstD = planDateKey_(data[0]);
      var lastD = planDateKey_(data[data.length - 1]);
      if (firstD && lastD && firstD !== lastD) ascending = firstD < lastD;
    }
    var next = page && page.links && page.links.next ? page.links.next : '';
    if (!next) break;
    if (ascending === true && maxD && maxD > endKey) break;
    if (ascending === false && minD && minD < startKey) break;
    url = next;
  }
  return out;
}

/* Save plan rows to Supabase. Existing rows with the same id are updated. */
function supabaseUpsertPlans_(rows) {
  if (!rows.length) return;
  var res = UrlFetchApp.fetch(SUPABASE_URL + '?on_conflict=id', {
    method: 'post',
    headers: supabaseHeaders_({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
    contentType: 'application/json',
    payload: JSON.stringify(rows),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Supabase pco_plans HTTP ' + code + ': ' + res.getContentText().slice(0, 200));
  }
}

/* Delete rows in the date window that are not in keepIds (this run's saved rows).
   Only rows with plan_date from startKey to endKey are touched. Returns the count. */
function supabaseDeleteStalePlans_(startKey, endKey, keepIds) {
  var listUrl = SUPABASE_URL + '?select=id&plan_date=gte.' + startKey + '&plan_date=lte.' + endKey;
  var res = UrlFetchApp.fetch(listUrl, {
    method: 'get',
    headers: supabaseHeaders_(),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Supabase pco_plans list HTTP ' + code + ': ' + res.getContentText().slice(0, 200));
  }
  var rows = JSON.parse(res.getContentText());
  if (!Array.isArray(rows)) throw new Error('Supabase pco_plans list answer was not an array');
  var stale = [];
  for (var i = 0; i < rows.length; i++) {
    var rowId = rows[i] && rows[i].id !== undefined && rows[i].id !== null ? String(rows[i].id) : '';
    if (!rowId || keepIds[rowId]) continue;
    stale.push(rowId);
  }
  var removed = 0;
  for (var b = 0; b < stale.length; b += 50) {
    var chunk = stale.slice(b, b + 50);
    var quoted = [];
    for (var c = 0; c < chunk.length; c++) quoted.push('"' + String(chunk[c]).replace(/"/g, '') + '"');
    var delUrl = SUPABASE_URL + '?id=in.(' + encodeURIComponent(quoted.join(',')) +
      ')&plan_date=gte.' + startKey + '&plan_date=lte.' + endKey;
    var delRes = UrlFetchApp.fetch(delUrl, {
      method: 'delete',
      headers: supabaseHeaders_({ Prefer: 'return=minimal' }),
      muteHttpExceptions: true
    });
    var dcode = delRes.getResponseCode();
    if (dcode < 200 || dcode >= 300) {
      throw new Error('Supabase pco_plans delete HTTP ' + dcode + ': ' + delRes.getContentText().slice(0, 200));
    }
    removed += chunk.length;
  }
  return removed;
}

/* A service time is a real service. Rehearsal, practice and run-thru are not.
   An unnamed time is treated as a service. */
function isServiceTimeName_(name) {
  var n = String(name || '').trim();
  if (!n) return true;
  return !/(rehears|practice|run[\s-]*thr(?:u|ough)|sound[\s-]*check|tech[\s-]*(?:rehears|check)|walk[\s-]*thr)/i.test(n);
}

function timeMs_(s) {
  var t = Date.parse(s || '');
  return isFinite(t) ? t : 0;
}

/* Build one pco_plans row for a plan. */
function buildPlanRow_(typeId, plan, nowMs, typeName) {
  var pa = plan.attributes || {};
  var planId = String(plan.id);
  var base = '/service_types/' + typeId + '/plans/' + planId;

  var planTimes = pcoGetAll_(base + '/plan_times?per_page=100');
  // keep only service times; drop rehearsal, practice and run-thru
  planTimes = planTimes.filter(function (pt) {
    return isServiceTimeName_(pt.attributes && pt.attributes.name);
  });
  planTimes.sort(function (a, b) {
    return timeMs_(a.attributes && a.attributes.starts_at) - timeMs_(b.attributes && b.attributes.starts_at);
  });

  var itemRes = pcoGet_(base + '/items?include=item_times&per_page=100');
  var items = itemRes.data || [];
  var included = itemRes.included || [];
  items.sort(function (a, b) {
    var sa = Number(a.attributes && a.attributes.sequence) || 0;
    var sb = Number(b.attributes && b.attributes.sequence) || 0;
    return sa - sb;
  });

  // item_times links an item to a plan time and carries the length for that time
  var linksByTime = {};
  var anyLink = false;
  for (var i = 0; i < included.length; i++) {
    var inc = included[i];
    if (!inc || inc.type !== 'ItemTime') continue;
    var rel = inc.relationships || {};
    var itemId = rel.item && rel.item.data ? String(rel.item.data.id) : '';
    var ptId = rel.plan_time && rel.plan_time.data ? String(rel.plan_time.data.id) : '';
    if (!itemId || !ptId) continue;
    if (!linksByTime[ptId]) linksByTime[ptId] = {};
    linksByTime[ptId][itemId] = inc.attributes || {};
    anyLink = true;
  }

  var itemById = {};
  for (var j = 0; j < items.length; j++) itemById[String(items[j].id)] = items[j];

  var times = [];
  for (var t = 0; t < planTimes.length; t++) {
    var pt = planTimes[t];
    var pta = pt.attributes || {};
    var ptId = String(pt.id);
    var startsMs = timeMs_(pta.starts_at);
    var links = linksByTime[ptId] || {};
    var list = [];
    var cursor = startsMs;
    for (var k = 0; k < items.length; k++) {
      var item = items[k];
      var itemId2 = String(item.id);
      var link = links[itemId2];
      // when a plan has no item_times at all, show all items on the first time
      if (!link && anyLink) continue;
      if (!link && planTimes.length > 1 && t > 0) continue;
      if (link && link.exclude === true && !link.length) continue;
      var ia = item.attributes || {};
      var len = Number(link ? link.length : ia.length);
      if (!isFinite(len) || len < 0) len = Number(ia.length) || 0;
      len = Math.round(len);
      if (len <= 0) continue;
      var sMs = cursor;
      var eMs = cursor + len * 1000;
      cursor = eMs;
      list.push({
        title: String(ia.title || ''),
        item_type: String(ia.item_type || ''),
        length: len,
        starts_at: new Date(sMs).toISOString(),
        ends_at: new Date(eMs).toISOString()
      });
    }
    var endMs = timeMs_(pta.ends_at);
    if (!endMs && list.length) endMs = timeMs_(list[list.length - 1].ends_at);
    if (!endMs) endMs = startsMs + 3600000;
    times.push({
      name: String(pta.name || '').trim(),
      starts_at: new Date(startsMs).toISOString(),
      ends_at: new Date(endMs).toISOString(),
      items: list
    });
  }

  // team: every person on the plan with position and name
  var members = [];
  try {
    members = pcoGetAll_(base + '/team_members?per_page=100');
  } catch (e) {
    members = [];
  }
  var team = [];
  var audioNames = [];
  for (var m = 0; m < members.length; m++) {
    var ma = members[m].attributes || {};
    var name = String(ma.name || '').trim();
    if (!name) continue;
    var status = String(ma.status || '').trim().toLowerCase();
    if (status === 'd' || status === 'declined') continue;
    var position = String(ma.team_position_name || '').trim();
    team.push({ position: position, name: name });
    if (position.toLowerCase() === 'audio') audioNames.push(name);
  }
  team.sort(function (a, b) {
    return a.position < b.position ? -1 : (a.position > b.position ? 1 : 0);
  });

  // plan_date: local plan date (fall back to the first service time in the script time zone)
  var planDate = String(pa.dates || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(planDate)) {
    var d = new Date(times.length ? times[0].starts_at : (pa.starts_at || nowMs));
    planDate = dateKey_(d);
  }

  return {
    id: planId,
    title: String(pa.title || pa.series_title || 'Sunday service'),
    plan_date: planDate,
    service_type: String(typeName || '').trim(),
    times: times,
    team: team,
    audio_runner: audioNames.join(' & '),
    updated_at: new Date().toISOString()
  };
}

/* Pull plans from every service type (today - 7 days through about 6 weeks ahead)
   in the folder path that matches PCO_FOLDER (default Greer) into pco_plans. Each
   row keeps its service type name. Rows are saved after each service type so the
   run keeps progress. After a clean run, stale rows in the window are removed.
   Existing rows for other dates stay. */
function syncPcoPlans() {
  var now = new Date();
  var startKey = dateKey_(new Date(now.getTime() - 7 * 86400000));
  var endKey = dateKey_(new Date(now.getTime() + PCO_DAYS_AHEAD * 86400000));

  var props = PropertiesService.getScriptProperties();
  var folderFilter = String(props.getProperty('PCO_FOLDER') || '').trim() || 'Greer';
  var rawParts = folderFilter.split('/');
  var wantParts = [];
  for (var w = 0; w < rawParts.length; w++) {
    var wp = String(rawParts[w] || '').trim().toLowerCase();
    if (wp) wantParts.push(wp);
  }
  if (!wantParts.length) {
    folderFilter = 'Greer';
    wantParts = ['greer'];
  }
  var isPath = wantParts.length > 1;
  console.log('PCO sync folder filter: ' + folderFilter);

  var listing = pcoListTypesWithFolders_();
  var allTypes = listing.types;
  var folders = listing.folders;
  var parents = listing.parents;
  if (!allTypes.length) throw new Error('No service types found in Planning Center.');

  // keep only service types whose folder path matches the filter
  var types = [];
  var matchedFolders = {};
  for (var a = 0; a < allTypes.length; a++) {
    var fid = pcoTypeFolderId_(allTypes[a]);
    if (!fid) continue;
    if (!folders[fid]) pcoFolderName_(folders, parents, fid);
    var folderPath = pcoFolderPath_(folders, parents, fid);
    if (!folderPath.length) continue;
    var ok = false;
    if (isPath) {
      // path with /: each part must match the folder path from the top folder down
      if (folderPath.length >= wantParts.length) {
        ok = true;
        for (var q = 0; q < wantParts.length; q++) {
          if (String(folderPath[q] || '').trim().toLowerCase() !== wantParts[q]) { ok = false; break; }
        }
      }
    } else {
      // single name: match all or part of the direct folder name (as before)
      var directName = String(folderPath[folderPath.length - 1] || '').trim().toLowerCase();
      ok = directName.indexOf(wantParts[0]) !== -1;
    }
    if (!ok) continue;
    types.push(allTypes[a]);
    matchedFolders[folderPath.join(' / ')] = true;
  }
  if (!types.length) {
    var pathList = [];
    var seenPaths = {};
    for (var folderId in folders) {
      var fp = pcoFolderPath_(folders, parents, folderId);
      if (!fp.length) continue;
      var fpText = fp.join(' / ');
      if (seenPaths[fpText]) continue;
      seenPaths[fpText] = true;
      pathList.push(fpText);
    }
    pathList.sort();
    var noFolderMsg = 'No Planning Center folder matches PCO_FOLDER = ' + folderFilter +
      '. Folder paths found: ' + (pathList.length ? pathList.join('; ') : 'none');
    console.log('PCO sync error: ' + noFolderMsg);
    throw new Error(noFolderMsg);
  }
  console.log('PCO sync start: ' + types.length + ' service type(s) in folder(s): ' +
    Object.keys(matchedFolders).sort().join(', '));

  var savedRows = [];
  var seen = {};
  var usedTypes = [];
  var errors = [];
  for (var t = 0; t < types.length; t++) {
    var type = types[t];
    var ta = type.attributes || {};
    if (ta.archived_at) continue;
    var typeId = String(type.id);
    var typeName = String(ta.name || '').trim();
    console.log('PCO sync reading type: ' + typeName + ' (' + typeId + ')');

    var planList = [];
    var typeSeen = {};
    var gotAny = false;

    // future plans: follow pages, stop early once past the end of the window
    var future = [];
    try {
      future = pcoFuturePlans_(typeId, startKey, endKey);
      gotAny = true;
    } catch (e) {
      var futureErr = typeName + ' future plans: ' + (e && e.message ? e.message : e);
      errors.push(futureErr);
      console.log('PCO sync error: ' + futureErr);
    }
    // past plans: first page only (latest 25), no pagination
    var past = [];
    try {
      var pastPage = pcoGet_('/service_types/' + typeId + '/plans?filter=past&per_page=25');
      past = pastPage && pastPage.data ? pastPage.data : [];
      gotAny = true;
    } catch (e) {
      var pastErr = typeName + ' past plans: ' + (e && e.message ? e.message : e);
      errors.push(pastErr);
      console.log('PCO sync error: ' + pastErr);
    }
    var lists = [future, past];
    for (var p = 0; p < lists.length; p++) {
      var list = lists[p];
      for (var i = 0; i < list.length; i++) {
        var plid = String(list[i].id);
        if (typeSeen[plid]) continue;
        typeSeen[plid] = true;
        planList.push(list[i]);
      }
    }
    if (!gotAny) {
      console.log('PCO sync skip type: ' + typeName + ' (plans could not be read)');
      continue;
    }

    var typeRows = [];
    for (var j = 0; j < planList.length; j++) {
      var plan = planList[j];
      var key = String(plan.id);
      if (seen[key]) continue;
      var d = planDateKey_(plan);
      if (!d || d < startKey || d > endKey) continue;
      seen[key] = true;
      try {
        typeRows.push(buildPlanRow_(typeId, plan, now.getTime(), typeName));
      } catch (e) {
        var planErr = typeName + ' / ' + key + ': ' + (e && e.message ? e.message : e);
        errors.push(planErr);
        console.log('PCO sync error: ' + planErr);
      }
    }

    // save this service type right away so later types cannot lose its rows
    if (typeRows.length) {
      try {
        supabaseUpsertPlans_(typeRows);
        for (var r = 0; r < typeRows.length; r++) savedRows.push(typeRows[r]);
        usedTypes.push(typeName);
        console.log('PCO sync saved ' + typeRows.length + ' plan(s) for: ' + typeName);
      } catch (e) {
        var saveErr = typeName + ' save: ' + (e && e.message ? e.message : e);
        errors.push(saveErr);
        console.log('PCO sync error: ' + saveErr);
      }
    } else {
      console.log('PCO sync ' + typeName + ': no plans in the date window');
    }
  }

  // remove stale rows in the window, but only when every matched type read and saved cleanly
  if (errors.length === 0) {
    try {
      var keepIds = {};
      for (var s = 0; s < savedRows.length; s++) keepIds[String(savedRows[s].id)] = true;
      var removed = supabaseDeleteStalePlans_(startKey, endKey, keepIds);
      console.log('PCO sync cleanup removed ' + removed + ' stale row(s) in the date window');
    } catch (e) {
      var cleanErr = 'cleanup: ' + (e && e.message ? e.message : e);
      errors.push(cleanErr);
      console.log('PCO sync error: ' + cleanErr);
    }
  } else {
    console.log('PCO sync cleanup skipped: ' + errors.length + ' matched service type error(s)');
  }

  console.log('PCO sync done: ' + savedRows.length + ' plan(s) saved from [' + usedTypes.join(', ') +
    ']; errors: ' + (errors.length ? errors.join(' | ') : 'none'));

  return {
    ok: true,
    serviceTypes: usedTypes,
    serviceType: usedTypes.join(', '),
    count: savedRows.length,
    errors: errors,
    plans: savedRows.map(function (r) {
      return { id: r.id, title: r.title, plan_date: r.plan_date, service_type: r.service_type };
    })
  };
}

/* Run once in the editor to add the hourly trigger (or add it by hand in Triggers). */
function installPcoTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'syncPcoPlans') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('syncPcoPlans').timeBased().everyHours(1).create();
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonReply_({ ok: false, error: 'empty request' });
    }

    var data = JSON.parse(e.postData.contents);
    if (String(data.secret || '') !== SECRET) {
      return jsonReply_({ ok: false, error: 'bad secret' });
    }

    // the page can force a plan refresh through the relay
    if (data.action === 'pcoSync') {
      return jsonReply_(syncPcoPlans());
    }

    var to = (data.recipients || []).join(',');
    if (!to) {
      return jsonReply_({ ok: false, error: 'no recipients' });
    }

    var b64 = String(data.pdfBase64 || '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) {
      return jsonReply_({ ok: false, error: 'pdfBase64 is not clean base64' });
    }

    // Decode the base64 to the real PDF bytes, then attach them as a PDF Blob.
    var bytes = Utilities.base64Decode(b64);
    var pdf = Utilities.newBlob(bytes, 'application/pdf', data.pdfName || 'db-meter-report.pdf');

    MailApp.sendEmail({
      to: to,
      subject: data.subject || 'dB Meter report',
      body: data.text || '',
      htmlBody: data.html || undefined,
      name: FROM_NAME,
      attachments: [pdf]
    });

    return jsonReply_({ ok: true });
  } catch (err) {
    return jsonReply_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
