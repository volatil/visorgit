# Compatibilidad multiplataforma

- Mantén una sola aplicación y un solo conjunto de funcionalidades para Windows y Linux; evita duplicar la aplicación por sistema operativo.
- Cada funcionalidad nueva debe funcionar en Windows y Linux. Encapsula las diferencias del sistema operativo —por ejemplo, ejecución de Git, rutas, selectores de carpetas y apertura de archivos— en adaptadores pequeños cuando sea necesario.
- En Windows, conserva el soporte existente para repositorios locales y Ubuntu en WSL. En Linux, usa Git y las rutas nativas de Linux; no dependas de `wsl.exe`.
- Al terminar un cambio, revisa el flujo afectado en ambos sistemas. No des por comprobada la compatibilidad de Linux solo porque el código compile o la ventana se abra; indica explícitamente si la validación en Linux no estuvo disponible.

# Notificaciones e icono de VisorGit

- Usa `src/notify.js` para los avisos del sistema. En Windows y WSL usa WinRT y en Linux nativo usa `Notification` de Electron. En Windows, durante el desarrollo, `Notification` sobrescribía el acceso directo del menú Inicio y la barra de tareas volvía a mostrar el icono de Electron.
- Si cambias las notificaciones o el arranque en Windows, abre VisorGit desde su acceso anclado, genera una notificación con la aplicación en segundo plano y reiníciala desde el mismo acceso. Comprueba que el botón de la ventana abierta conserva el icono rosa después del aviso y tras el reinicio.
