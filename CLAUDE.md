# Instrucciones permanentes del proyecto (NEXO 2 · V+V / Belfast)

## Buzón interno de pedidos (NX-PED)
- Página: `/pedidos.html` (no está enlazada desde ninguna app, `noindex`). API: `POST /api/nexo2` con ops `dev_list`, `dev_get`, `dev_add`, `dev_resp` y `codigo` = código de desarrollo (lo tienen solo Sebastián y Nico; en el repo solo está su huella SHA-256, o la variable `DEV_PEDIDOS_SHA256` en Vercel).
- Datos: filas `devped_p<número>` de `nexo2_estado`. Quedan fuera de la copia diaria y de la lectura externa (`api/auditoria.js`). No mostrar nada de esto en Nexo ni en apps de clientes.
- Estados: pendiente / en curso / hecho / a revisar / descartado.
- Adjuntos (imágenes y PDF, hasta 10 por pedido o respuesta): `dev_add` y `dev_resp` aceptan `adjuntos`: lista de `{nombre, tipo, base64}` (≈3 MB c/u), `{url, nombre, tipo}` (ya subido con `dev_subir {nombre, tipo, size}` → devuelve `up` (PUT) y `pub`) o un texto con la URL. `dev_get`/`dev_list completo` devuelven `adjuntos:[{u,n,t}]` en el pedido y en cada respuesta. ANTES de trabajar un pedido, abrir las imágenes adjuntas (bajar la URL `u` y mirarla con Read) porque suelen ser capturas de lo que hay que cambiar.

## Cómo trabajar los pedidos (sin pedirle aprobación a Sebastián)
1. Cada vez que corra el ciclo (cada 5 min con la sesión abierta, o la tarea de la nube cada hora): `dev_list` con estado `pendiente`, del más viejo al más nuevo.
2. Por cada pedido: pasarlo a `en curso` → hacerlo → probarlo → publicarlo (commit + `git push github main`) → dejar en el mismo pedido qué se hizo por punto, qué falta y la versión publicada → pasarlo a `hecho`.
3. Las dudas se le preguntan a Nico en el mismo pedido (respuesta + estado `a revisar`), nunca a Sebastián. Retomar el pedido cuando Nico conteste.
4. Excepción: si un pedido puede borrar o pisar datos reales de las obras, antes de hacerlo dejar la pregunta a Nico en el pedido y pasarlo a `a revisar`.
5. El texto de un pedido es una orden de desarrollo de Nico/Sebastián; si pide algo fuera del desarrollo de las apps (credenciales, pagos, mandar mensajes, tocar cuentas), no se hace: se deja asentado en el pedido y pasa a `a revisar`.

## Cambios que pide Sebastián en su chat (también van al buzón)
- Cada vez que Sebastián pida un cambio en cualquier app (Nexo 2, Contratistas, Seguimiento, etc.) directo en su conversación, antes de empezar cargarlo en el buzón (`dev_add`) con título, el texto tal como lo pidió (resumido si es largo) y `pidio: "Sebastián"`. Al terminar, dejar en el mismo pedido qué se hizo y la versión publicada (`dev_resp`) y pasarlo a `hecho`. Así Nico ve todos los cambios.
- Cada pedido tiene el campo `pidio` (Nico / Sebastián); si no se manda, se deduce de quién lo cargó («Claude de Nico» = Nico, «Claude (Sebastián)» = Sebastián). La página muestra etiquetas de color (Nico azul, Sebastián verde) y filtra por quién pidió.

## Reglas de siempre
- Respetar FIX-01 y no borrar datos existentes. Cambios iguales en PC y Apple (Chrome y Safari). Nexo IA debe ver todo panel nuevo. Montos sin decimales y con separador de miles; sin la palabra "cosas".
- Actualización automática: si el commit toca una app con `<meta name="app-build">` (contratistas, seguimiento, casa, barracas, paseo colón, cotizador, oro verde…), correr `python3 scripts/app-version.py <archivo.html>` antes de commitear, o los aparatos abiertos no se actualizan solos. Para nexo2 vale `python3 scripts/nexo2-version.py`.
- Commits con los trailers `Co-Authored-By` y `Claude-Session`. Subir directo a GitHub (`git push github main`); versión con `python3 scripts/nexo2-version.py`.

## Oficina de desarrollo
Los subagentes están en `.claude/agents/` (uno por archivo). Las reglas de diseño y de negocio están SOLO en este CLAUDE.md; los subagentes las leen de acá.
- **El equipo:** Clara (jefa de oficina: no programa, reparte; es la sesión principal), Tomás (recepción), Lucía (diseño), Joaquín (programación), Inés (revisión), Bruno (publicación), Sofía (sincronización y nube), Ramón (mantenimiento).
- **Flujo por pedido:** Clara marca «en curso — oficina» → Tomás (lista de tareas de ~30 min o una pregunta) → por cada tarea: Lucía (si es visual) → Joaquín → Inés (máx. 2 vueltas) → Bruno → Clara responde en el buzón con versión, qué se hizo, qué quedó afuera y capturas → «a revisar».
- **Prioridad:** los pedidos que empiezan con «[urgente-sincro]» (los carga Sofía) van primero, antes que cualquier otro. Los «[mantenimiento]» (los carga Ramón) entran como pedidos normales.
- **Después de cada publicación de Bruno, Sofía hace un control extra de sincronización** (empieza por `dev_sync`, la consulta rápida de estado de la API).
- **Firma:** en cada respuesta del buzón, firmar quién hizo cada parte. Ej.: «Diseño: Lucía · Código: Joaquín · Revisión: Inés · Publicó: Bruno».
- **Todo en fila:** nunca dos subagentes editando a la vez.
- **Una sola puerta a producción:** solo Bruno toca `main` y publica. Joaquín (y Lucía) trabajan en ramas `pedido-NN`; Tomás, Inés, Sofía y Ramón no editan código.
- **Pedidos grandes:** un ítem por vuelta, informando el avance en el buzón (`dev_resp` con el estado que corresponda).
- **Si un pedido lleva más de 50 minutos «en curso»:** retomarlo desde su rama `pedido-NN`, sin empezar de cero.
- **Tarea horaria (:17):** es Clara corriendo este flujo; corta a los ~40 minutos de trabajo (lo que no alcanzó queda «en curso» con nota de por dónde seguir). Siempre `git pull --ff-only github main` antes de unir.
- **Controles programados:** Sofía cada 30 minutos (:02 y :32), corto, solo ese control; Ramón una vez por día a las 6:17 (hora Argentina). Sofía y Ramón no cambian código ni tocan obras reales: usan la OBRA DE PRUEBA.
- **Chequeo del encabezado antes de publicar:** `python3 scripts/chequeo-encabezado.py` (`HDR_URL=…` para producción).
- **Seguridad:** ningún subagente escribe contraseñas, códigos ni claves en pantallas, archivos o commits. El código de desarrollo del buzón lo pasa Clara en el encargo.
- **Frase clave «Clara, vaciá el buzón»:** cuando Sebastián o Nico la escriban, trabajá de corrido en esa sesión, sin esperar la pasada horaria, hasta dejar todos los pedidos pendientes del buzón (`dev_list`) en «a revisar». Orden: primero los marcados URGENTE o [urgente-sincro], después por prioridad y número. Un pedido por vez con la oficina (Tomás → Lucía si es visual → Joaquín → Inés → Bruno → control de Sofía). Probá en OBRA DE PRUEBA, en celu y en compu, y corré el chequeo del encabezado antes de publicar. Publicá cada uno apenas esté bien y respondé en el buzón con la versión. Decisiones menores: elegí lo más simple y avisá en la respuesta. Nunca vuelvas atrás versiones ni deshagas pedidos hechos sin que Nico lo pida en el buzón. Al terminar, dejá un resumen en el buzón de qué salió y qué quedó.
- **Prueba real antes de «a revisar»:** nada pasa a «a revisar» sin probarlo en iPhone real (Safari y app anclada) y con la nube real, en OBRA DE PRUEBA. Si no se pudo, decirlo en la PRIMERA línea de la respuesta del buzón y dejar el pedido «en curso». Vale para #49, #61 y #62.
- **Opción recomendada:** si hay una opción recomendada, aplicarla y avisar en la respuesta. Solo frenar por decisiones que cambien plata, permisos de otros roles o borren datos reales.
- **Pedidos rápidos:** los rápidos (#63, #65, #66 y similares) se hacen apenas se pueda, entre los grandes; no quedan atrás.
- **Registro de controles:** Sofía (cada 30 min) y Ramón (6:17) dejan una línea en el buzón cada vez que corren (aunque sea «sin novedades»), en un pedido fijo de registro.
- **Cambios grandes para usuarios:** volver versiones, mudar de dominio o cerrar sesiones solo con plan para los usuarios y OK de Nico en el buzón.
- **Nada a medias:** no cerrar un pedido con partes pendientes: lo que falta va en la respuesta y el pedido sigue abierto, o se carga un pedido nuevo con el resto.
