// Google Apps Script: ZeroWiki doğrulama kodlarını bu Gmail hesabından gönderir. Kurulum: README.md.
// "Project Settings → Script properties" içinde SECRET değeri, Render'daki MAIL_SECRET ile aynı olmalı.
function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  if (!secret || data.secret !== secret) return reply('forbidden');
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(data.to) || !/^\d{6}$/.test(data.code)) return reply('bad request');
  send(data.to, data.code);
  return reply('ok');
}

// Editörde bir kez "Run" ile çalıştırın: Google gönderme iznini sorar ve kendinize deneme mektubu gelir.
function test() {
  send(Session.getEffectiveUser().getEmail(), '123456');
}

function send(to, code) {
  MailApp.sendEmail({
    to: to,
    name: 'ZeroWiki',
    subject: 'ZeroWiki təsdiq kodu',
    body: 'Təsdiq kodunuz: ' + code + '\n\nKod 10 dəqiqə etibarlıdır. Qeydiyyatdan keçməmisinizsə, bu məktubu nəzərə almayın.',
  });
}

function reply(text) {
  return ContentService.createTextOutput(text);
}
