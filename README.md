# visorgit

Visor Git para Windows. Abre árboles de trabajo de Windows y Ubuntu WSL y muestra su rama y los archivos con cambios preparados, pendientes o sin seguimiento.

## Ejecutar en Windows

Se necesita Node.js 22.12 o superior y npm. Para repositorios en unidades de Windows, instala Git para Windows. Para repositorios de WSL, se necesita una distribución llamada `Ubuntu` con Git instalado. Ejecuta estos comandos en PowerShell desde este repositorio.

```powershell
npm ci
npm start
```

Pulsa **Agregar repositorio** y selecciona la carpeta raíz del worktree. Puedes navegar por las carpetas de Windows o escribir una ruta de Ubuntu en la barra de direcciones del selector, como `\\wsl.localhost\Ubuntu\home\paulo\proyecto`. Visor Git intenta usar Git para Windows en las unidades de Windows y recurre a Git de Ubuntu cuando la instalación nativa no está disponible o no reconoce el worktree. Si un archivo tiene cambios tanto preparados como pendientes, la misma fila muestra ambos estados.

Los worktrees se guardan automáticamente al abrirlos. En **Repositorios guardados** aparecen agrupados por el nombre de su carpeta final. Al seleccionar una ruta se cargan sus cambios. Al seleccionar un grupo, como **tag_navidad · 3 worktrees**, se cargan los cambios de todos sus worktrees. La flecha junto al selector abre el menú con **Agregar repositorio**, **Renombrar repositorio** y **Remover repositorio**. Remover un repositorio quita su entrada de la lista.

El menú de la flecha permite copiar la ruta absoluta de WSL o la ruta relativa del archivo cuyo diff está abierto, abrirlo en Visual Studio Code y mostrar su carpeta en el Explorador. Las mismas acciones están disponibles con clic derecho sobre el archivo. Para abrirlo en VS Code, el comando `code` debe estar disponible en Ubuntu WSL.

Para restaurar un archivo modificado a la versión del último commit, haz clic derecho en su fila, elige **Descartar cambios** y confirma. La acción elimina los cambios preparados y pendientes de ese archivo.

Marca los archivos que quieras incluir, escribe un mensaje y pulsa **Commit**. Puedes guardar varios commits locales y luego pulsar **Pushear** aunque la lista de archivos esté limpia. Si abriste un grupo, elige en el diálogo las ramas que quieres subir.

**Fetch** consulta las ramas remotas de los worktrees abiertos y muestra cuántos commits quedan por traer. El visor también hace esta comprobación cada dos minutos y antes de cada push. Si la rama tiene commits remotos pendientes, el visor detiene el push para que puedas hacer pull primero.

## Pruebas

```powershell
npm test
```

