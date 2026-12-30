<p align="center"><img src="build/icon.png" width="96" alt=""></p>
<h1 align="center">Manwë</h1>
<p align="center">Un navegador sin publicidad, con el motor de Chrome, que Claude puede manejar con tu clave de la API. Gratis y de código abierto.<br><a href="README.en.md">English</a> · <a href="https://github.com/isramorante-balrog/manwe-browser/releases/latest">Descargar</a> · <a href="docs/RUNBOOK.md">Runbook</a> · <a href="SECURITY.md">Seguridad</a></p>

![Claude compara vuelos y pide permiso antes de elegir uno](docs/img/claude.png)

## Qué hace

| | |
|---|---|
| **Navegar** | Chromium con Google como buscador. Pestañas normales y privadas, marcadores que puedes traer de Chrome, historial, descargas, permisos por sitio, PDF e impresión |
| **Sin publicidad** | Bloquea anuncios y rastreadores con las listas de EasyList, EasyPrivacy y uBlock Origin. Si un sitio falla, lo pones en pausa solo ahí |
| **Claude** | Lee páginas, abre pestañas, llena formularios, hace clic y sube archivos. Ves su plan y cada paso, y puedes pausarlo o detenerlo |
| **Permisos** | Pregunta antes de actuar, o actúa solo en lo que no tiene consecuencias. Comprar, enviar, publicar o borrar siempre se pregunta |
| **Gasto** | Límites al mes, por tarea, por pasos y por llamada. Cada solicitud se envía solo si cabe en lo que queda |
| **Proyectos** | Instrucciones, notas, documentos y una carpeta donde Claude lee y escribe |
| **Llamadas** | Un botón transcribe la llamada en tu equipo, y Claude sugiere respuestas, soluciones y código mientras hablas |
| **Copiar y pegar** | Texto, código, imágenes y archivos. El botón *Insertar* escribe en el campo de la página donde está el cursor |
| **Agentes** | Cada uno con sus instrucciones, proyecto, modelo y límite de gasto. Conversa con ellos o dales tareas con horario |
| **Atajos** | Textos que usas a menudo, con `/` |

## Conectar Claude

Abre el panel de Claude, pulsa **Crear una clave** y pégala. Se paga por uso en tu cuenta de Anthropic, aparte de la suscripción de claude.ai. El límite de fábrica es de US$20 al mes y US$1 por tarea.

El modelo de fábrica es Claude Opus 5.6, que Anthropic ofrece solo a cuentas con retención de datos de 30 días. En *Ajustes* puedes cambiar a Sonnet, que cuesta la mitad, o a Haiku. Las sugerencias de las llamadas usan Haiku.

## Tus proyectos de claude.ai

La API de Claude no da acceso a los proyectos de tu cuenta de claude.ai. Se traen con el archivo que entrega claude.ai en *Ajustes, Privacidad, Exportar datos*. Traerlo otra vez actualiza los documentos y conserva lo que agregaste en Manwë. Los cambios que hagas aquí no vuelven a claude.ai.

![Un proyecto con instrucciones, notas y documentos](docs/img/proyecto.png)

## Agentes y tareas programadas

![Dos agentes con sus tareas programadas](docs/img/agentes.png)

Un agente es Claude con un trabajo fijo. Cuando actúa solo, lo delicado se queda esperando tu permiso. Las tareas necesitan que Manwë esté abierto: si estaba cerrado o la computadora apagada a la hora, la tarea se hace una sola vez al abrirlo. En Windows y macOS, *Ajustes* permite que Manwë se abra al encender el equipo.

## Llamadas

![La transcripción de una reunión y una sugerencia de Claude con código](docs/img/llamada.png)

Abre la llamada en una pestaña y pulsa **Llamada** o `Ctrl+Shift+L`. La primera vez descarga el reconocimiento de voz (154 MB), que funciona dentro de tu equipo en español, inglés, alemán y francés. A Claude le llegan el texto y, si lo permites, una imagen de la llamada, nunca el sonido.

**Avisa a los demás de que usas un asistente que transcribe.** En muchos lugares la ley lo pide.

En Windows también puede escuchar llamadas de otras aplicaciones. En macOS y Linux usa la versión web de la llamada.

## Lo que todavía no hace

- **Extensiones de Chrome, administrador de contraseñas y video protegido** como Netflix o Disney+.
- **Google puede rechazar el inicio de sesión** con el aviso de navegador no seguro. Manwë se identifica con su nombre y no intenta saltarse ese control. Buscar, ver YouTube o usar otros sitios no lo necesita.
- **Ningún bloqueador detiene el 100 % de los anuncios.** YouTube y otros sitios cambian sus anuncios a menudo, y las listas tardan en alcanzarlos.
- Conectores de Cowork (MCP).

## Qué se ha probado

Las pruebas automáticas manejan el navegador real: 14 de navegación, 18 de Claude y 6 de llamadas con el modelo de voz real. Claude se prueba con un servicio simulado, y la llamada con una grabación. Falta probarlo con una cuenta real de la API y con Meet, Teams y Zoom.

## Desarrollo

```sh
npm ci
npm start
```

Necesitas Node 24. El [runbook](docs/RUNBOOK.md) explica cada paso y [CONTRIBUTING.md](CONTRIBUTING.md) la estructura. Licencia [MIT](LICENSE). Este proyecto es independiente de Anthropic y de Google. Manwë es un nombre creado por J. R. R. Tolkien.
