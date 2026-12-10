# Grill: Etapas de la versión 1.0 del visor Git para WSL
Date: 2026-12-10

## Intent

Implementar en cuatro etapas el alcance establecido en el acuerdo visor-git-worktrees-wsl.md del 9 de diciembre de 2026. La primera entrega permite pegar la ruta de un worktree de WSL y ver su rama y los archivos con cambios sin commit.

## Constraints

- Aplicación de solo lectura en Electron para Windows. Se abre un único worktree mediante su ruta absoluta de WSL.
- La lista queda a la izquierda. Muestra el total de archivos con cambios, sus rutas y sus estados. El diff se abre a la derecha seleccionando una fila.
- Cada archivo aparece una vez, incluso cuando tiene cambios preparados y pendientes.

## Key decisions

### 1. Abrir el worktree y listar sus cambios

Pegar la ruta de WSL en Electron y mostrar la rama, el total de archivos y la lista. Incluir cambios preparados, pendientes y archivos nuevos sin seguimiento.

**Criterio de cierre.** Abrir el worktree de referencia y comparar la rama y la lista con el estado de Git en WSL. Repetir con un repositorio de prueba que contenga cambios preparados, pendientes, archivos nuevos y un archivo con ambos estados. Ese archivo debe verse en una sola fila con ambos estados.

### 2. Revisar el diff de un archivo

Al seleccionar una fila, mostrar el diff a la derecha con dos columnas de números de línea y una sola columna de código. Para una línea editada, mostrar la versión anterior en rojo y la nueva debajo en verde, con resaltado de los caracteres modificados. Ofrecer pestañas cuando el archivo tenga cambios preparados y pendientes. Mostrar los archivos nuevos de texto como contenido agregado.

**Criterio de cierre.** Comprobar que el antes y el después coinciden con Git, alternar las dos pestañas de un archivo con ambos estados y verificar que un archivo nuevo de texto aparece como contenido agregado.

### 3. Actualizar al volver a la ventana

Actualizar la lista al recuperar el foco. Si el archivo seleccionado sigue en la lista y cambió el diff visible, mantenerlo en pantalla con un aviso y permitir recargarlo manualmente. Si el archivo sale de la lista, limpiar de inmediato el panel derecho y dejar la selección vacía. Mantener visible la lista a la izquierda para que el usuario elija otro archivo.

**Criterio de cierre.** Modificar un archivo desde fuera de la aplicación y volver a la ventana. Comprobar el aviso y la recarga manual mientras el archivo conserve cambios. Repetir cuando el archivo ya no tenga cambios y comprobar que el panel se limpia sin seleccionar otro.

### 4. Verificar y preparar la 1.0 para Windows

Generar una versión ejecutable en Windows y comprobar el flujo completo desde esa versión.

**Criterio de cierre.** Abrir el ejecutable, pegar la ruta del worktree de referencia y comprobar la rama, la lista, la selección, el diff y la actualización al recuperar el foco. Cubrir en el repositorio de prueba los estados que el worktree real no presente.

## Surfaced assumptions

- El worktree de referencia es `/home/paulo/Devhub/.worktrees/frontend-buscalibre/mis_listas_p4_3` en Ubuntu WSL. Los cambios de prueba deliberados se prepararán en un repositorio de prueba.
