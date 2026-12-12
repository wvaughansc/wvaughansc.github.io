/**
 * House upkeep — monthly email.
 * Google Apps Script. Sends the house jobs due in the next 30 days.
 *
 * Setup once:
 *   1. Open script.new while signed in as the address that gets the email.
 *   2. Paste this file, then run setup() and allow the permissions.
 *   3. Deploy > New deployment > Web app.
 *      Execute as: me. Who has access: anyone. Deploy, then copy the link.
 *   4. Open the house page, Monthly email, paste the link, tap Save link.
 */

var EMAIL = 'will102.mail@gmail.com';
var PROP = 'houseReminder.v1';
var PAGE = 'https://wvaughansc.github.io/house-maintenance/';

function doPost(e) {
  var body = null;
  try { body = JSON.parse(e.postData.contents); } catch (err) { body = null; }
  if (!body || !Array.isArray(body.jobs)) return reply({ ok: false, error: 'no job list' });
  PropertiesService.getScriptProperties().setProperty(PROP, JSON.stringify({
    email: EMAIL,
    savedAt: new Date().toISOString(),
    jobs: body.jobs
  }));
  var count = 0;
  if (body.sendNow) count = monthlyCheck(true);
  return reply({ ok: true, due: count });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'monthlyCheck') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('monthlyCheck').timeBased().onMonthDay(1).atHour(8).create();
  Logger.log('Setup done. The house email goes out on the 1st of each month.');
}

function testEmail() {
  return monthlyCheck(true);
}

function monthlyCheck(force, now) {
  var raw = PropertiesService.getScriptProperties().getProperty(PROP);
  if (!raw) {
    Logger.log('The house page has not sent a job list yet.');
    return 0;
  }
  var store = JSON.parse(raw);
  var today = now || new Date();
  var due = [];

  (store.jobs || []).forEach(function (job) {
    if (!job || !job.dueDate) return;
    var d = new Date(String(job.dueDate) + 'T00:00:00');
    if (isNaN(d.getTime())) return;
    var days = Math.round((d - today) / 86400000);
    if (days > 30) return;
    var when = days < 0 ? 'overdue by ' + (-days) + (-days === 1 ? ' day' : ' days')
      : days === 0 ? 'due today'
      : 'due in ' + days + (days === 1 ? ' day' : ' days');
    due.push({ name: job.name || 'Job', cat: job.category || '', due: String(job.dueDate), days: days, when: when });
  });

  due.sort(function (a, b) { return a.days - b.days; });

  var subject, body;
  if (!due.length) {
    if (!force) {
      Logger.log('Nothing due in the next 30 days. No email sent.');
      return 0;
    }
    subject = 'House jobs: nothing due in the next 30 days';
    body = 'Nothing in the house is due in the next 30 days.\n\n' + PAGE;
  } else {
    subject = 'House jobs in the next 30 days: ' + due.length;
    body = 'From the Wappoo workshop bench.\n\n' +
      due.map(function (j) {
        return '- ' + j.name + (j.cat ? ' (' + j.cat + ')' : '') + ': ' + j.when + ' — ' + fmt(j.due);
      }).join('\n') +
      '\n\nTick a job on the page when it is done, and the next date moves forward.\n' + PAGE;
  }

  MailApp.sendEmail(EMAIL, subject, body);
  Logger.log('Sent: ' + subject);
  return due.length;
}

function fmt(iso) {
  var p = String(iso).split('-');
  var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (p.length !== 3) return iso;
  return months[Number(p[1]) - 1] + ' ' + Number(p[2]) + ', ' + p[0];
}
