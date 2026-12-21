/**
 * dB Meter report relay - Google Apps Script web app (doPost).
 *
 * How to use:
 * 1. Go to script.google.com and create a new project. Paste this file in as Code.gs.
 * 2. Replace the SECRET text below with your own shared secret.
 * 3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 * 4. Copy the /exec URL into dB Meter > Settings > Web app URL, and put the same
 *    secret in Shared secret. Add at least one recipient.
 *
 * The page posts JSON with Content-Type text/plain (no CORS preflight):
 *   { secret, recipients, subject, text, html, pdfBase64, pdfName }
 *
 * IMPORTANT: pdfBase64 is clean base64 of the PDF file. It must be decoded to bytes
 * before it is attached. MailApp attaches a Blob. A Blob made from the base64 text
 * itself is not a PDF, and readers then show "Failed to load PDF document."
 * Correct: Utilities.newBlob(Utilities.base64Decode(data.pdfBase64), 'application/pdf', data.pdfName)
 */

var SECRET = 'PASTE-YOUR-SHARED-SECRET-HERE';
var FROM_NAME = 'dB Meter';

function jsonReply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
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
