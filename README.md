3
4

# visorgit

Visor Git para Windows y Linux. Abre árboles de trabajo locales y muestra su rama y los archivos con cambios preparados, pendientes o sin seguimiento. En Windows también puede abrir repositorios de Ubuntu WSL.

## Ejecutar6

Instala Node.js 22.12 o superior, npm y Git. En Linux, Git debe estar disponible en el PATH y necesitas una sesión gráfica con las bibliotecas de escritorio de Electron. En Windows, instala Git para Windows. Si usas repositorios de WSL, instala Git en una distribución llamada `Ubuntu`.

Desde la carpeta del proyecto, ejecuta los mismos comandos en la terminal de cada sistema. Instala las dependencias en el sistema donde vas a ejecutar la aplicación.

```sh
npm ci
npm start
```

Si Ubuntu muestra un error de `chrome-sandbox`, consulta [Arranque en Ubuntu con AppArmor](#arranque-en-ubuntu-con-apparmor).

Usa **Ctrl + +** o **Ctrl + =** para ampliar toda la interfaz, **Ctrl + -** para reducirla y **Ctrl + 0** para volver al 100 %. VisorGit recuerda el zoom al cerrar la ventana y lo restaura la próxima vez que se abre.

Pulsa **Agregar repositorio** y selecciona la carpeta raíz del worktree. En Linux, selecciona una ruta local, como `/home/paulo/proyecto`. En Windows, puedes seleccionar una carpeta local o escribir una ruta de Ubuntu en la barra de direcciones del selector, como `\\wsl.localhost\Ubuntu\home\paulo\proyecto`. En las unidades de Windows, Visor Git intenta usar Git para Windows y recurre a Git de Ubuntu si la instalación nativa no está disponible o no reconoce el worktree. Si un archivo tiene cambios tanto preparados como pendientes, la misma fila muestra ambos estados.

Los worktrees se guardan automáticamente al abrirlos. En **Repositorios guardados** aparecen agrupados por el nombre de su carpeta final. Al seleccionar una ruta se cargan sus cambios. Al seleccionar un grupo, como **tag_navidad · 3 worktrees**, se cargan los cambios de todos sus worktrees. La flecha junto al selector abre el menú con **Agregar repositorio**, **Renombrar repositorio** y **Remover repositorio**. Remover un repositorio quita su entrada de la lista.

El menú de la flecha permite copiar la ruta absoluta o relativa del archivo cuyo diff está abierto, abrirlo en Visual Studio Code y abrir su carpeta en el gestor de archivos. Las mismas acciones están disponibles con clic derecho sobre el archivo. En Linux, la ruta absoluta es local y VS Code requiere el comando `code` en el PATH. En Windows se conserva la ruta absoluta en formato WSL y VisorGit inicia Visual Studio Code desde Windows. Los archivos del sistema de archivos de Ubuntu se abren mediante su ruta de red de Windows.

Para restaurar un archivo modificado a la versión del último commit, haz clic derecho en su fila, elige **Descartar cambios** y confirma. La acción elimina los cambios preparados y pendientes de ese archivo.

Marca los archivos que quieras incluir, escribe un mensaje y pulsa **Commit**. Puedes guardar varios commits locales y luego pulsar **Pushear** aunque la lista de archivos esté limpia. Si abriste un grupo, elige en el diálogo las ramas que quieres subir.

Para generar el mensaje con IA, configura `GEMINI_API_KEY` en el archivo `.env` de la raíz de Visor Git o en el entorno desde el que inicias la aplicación. La variable del entorno tiene prioridad. Abre un repositorio individual y pulsa el botón de destellos. La acción envía a Gemini los nombres, estados y fragmentos de diff de los cambios actuales, con el contenido de los archivos `.env` y sus variantes excluido. Puedes editar la sugerencia en el campo del mensaje antes de hacer commit.

**Fetch / Pull** ejecuta `git fetch --all` en los worktrees abiertos y luego hace pull desde `origin` en cada rama activa. El pull solo permite fast-forward. Si Git detiene el pull porque reemplazaría cambios locales, puedes guardarlos temporalmente y continuar. El visor los restaura al terminar y conserva el stash si aparecen conflictos, con la opción de abrir el repositorio en Visual Studio Code. Cada dos minutos y antes de cada push, el visor consulta la rama remota de seguimiento para mostrar los commits pendientes de integrar.

## Arranque en Ubuntu con AppArmor

Si `npm start` termina con `The SUID sandbox helper binary was found, but is not configured correctly` y `sysctl -n kernel.apparmor_restrict_unprivileged_userns` devuelve `1`, crea un perfil que permita usar espacios de nombres de usuario al ejecutable de Electron de este proyecto. Electron usa ese permiso para iniciar su sandbox. [Documentación de Chromium](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md)

Desde la raíz del proyecto, imprime la ruta absoluta y abre el archivo del perfil como administrador.

```sh
realpath node_modules/electron/dist/electron
sudoedit /etc/apparmor.d/visorgit-electron
```

Guarda este perfil con la ruta que imprimió `realpath` en lugar de la ruta del ejemplo. Si mueves el proyecto, actualiza la ruta y vuelve a cargar el perfil.

```text
abi <abi/4.0>,
include <tunables/global>

profile visorgit-electron "/home/paulo/proyecto/visorgit/node_modules/electron/dist/electron" flags=(unconfined) {
  userns,
}
```

Carga el perfil y vuelve a iniciar la aplicación como tu usuario habitual.

```sh
sudo apparmor_parser -r /etc/apparmor.d/visorgit-electron && npm start
```

## Fijar Visor Git en la barra de tareas o el dock de Linux

Con las dependencias ya instaladas, crea un acceso directo desde la terminal. Si guardaste el proyecto en otra carpeta, ajusta las rutas de `Path` e `Icon`.

```sh
mkdir -p ~/.local/share/applications
cat > ~/.local/share/applications/visorgit.desktop <<EOF
[Desktop Entry]
Type=Application
Name=Visor Git
Exec=bash -ic "npm start"
Path=$HOME/proyectos/visorgit
Terminal=false
Icon=$HOME/proyectos/visorgit/src/assets/icon.png
EOF
```

Busca **Visor Git** en el menú de aplicaciones y fíjalo a la barra de tareas o al dock desde su menú contextual. En GNOME, elige **Añadir a favoritos**.

## Fijar Visor Git en la barra de tareas de Windows

Puedes anclarlo a la **barra de tareas de Windows** con un acceso directo que ejecute `npm start` en WSL sin mostrar una terminal.

1. En el escritorio, haz clic derecho y selecciona **Nuevo → Acceso directo**.
2. En **Ubicación del elemento**, pega esto y ajusta la ruta del script si guardaste el proyecto en otra carpeta.

   ```plaintext
   %SystemRoot%\System32\wscript.exe //nologo "C:\Users\paulo\Proyectos\visorgit\scripts\abrir-visorgit.vbs"
   ```

3. Ponle **Visor Git** como nombre.
4. Haz clic derecho sobre el acceso directo y selecciona **Mostrar más opciones → Anclar a la barra de tareas**.

## Pruebas

```sh
npm test
```

