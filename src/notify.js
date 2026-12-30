const { Notification } = require('electron');
const { execFile } = require('node:child_process');

// En desarrollo, Notification de Electron sobrescribe el acceso del menú Inicio
// con el icono de Electron. WinRT conserva el icono y también funciona desde WSL.
const windowsToast = `
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] > $null
  $xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent('ToastText02')
  $text = $xml.GetElementsByTagName('text')
  $text.Item(0).InnerText = 'VisorGit'
  [Console]::InputEncoding = [Text.Encoding]::UTF8
  $text.Item(1).InnerText = [Console]::ReadLine()
  $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('VisorGit').Show($toast)
`;

module.exports = function notify(body) {
  if (process.platform === 'win32' || process.env.WSL_INTEROP) {
    const child = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', windowsToast],
      { timeout: 10000, windowsHide: true }, (error) => {
        if (error) console.warn('No se pudo mostrar la notificación.', error.message);
      });
    child.stdin.on('error', () => {});
    child.stdin.end(body + '\n');
  } else if (Notification.isSupported()) {
    new Notification({ title: 'VisorGit', body }).show();
  }
};
