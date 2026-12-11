# visorgit

Visor Git para Windows y Linux. Abre árboles de trabajo locales y muestra su rama y los archivos con cambios preparados, pendientes o sin seguimiento. En Windows también puede abrir repositorios de Ubuntu WSL.

## Ejecutar

Instala Node.js 22.12 o superior, npm y Git. En Linux, Git debe estar disponible en el PATH y necesitas una sesión gráfica con las bibliotecas de escritorio de Electron. En Windows, instala Git para Windows. Si usas repositorios de WSL, instala Git en una distribución llamada `Ubuntu`.

Desde la carpeta del proyecto, ejecuta los mismos comandos en la terminal de cada sistema. Instala las dependencias en el sistema donde vas a ejecutar la aplicación.

```sh
npm ci
npm start
```

Pulsa **Agregar repositorio** y selecciona la carpeta raíz del worktree. En Linux, selecciona una ruta local, como `/home/paulo/proyecto`. En Windows, puedes seleccionar una carpeta local o escribir una ruta de Ubuntu en la barra de direcciones del selector, como `\\wsl.localhost\Ubuntu\home\paulo\proyecto`. En las unidades de Windows, Visor Git intenta usar Git para Windows y recurre a Git de Ubuntu si la instalación nativa no está disponible o no reconoce el worktree. Si un archivo tiene cambios tanto preparados como pendientes, la misma fila muestra ambos estados.

Los worktrees se guardan automáticamente al abrirlos. En **Repositorios guardados** aparecen agrupados por el nombre de su carpeta final. Al seleccionar una ruta se cargan sus cambios. Al seleccionar un grupo, como **tag_navidad · 3 worktrees**, se cargan los cambios de todos sus worktrees. La flecha junto al selector abre el menú con **Agregar repositorio**, **Renombrar repositorio** y **Remover repositorio**. Remover un repositorio quita su entrada de la lista.

El menú de la flecha permite copiar la ruta absoluta o relativa del archivo cuyo diff está abierto, abrirlo en Visual Studio Code y abrir su carpeta en el gestor de archivos. Las mismas acciones están disponibles con clic derecho sobre el archivo. En Linux, la ruta absoluta es local y VS Code requiere el comando `code` en el PATH. En Windows se conserva la ruta absoluta en formato WSL y VS Code requiere el comando `code` en Ubuntu WSL.

Para restaurar un archivo modificado a la versión del último commit, haz clic derecho en su fila, elige **Descartar cambios** y confirma. La acción elimina los cambios preparados y pendientes de ese archivo.

Marca los archivos que quieras incluir, escribe un mensaje y pulsa **Commit**. Puedes guardar varios commits locales y luego pulsar **Pushear** aunque la lista de archivos esté limpia. Si abriste un grupo, elige en el diálogo las ramas que quieres subir.

**Fetch** consulta las ramas remotas de los worktrees abiertos y muestra cuántos commits quedan por traer. El visor también hace esta comprobación cada dos minutos y antes de cada push. Si la rama tiene commits remotos pendientes, el visor detiene el push para que puedas hacer pull primero.

## Pruebas

```sh
npm test
```

