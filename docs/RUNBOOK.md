# Runbook de Manwë

Los comandos son para **PowerShell 7 (`pwsh`)** y funcionan en Windows, macOS y Linux salvo que se indique. Ejecuta las fases en orden. Cada paso que borra, publica o gasta va solo y después de una verificación.

| Fase | Para qué | ¿Cambia algo fuera de tu equipo? |
|---|---|---|
| [1](#fase-1-descargar-verificar-e-instalar) | Descargar, verificar e instalar | No |
| [2](#fase-2-clave-de-la-api-y-límites) | Clave de la API y límites de gasto | Crea una clave en tu cuenta de Anthropic |
| [3](#fase-3-ensayo-sin-consecuencias) | Ensayo sin consecuencias | No, pero gasta centavos |
| [4](#fase-4-la-primera-tarea-con-permisos) | La primera tarea que actúa | **Sí, lo que apruebes** |
| [5](#fase-5-proyectos) | Proyectos y los de claude.ai | No |
| [6](#fase-6-agentes-y-tareas-programadas) | Agentes y tareas programadas | **Sí, lo que apruebes** |
| [7](#fase-7-llamadas) | Llamadas | No |
| [8](#fase-8-publicidad-y-sitios-que-fallan) | Publicidad y sitios que fallan | No |
| [9](#fase-9-respaldar-y-borrar-tus-datos) | Respaldar y borrar tus datos | No |
| [10](#fase-10-preparar-y-comprobar-el-código) | Preparar y comprobar el código | No |
| [11](#fase-11-publicar-una-versión) | Publicar una versión | **Sí** |
| [12](#fase-12-retirar-una-versión) | Retirar una versión | **Sí, borra** |

Para usar el navegador bastan las fases 1 a 8.

## Fase 1. Descargar, verificar e instalar

Necesitas [GitHub CLI](https://cli.github.com) con sesión iniciada. También puedes bajar los archivos desde la página de Releases y seguir en 1.3.

**1.1 Sesión en GitHub**

```powershell
gh auth status
```

Resultado esperado: `✓ Logged in to github.com account <tu usuario>`. Si no aparece, ejecuta `gh auth login`.

**1.2 Descargar**

```powershell
$Repo   = 'isramorante-balrog/manwe-browser'
$Tag    = 'v1.0.1'
$Folder = Join-Path $HOME 'Downloads' "manwe-$Tag"
New-Item -ItemType Directory -Path $Folder -Force | Out-Null
gh release download $Tag --repo $Repo --pattern '*win-x64.exe' --pattern 'SHA256SUMS.txt' --dir $Folder
Get-ChildItem $Folder
```

| Parámetro | Significado |
|---|---|
| `$Tag` | Versión que quieres instalar |
| `--repo` | Repositorio de origen |
| `--pattern` | Archivos a bajar. En macOS usa `'*mac-arm64.dmg'` o `'*mac-x64.dmg'`; en Linux `'*.deb'` o `'*.AppImage'` |
| `--dir` | Carpeta de destino |

Resultado esperado: el instalador y `SHA256SUMS.txt`.

**1.3 Verificar**

```powershell
$File     = Get-ChildItem $Folder -File | Where-Object Name -ne 'SHA256SUMS.txt' | Select-Object -First 1
$Expected = (Select-String -Path "$Folder/SHA256SUMS.txt" -SimpleMatch $File.Name).Line.Split(' ')[0]
$Actual   = (Get-FileHash $File.FullName -Algorithm SHA256).Hash
$Actual -eq $Expected
```

Resultado esperado: `True`.

> **STOP & VERIFY:** confirma que la salida es `True` antes de ejecutar el instalador. Si es `False`, borra el archivo y descárgalo otra vez.

**1.4 Instalar**

| Sistema | Comando | Aviso esperado |
|---|---|---|
| Windows | `Start-Process $File.FullName` | SmartScreen: *Más información*, *Ejecutar de todas formas* |
| macOS | `open $File.FullName` y arrastra la app a Aplicaciones | Gatekeeper: *Ajustes del Sistema*, *Privacidad y seguridad*, *Abrir de todos modos* |
| Ubuntu y Debian | `sudo apt install $File.FullName` | Ninguno |
| Otro Linux | `chmod +x $File.FullName`, y luego `& $File.FullName` | Requiere FUSE 2 (`libfuse2`) |

Los avisos aparecen porque los instaladores no están firmados. Éxito: Manwë abre una pestaña nueva con su nombre y el buscador, y el escudo de la barra queda azul.

## Fase 2. Clave de la API y límites

**2.1 Crear la clave**

En la [consola de Anthropic](https://platform.claude.com/settings/keys) crea una clave y agrega saldo. Es una cuenta de pago por uso, distinta de tu suscripción de claude.ai. Pon también allí un límite mensual, que es el que vale para la factura.

**2.2 Comprobar la clave sin gastar**

```powershell
$Secure = Read-Host 'Clave de la API' -AsSecureString
$Key    = ConvertFrom-SecureString $Secure -AsPlainText
$Models = Invoke-RestMethod -Uri 'https://api.anthropic.com/v1/models' -Headers @{ 'x-api-key' = $Key; 'anthropic-version' = '2023-06-01' }
$Models.data | Select-Object id, display_name
Remove-Variable Key, Secure
```

| Parámetro | Significado |
|---|---|
| `-AsSecureString` | No muestra la clave al escribirla ni la deja en el historial |
| `-AsPlainText` | La convierte en texto solo para esta solicitud |
| `x-api-key` | Tu clave |
| `anthropic-version` | Versión de la API que usa la solicitud |

Resultado esperado: una lista de modelos. `401` significa que la clave no es válida.

> **STOP & VERIFY:** confirma que la lista incluye el modelo que quieres usar antes de conectar la clave.

**2.3 Conectar**

Pulsa **Claude** en la barra (`Ctrl+Shift+A`), pega la clave y pulsa *Conectar*. Resultado esperado: *Claude está conectado*, y abajo `US$0.00 de US$20.00 este mes`.

**2.4 Límites**

En *Ajustes*:

| Ajuste | De fábrica | Qué hace al llegar |
|---|---|---|
| Al mes | US$20 | Claude se detiene |
| Por tarea | US$1 | Te pregunta si sigue |
| Pasos por tarea | 40 | Te pregunta si sigue |
| Por llamada | US$0.50 | Deja de sugerir |
| Modelo | Claude Opus 5.6 | Sonnet cuesta la mitad y Haiku mucho menos |
| Sitios que Claude nunca toca | Vacío | Escribe ahí tu banco, uno por línea |

> **STOP & VERIFY:** confirma el límite del mes y la lista de sitios prohibidos antes de dar la primera tarea.

## Fase 3. Ensayo sin consecuencias

Leer no cambia nada en las páginas, así que sirve de ensayo.

1. Abre una noticia y escribe en el panel: `Resume esta página en cinco puntos.`
2. Mira el costo aproximado junto al botón de enviar, y pulsa `Enter`.

Resultado esperado: el paso *Leer la página*, los cinco puntos y el costo de la conversación abajo a la derecha.

| Mensaje | Qué significa |
|---|---|
| *Claude no aceptó la clave* | Repite 2.2 |
| *Tu cuenta de la API no tiene saldo* | Agrega saldo en la consola |
| El modelo no está disponible | Opus 5.6 pide retención de datos de 30 días. Elige otro modelo en *Ajustes* |

> **STOP & VERIFY:** confirma que el resumen corresponde a la página y que el costo es el que esperabas antes de pedir algo que actúe.

## Fase 4. La primera tarea con permisos

Deja el botón del panel en *Pregunta*. Escribe, por ejemplo: `Busca vuelos directos a Oaxaca para el viernes y dime cuál conviene. No compres nada.`

| Tarjeta | Qué te pide | Opciones |
|---|---|---|
| *Claude quiere* | Un clic o texto sin consecuencias | *Permitir*, *Permitir en este sitio para esta tarea*, *No* |
| *Revisa antes de aceptar* | Comprar, enviar, publicar o borrar. Aparece siempre | *Permitir* o *No*, para esa sola acción |
| *Te toca a ti* | Una contraseña, un código o una tarjeta | La escribes tú en la página y pulsas *Ya lo hice* |

Para detenerlo todo: `Ctrl+Shift+X`. Escribir en la página mientras trabaja no lo detiene.

> **STOP & VERIFY:** en *Revisa antes de aceptar*, lee el sitio y el nombre del botón, y mira la página antes de permitir. Una compra o un mensaje enviado no se deshacen desde Manwë.

*Actúa solo* deja de preguntar por lo que no tiene consecuencias. Úsalo en sitios que conoces.

## Fase 5. Proyectos

**5.1 Crear uno**

En el menú, *Proyectos*, escribe el nombre y pulsa *Crear*. Agrega instrucciones, documentos y, si quieres archivos, una *Carpeta de trabajo*. Claude solo lee y escribe dentro de esa carpeta. Los documentos se envían en cada conversación, y la página dice cuántos tokens son.

**5.2 Traer los de claude.ai**

En claude.ai, *Ajustes*, *Privacidad*, *Exportar datos*. Llega un ZIP a tu correo. Compruébalo antes de traerlo:

```powershell
$Zip = Get-ChildItem (Join-Path $HOME 'Downloads') -Filter '*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$Tmp = Join-Path ([IO.Path]::GetTempPath()) "claude-export-$(Get-Date -Format yyyyMMddHHmmss)"
Expand-Archive -Path $Zip.FullName -DestinationPath $Tmp
Get-ChildItem $Tmp -Recurse -Filter '*projects*.json' | Select-Object FullName, Length
```

| Parámetro | Significado |
|---|---|
| `-Filter` | Solo los archivos con ese nombre |
| `-DestinationPath` | Carpeta temporal nueva |

Resultado esperado: al menos un archivo de proyectos con tamaño mayor que cero.

> **STOP & VERIFY:** confirma que `$Zip` es el archivo de claude.ai y que contiene proyectos.

En *Proyectos* pulsa *Traer de claude.ai* y elige el ZIP. Resultado esperado: `N proyectos nuevos y 0 actualizados`. Al repetirlo, los documentos se actualizan y tus notas se conservan. Lo que cambies en Manwë no vuelve a claude.ai.

## Fase 6. Agentes y tareas programadas

**6.1 Crear un agente**

En el menú, *Agentes y tareas*, *Nuevo agente*:

| Campo | Significado |
|---|---|
| Instrucciones | A qué se dedica y cómo entrega el trabajo |
| Proyecto | De dónde toma documentos y carpeta |
| Modelo | El de *Ajustes* u otro solo para él |
| Cuando actúa | *Actúa solo, y pregunta lo delicado*, o *Pregunta antes de cada acción* |
| Límite por tarea y al mes | Dólares. `0` lo deja sin límite propio; el límite general vale siempre |

**6.2 Probarlo a mano**

Pulsa *Nueva tarea*, elige el agente, escribe qué debe hacer, desmarca su casilla al guardarla y pulsa *Hacer ahora*. Resultado esperado: se abre su conversación, y la tarjeta del agente suma el gasto.

> **STOP & VERIFY:** pulsa *Ver resultado* y revisa el trabajo y el costo antes de volver a marcar la casilla de la tarea.

**6.3 Horario**

| Situación | Qué pasa |
|---|---|
| Manwë abierto | La tarea se hace a su hora en una pestaña aparte |
| Manwë cerrado o equipo apagado | Se hace una sola vez al abrirlo, aunque se hayan pasado varias |
| Equipo suspendido | Se hace al despertar |
| Algo delicado | Espera tu respuesta y te avisa |
| Agente en su límite del mes | Se detiene y lo dice |

Para que trabaje sin abrirlo tú, en Windows y macOS activa *Abrir Manwë al encender el equipo*.

**6.4 Ver el estado desde la terminal**

```powershell
$Data = if ($IsWindows) { Join-Path $env:APPDATA 'Manwe' } elseif ($IsMacOS) { Join-Path $HOME 'Library/Application Support/Manwe' } else { Join-Path $HOME '.config/Manwe' }
Get-Content (Join-Path $Data 'tasks.json') -Raw | ConvertFrom-Json | Select-Object name, on, every, time, @{ n = 'next'; e = { if ($_.next) { [DateTimeOffset]::FromUnixTimeMilliseconds($_.next).LocalDateTime } } }
Get-Content (Join-Path $Data 'money.json') -Raw
```

Resultado esperado: cada tarea con su próxima hora, y el gasto del mes:

```json
{ "month": "2026-12", "usd": 0.42, "days": { "30": 0.42 }, "projects": {}, "agents": { "5f1c…": 0.18 } }
```

Solo léelos. Cambiarlos con Manwë abierto no tiene efecto.

## Fase 7. Llamadas

1. Abre la llamada en una pestaña y pulsa **Llamada** (`Ctrl+Shift+L`).
2. La primera vez, descarga el reconocimiento de voz (154 MB).
3. Elige el idioma, si oye tu micrófono y si Claude ve la imagen.

> **STOP & VERIFY:** avisa a los demás de que usas un asistente que transcribe, y confirma que nadie se opone, antes de empezar a escuchar.

Resultado esperado: el botón rojo, y las frases unos segundos después de decirse. *Ayúdame ahora* pide una idea al momento. Pulsa *Terminar* y luego *Hacer minuta*, que puedes guardar en un proyecto. Usa audífonos para que tu micrófono no repita a los demás.

En macOS y Linux solo oye la llamada si está en una pestaña de Manwë. En Windows también oye otras aplicaciones.

## Fase 8. Publicidad y sitios que fallan

1. Si una página falla, pulsa el escudo de la barra y pausa el bloqueo en ese sitio.
2. Si pasan anuncios, en *Ajustes*, *Listas de bloqueo*, renuévalas.

> **STOP & VERIFY:** si al pausar el bloqueo la página sigue fallando, la causa es otra: vuelve a activarlo.

Netflix, Disney+ y otros con video protegido no funcionan. Google puede rechazar el inicio de sesión; en ese caso usa esa cuenta en otro navegador.

## Fase 9. Respaldar y borrar tus datos

**9.1 Respaldar** (cierra Manwë primero)

```powershell
$Backup = Join-Path $HOME "manwe-respaldo-$(Get-Date -Format yyyyMMdd).zip"
$Items  = 'settings.json', 'agents.json', 'tasks.json', 'bookmarks.json', 'projects', 'chats' | ForEach-Object { Join-Path $Data $_ } | Where-Object { Test-Path $_ }
Compress-Archive -Path $Items -DestinationPath $Backup
Get-Item $Backup | Select-Object FullName, Length
```

`$Data` viene de 6.4. La clave de la API no se incluye. Resultado esperado: un ZIP con tamaño mayor que cero. Guárdalo en un lugar privado, porque tiene tus conversaciones sin cifrar.

**9.2 Borrar**

El historial, las cookies y los permisos se borran en *Ajustes*, y *Quitar la clave* borra la clave. Para borrar todo:

```powershell
Remove-Item -Path $Data -Recurse -WhatIf
```

`-WhatIf` solo muestra lo que borraría. Resultado esperado: una línea `What if:` con la carpeta de Manwe.

> **STOP & VERIFY:** confirma que la ruta termina en `Manwe` y que el respaldo de 9.1 abre. Este paso no se puede deshacer.

```powershell
Remove-Item -Path $Data -Recurse -Confirm
```

`-Confirm` pregunta antes de borrar.

## Fase 10. Preparar y comprobar el código

**10.1 Preparar**

```powershell
git clone https://github.com/isramorante-balrog/manwe-browser.git
Set-Location manwe-browser
node --version
npm ci
```

Resultado esperado: `v24` o posterior, y `npm ci` sin errores.

**10.2 Comprobar**

```powershell
npm run check
$LASTEXITCODE
npm run build
npm run test:e2e     # en Linux sin pantalla: xvfb-run -a npm run test:e2e
$LASTEXITCODE
npm run test:claude  # contra un servicio simulado: no gasta
$LASTEXITCODE
```

Resultado esperado: 13 pruebas aprobadas, `Browser: 14 passed`, `Claude: 18 passed`, y `0` las tres veces.

**10.3 Comprobar una llamada**

```powershell
node scripts/speech-model.mjs speech
$env:MANWE_SPEECH = (Resolve-Path speech).Path
$env:MANWE_VOICE  = Join-Path $env:MANWE_SPEECH 'en.wav'
npm run test:call
```

`MANWE_SPEECH` es la carpeta del modelo y `MANWE_VOICE` una grabación en inglés. Resultado esperado: `Call: 6 passed`.

> **STOP & VERIFY:** confirma que no hay ninguna línea `FAILED` antes de empaquetar.

**10.4 Empaquetar en tu equipo**

```powershell
npm run dist
npm run test:packaged -- (Get-Item 'release/win-unpacked/Manwe.exe').FullName
```

`npm run dist` usa `--publish never`, así que nunca sube nada. En Linux el programa es `release/linux-unpacked/manwe-browser`, y en macOS `release/mac-arm64/Manwe.app/Contents/MacOS/Manwe`. Resultado esperado: `Packaged: 5 passed`, o 4 sin `MANWE_SPEECH`.

**10.5 Ensayo en los tres sistemas**

```powershell
$Repo = 'isramorante-balrog/manwe-browser'
gh workflow run release.yml --repo $Repo --ref main
Start-Sleep -Seconds 10
$RunId = gh run list --repo $Repo --workflow release.yml --limit 1 --json databaseId --jq '.[0].databaseId'
gh run watch $RunId --repo $Repo --exit-status
```

| Parámetro | Significado |
|---|---|
| `--ref` | Rama que se construye. Desde una rama se construye y prueba, pero no se publica |
| `--workflow`, `--limit` | Localizan la ejecución que acabas de lanzar |
| `--exit-status` | Devuelve error si la ejecución falla |

Resultado esperado: `windows`, `linux` y `macos` en verde, y los dos `publish` omitidos.

## Fase 11. Publicar una versión

**11.1 Notas y número de versión**

La 1.0.1 ya tiene los suyos. Para otra, agrega a `CHANGELOG.md` una sección `## 1.0.2`, de donde salen las notas, y compruébala con `node scripts/release-notes.mjs 1.0.2`.

```powershell
$Version = '1.0.2'
npm version $Version --no-git-tag-version
git add package.json package-lock.json CHANGELOG.md
git commit -m "Version $Version"
git push origin main
```

`--no-git-tag-version` cambia los archivos sin crear la etiqueta, para que publicar siga siendo un paso aparte.

> **STOP & VERIFY:** confirma que *CI* está en verde en ese commit (`gh run list --repo $Repo --limit 3`) y que `$Version` coincide con `package.json`.

**11.2 Publicar**

```powershell
git tag "v$Version"
git push origin "v$Version"
```

También desde la web: *Releases*, *Draft a new release*, escribe la etiqueta y pulsa *Publish release*. GitHub construye, prueba y adjunta los instaladores. Windows y Linux no esperan a macOS. Si GitHub cancela macOS por falta de máquina, relánzalo con `gh run rerun $RunId --failed --repo $Repo`, o adjunta los de un ensayo (10.5) del mismo commit:

```powershell
gh workflow run attach.yml --repo $Repo -f tag="v$Version" -f run=$RunId
```

`tag` es la versión publicada y `run` el número del ensayo.

**11.3 Verificar**

```powershell
gh release view "v$Version" --repo $Repo --json tagName,isDraft,assets --jq '{tag:.tagName, draft:.isDraft, files:[.assets[].name]}'
```

Resultado esperado, con siete instaladores y la lista de huellas:

```json
{
  "tag": "v1.0.1",
  "draft": false,
  "files": [
    "Manwe-1.0.1-linux-amd64.deb",
    "Manwe-1.0.1-linux-x86_64.AppImage",
    "Manwe-1.0.1-mac-arm64.dmg",
    "Manwe-1.0.1-mac-x64.dmg",
    "Manwe-1.0.1-win-arm64.exe",
    "Manwe-1.0.1-win-x64.exe",
    "Manwe-1.0.1-win-x64.zip",
    "SHA256SUMS.txt"
  ]
}
```

## Fase 12. Retirar una versión

Primero ocúltala, que se puede deshacer:

```powershell
gh release edit "v$Version" --repo $Repo --draft=true
```

`--draft=true` la quita de la vista pública sin borrar nada; `--draft=false` la devuelve.

> **STOP & VERIFY:** confirma con `gh release view "v$Version" --repo $Repo` que es la versión correcta y que tienes copia de sus archivos. Lo que sigue no se puede deshacer.

```powershell
gh release delete "v$Version" --repo $Repo --cleanup-tag
```

`--cleanup-tag` borra también la etiqueta. El comando pide confirmación; no agregues `--yes`.

## Mapa de módulos

| Módulo | Función | Cómo comprobarlo |
|---|---|---|
| `src/main/tabs.ts`, `permissions.ts`, `downloads.ts` | Pestañas, permisos y descargas | `npm run test:e2e` |
| `src/main/adblock.ts` | Publicidad y rastreadores | `npm run test:e2e`; con las listas reales: `npm run test:packaged` |
| `src/main/claude/agent.ts`, `driver.ts`, `keys.ts` | Claude y el control del navegador | `npm run test:claude` |
| `src/main/claude/price.ts` | Precios y límites | `npx vitest run test/unit/claude.test.ts` |
| `src/main/claude/projects.ts`, `folder.ts` | Proyectos, exportación de claude.ai y carpeta | `npx vitest run test/unit/claude.test.ts` |
| `src/main/schedule.ts`, `src/shared/when.ts` | Agentes y tareas con horario | `npx vitest run test/unit/shared.test.ts` y `npm run test:claude` |
| `src/main/call.ts`, `speech.ts`, `native/speech.ts` | Llamadas y reconocimiento de voz | `npm run test:call` |
| `src/shared/risk.ts` | Qué acciones se preguntan siempre | `npx vitest run test/unit/shared.test.ts` |
| `src/main/updates.ts` | Aviso de versiones nuevas | `npm run test:e2e` |
| `electron-builder.yml` | Instaladores | `npm run test:packaged` |
