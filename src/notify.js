const { Notification } = require('electron');
const { execFile } = require('node:child_process');

// En desarrollo, Notification de Electron sobrescribe el acceso del menú Inicio
// con el icono de Electron. WinRT conserva el icono y también funciona desde WSL.
const windowsToast = `
  $ErrorActionPreference = 'Stop'
  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] > $null
  [Console]::InputEncoding = [Text.Encoding]::UTF8
  $appId = [Console]::ReadLine()
  $xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent('ToastText01')
  $xml.DocumentElement.SetAttribute('activationType', 'protocol')
  $xml.DocumentElement.SetAttribute('launch', 'visorgit-open://main')
  $xml.GetElementsByTagName('text').Item(0).InnerText = [Console]::ReadLine()
  $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
`;

module.exports = function notify(body, appId, activateMainWindow) {
  if (process.platform === 'win32' || process.env.WSL_INTEROP) {
    const child = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', windowsToast],
      { timeout: 10000, windowsHide: true }, (error) => {
        if (error) console.warn('No se pudo mostrar la notificación.', error.message);
      });
    child.stdin.on('error', () => {});
    child.stdin.end(`${appId}\n${body}\n`);
  } else if (Notification.isSupported()) {
    const notification = new Notification({ title: 'VisorGit', body });
    notification.on('click', activateMainWindow);
    notification.show();
  }
};
