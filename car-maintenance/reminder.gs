/**
 * Car maintenance — monthly email.
 * Google Apps Script. Sends the jobs that fall in the next month,
 * using the national average of 1,125 miles a month.
 *
 * Setup once:
 *   1. Open script.new while signed in as the address that gets the email.
 *   2. Paste this file, press save (Ctrl+S), then run setup() and allow the
 *      permissions. Then run testEmail() once and allow the mail permission.
 *   3. Deploy > New deployment > Web app.
 *      Execute as: me. Who has access: anyone. Deploy, then copy the link.
 *   4. Open the tracker, Monthly email, paste the link, tap Save link.
 *
 * Check it: open the web app link in a browser tab. It shows a small status
 * page. "saved": false means the page has not reached the script yet.
 */

var EMAIL = 'will102.mail@gmail.com';
var MPM = 1125; /* About 13,500 miles a year. */
var PROP = 'carReminder.v1';
var PAGE = 'https://wvaughansc.github.io/car-maintenance/';

/* Open the web app link to see this. */
function doGet(e) {
  return reply(status());
}

function status() {
  var out = { ok: true, script: 'car', email: EMAIL, page: PAGE, saved: false };
  var raw = PropertiesService.getScriptProperties().getProperty(PROP);
  if (!raw) return out;
  try {
    var store = JSON.parse(raw);
    out.saved = true;
    out.savedAt = store.savedAt || '';
    out.cars = Object.keys(store.cars || {}).length;
  } catch (err) {
    out.error = 'stored list is not readable: ' + String(err);
  }
  return out;
}

function doPost(e) {
  try {
    var body = null;
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '');
    } catch (err) {
      body = null;
    }
    if (!body || !body.cars) return reply({ ok: false, error: 'no car list' });

    PropertiesService.getScriptProperties().setProperty(PROP, JSON.stringify({
      email: EMAIL,
      mpm: Number(body.mpm) > 0 ? Number(body.mpm) : MPM,
      savedAt: new Date().toISOString(),
      cars: body.cars
    }));

    var sent = 0;
    var mailError = '';
    if (body.sendNow) {
      try {
        sent = monthlyCheck(true);
      } catch (err) {
        mailError = String(err);
      }
    }
    return reply({ ok: true, due: sent, mailError: mailError });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj, null, 2))
    .setMimeType(ContentService.MimeType.JSON);
}

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'monthlyCheck') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('monthlyCheck').timeBased().onMonthDay(1).atHour(8).create();
  Logger.log('Setup done. The email goes out on the 1st of each month.');
}

/* Run this once in the editor. The result appears in the log below the code. */
function testEmail() {
  try {
    var count = monthlyCheck(true);
    return 'Sent to ' + EMAIL + '. Jobs in the mail: ' + count;
  } catch (err) {
    return 'Failed: ' + String(err);
  }
}

function monthlyCheck(force, now) {
  var raw = PropertiesService.getScriptProperties().getProperty(PROP);
  if (!raw) {
    Logger.log('The tracker has not sent a job list yet.');
    return 0;
  }
  var store = JSON.parse(raw);
  var mpm = store.mpm || MPM;
  var today = now || new Date();
  var parts = [];
  var total = 0;

  Object.keys(store.cars).forEach(function (key) {
    var car = store.cars[key];
    if (!car || !car.jobs) return;
    var asOf = car.asOf ? new Date(car.asOf + 'T00:00:00') : today;
    var days = Math.max(0, Math.round((today - asOf) / 86400000));
    var nowMiles = (Number(car.mileage) || 0) + mpm / 30.44 * days;
    var lines = [];

    car.jobs.forEach(function (job) {
      var why = '';
      if (job.dueMiles != null && job.dueMiles !== '') {
        var left = Math.round(Number(job.dueMiles) - nowMiles);
        if (left <= mpm) {
          why = left < 0 ? 'overdue by ' + num(-left) + ' mi' : num(left) + ' mi to go';
        }
      }
      if (job.dueDate) {
        var dLeft = Math.round((new Date(job.dueDate + 'T00:00:00') - today) / 86400000);
        if (dLeft <= 31) {
          var when = dLeft < 0 ? 'date passed' : 'in ' + dLeft + (dLeft === 1 ? ' day' : ' days');
          why = why ? why + ' and ' + when : when;
        }
      }
      if (!why) return;
      total++;
      lines.push('  - ' + job.name + ': ' + why);
    });

    if (lines.length) {
      parts.push((car.name || key) + '  (about ' + num(Math.round(nowMiles)) + ' mi)\n' + lines.join('\n'));
    }
  });

  var subject, body;
  if (!parts.length) {
    if (!force) {
      Logger.log('Nothing in the next month. No email sent.');
      return 0;
    }
    subject = 'Car jobs: nothing in the next month';
    body = 'Nothing is projected in the next month.\n\nTracker: ' + PAGE;
  } else {
    subject = 'Car jobs in the next month: ' + total;
    body = parts.join('\n\n') + '\n\n' +
      'The guess moves your last mileage forward at the national average of ' + num(MPM) +
      ' miles a month (about 13,500 a year).\n' +
      'Tracker: ' + PAGE;
  }

  MailApp.sendEmail(EMAIL, subject, body);
  Logger.log('Sent: ' + subject);
  return total;
}

function num(n) {
  return Number(n).toLocaleString('en-US');
}
