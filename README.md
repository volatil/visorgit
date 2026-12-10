# visorgit

Visor Git para Windows. Abre un árbol de trabajo de Ubuntu WSL y muestra su rama y los archivos con cambios preparados, pendientes o sin seguimiento.

## Ejecutar en Windows

Se necesita Node.js 22.12 o superior, npm y una distribución WSL llamada `Ubuntu` con Git instalado. Ejecuta estos comandos en PowerShell desde este repositorio.

```powershell
npm ci
npm start
```

Pega la ruta de la raíz del árbol de trabajo y pulsa **Abrir**. Acepta rutas POSIX de Ubuntu (`/home/paulo/proyecto`), con barras invertidas (`\home\paulo\proyecto`), rutas de red de WSL (`\\wsl.localhost\Ubuntu\home\paulo\proyecto`) y rutas de unidad de Windows (`C:\Users\paulo\Proyectos\busca_negocios`). Las rutas de Windows se convierten con `wslpath` y Git las lee desde Ubuntu WSL; la interfaz las muestra en formato POSIX. Si un archivo tiene cambios tanto preparados como pendientes, la misma fila muestra ambos estados.

Los worktrees se guardan automáticamente al abrirlos. En **Repositorios guardados** aparecen agrupados por el nombre de su carpeta final. Selecciona una opción como **tag_navidad · 3 worktrees** para cargar los cambios de todo el grupo. También puedes seleccionar una ruta y pulsar **Abrir guardado** para abrirla por separado. Puedes asignarles un nombre visible con **Renombrar**; esto no cambia la ruta ni la carpeta real. Usa **Quitar** para eliminar una ruta de la lista sin cambiar el worktree.

El menú de clic derecho permite copiar la ruta absoluta de WSL o la ruta relativa al árbol de trabajo, abrir el archivo en Visual Studio Code y abrir su carpeta en el Explorador. Para abrirlo en VS Code, el comando `code` debe estar disponible en Ubuntu WSL.

Para restaurar un archivo modificado a la versión del último commit, haz clic derecho en su fila, elige **Descartar cambios** y confirma. La acción elimina los cambios preparados y pendientes de ese archivo.

## Pruebas

```powershell
npm test
```

