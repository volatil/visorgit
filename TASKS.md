✅ Siempre abrir maximizada la ventana
✅ Poder agregar lineas especificas de un archivo modificado
✅ ATAJO TECLADO: crtl + a (abre proyecto en github)
✅ HISTORIAL DE COMMITS: crear y ver los cambios que se hicieron
✅ HISTORIAL DE COMMITS: copiar mensaje commit
✅ HISTORIAL DE COMMITS: copiar SHA
✅ HISTORIAL DE COMMITS: Ver en github
✅ HISTORIAL DE COMMITS: Deshacer commit - para devolver los cambios, solo sirve para el ultimo commit
✅ Crear ramas
✅ Poder cambiarse entre ramas
✅ Renombrar ramas
✅ Eliminar ramas

## Ideas por implementar

- ✅ AI para generar commit
- ✅ Visor de imagenes
- [ ] Buscador de archivos modificados
- [ ] Al cambiar entre proyectos debe mantener los archivos checked o medio checked al volver al repositorio

### Repositorios y flujo de trabajo

- [ ] Clonar repositorios desde una URL y explicar errores de acceso o autenticación.
- [ ] Crear worktrees desde la app, eligiendo rama y carpeta, y agregarlos automáticamente a la lista.
- [ ] Preparar y quitar archivos del staging explícitamente, sin tener que iniciar un commit.
- [ ] Administrar stashes manuales: crear con nombre, revisar, aplicar y eliminar.
- [ ] Configurar y elegir remotos para fetch, pull y push.
- [ ] Diagnosticar problemas de acceso al remoto, como credenciales, SSH o permisos.
- [ ] Administrar submódulos, mostrando su estado y permitiendo inicializarlos o actualizarlos.
- [ ] Permitir agregar repositorios arrastrando una carpeta a la ventana.

### Ramas e historial

- [ ] Mostrar el historial como un grafo con ramas y merges.
- [ ] Buscar y filtrar commits por texto, autor y fechas.
- [ ] Comparar ramas o commits y mostrar los archivos y líneas que cambiarían.
- [ ] Crear, listar y eliminar tags, con opción de anotarlos.
- [ ] Aplicar un commit a otra rama mediante cherry-pick.
- [ ] Revertir cualquier commit del historial creando un commit inverso.
- [ ] Enmendar el último commit para modificar su mensaje o contenido.
- [ ] Limpiar referencias remotas obsoletas y listar ramas integradas que se podrían borrar.
- [ ] Recuperar commits o ramas recientes desde el reflog.

### Revisión de cambios

- [ ] Preparar hunks o líneas desde el diff para controlar el staging parcial.
- [ ] Resaltar la sintaxis en los diffs según el lenguaje del archivo.
- [ ] Añadir opciones de visualización del diff, como ajuste de línea y ocultar espacios en blanco.
- [ ] Previsualizar imágenes y otros archivos binarios.
- [ ] Mostrar blame por línea, con autor y commit del último cambio.
- [ ] Filtrar archivos modificados por nombre, estado o tipo de cambio.
- [ ] Resolver conflictos dentro de Visor Git con una vista de tres paneles.
- [ ] Editar `.gitignore` desde la app y agregar rutas seleccionadas.

### Calidad y distribución

- [ ] Usar plantillas de mensajes de commit y validaciones opcionales, como Conventional Commits.
- [ ] Añadir una pantalla de diagnóstico del repositorio: versión de Git, rama, remoto, upstream y sincronización.
- [ ] Crear instaladores y actualizaciones automáticas para Windows y Linux.
- [ ] Configurar CI en Windows y Linux para ejecutar las pruebas en ambos sistemas.
- [ ] Incluir temas claro, oscuro y del sistema.
- [ ] Importar y exportar la lista de repositorios guardados.
- [ ] Añadir un registro de operaciones para consultar errores de fetch, pull, push y commit.
- [ ] Actualizar la documentación y esta lista de tareas para reflejar las funciones implementadas.
