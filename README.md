# visorgit

Visor Git de solo lectura para Windows. Abre un árbol de trabajo de Ubuntu WSL y muestra su rama y los archivos con cambios preparados, pendientes o sin seguimiento.

## Ejecutar en Windows

Se necesita Node.js 22.12 o superior, npm y una distribución WSL llamada `Ubuntu` con Git instalado. Ejecuta estos comandos en PowerShell desde este repositorio.

```powershell
npm ci
npm start
```

Pega la ruta absoluta de la raíz del árbol de trabajo en **Ruta del worktree en Ubuntu WSL** y pulsa **Abrir**. Si un archivo tiene cambios tanto preparados como pendientes, la misma fila muestra ambos estados.

## Pruebas

```powershell
npm test
```

