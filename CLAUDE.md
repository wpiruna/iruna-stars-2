# Waterpolo Iruña Stars II

Segunda parte del juego arcade de waterpolo del Waterpolo Iruña 98 02: la misma lógica que el I, vista desde la grada
(como un juego de fútbol) y con más jugabilidad. 2D, para móvil y PC.
**`docs/GDD.md` es la base del diseño** (la del I) y **`docs/GDD-II.md` lo que cambia en el II**: si chocan, manda el II.
Léelos antes de tocar jugabilidad.

Se trabaja por fases (GDD-II §2). Cada fase termina jugable, publicada y con su lista de pruebas en
`docs/PRUEBAS/En.md`. **No se empieza la fase siguiente sin el visto bueno de Julián.**
Fases del plan: **todas hechas** (E6 aprobada el 25-12-2026: «está súper chulo, funciona muy bien»). En curso, pedida por Julián ese
mismo día: **sonido profesional** (público, aplausos, gritos, árbitro y música); lo escuchó y lo aprobó («me gusta cómo está»).
La Copa está con equipos inventados: Julián está reuniendo escudos y nombres de los de verdad y luego se cambian en la hoja. E3 y E4
aprobadas el 25-12-2026; E1 y E2, el 24-12-2026 («va fluido y está bien»); E0, el 23-12-2026: eligió el aspecto **cómic** y lee bien los
números.

Publicado en <https://wpiruna.github.io/iruna-stars-2/> desde el repositorio público `wpiruna/iruna-stars-2`.
Cada push a `main` convierte los datos, pasa los tests, compila y publica (`.github/workflows/publicar.yml`).
El I (`wpiruna/iruna-stars`, carpeta «WIS - Waterpolo Iruña Stars») se queda como está: **no se toca**.

## Comandos

En el ordenador de Julián no hay `npm`: `node --run <guion>` hace lo mismo (Node 22). Con parámetros:
`node --run sim -- partidos=60`.

| Comando | Qué hace |
|---|---|
| `node --run dev` | Convierte los datos y arranca Vite (recarga al cambiar código o JSON). |
| `node --run datos` | Hoja + `assets/` → JSON de `data/`, imágenes optimizadas, iconos e `INFORME_DATOS.md`. |
| `node --run rivales -- --regenerar <id>` | Rehace la plantilla guardada de un rival (`--todos` para todas). |
| `node --run test` | Vitest (minuto y medio). |
| `node --run sim -- partidos=60` | Partidos IA contra IA sin pantalla: comprueba que terminan y da el equilibrio (goles, tiros, pérdidas, tiempo por fase, faltas, exclusiones, penaltis, tarjetas y cifras por árbitro; `arbitro=<id>` fija uno; `nuestro=1` juega nuestro equipo contra cada rival). |
| `node_modules/.bin/tsx tools/sim/ataque.ts 400 boya` | Cuánto vale cada forma de atacar para quien juega (gol, tapón, pérdida), con un guion que hace siempre lo mismo; el segundo dato filtra por nombre. |
| `node_modules/.bin/tsx tools/sim/defensa.ts 300 formas` | Lo mismo para quien defiende (robar a tiempo, machacar, ayuda, por delante…); `estilos` y `tacticas` comparan rivales y tácticas. |
| `node_modules/.bin/tsx tools/sim/caracter.ts 12 estilos` | Partidos enteros entre equipos iguales y de distinto estilo (o `tacticas`): ninguno debe ser mejor que los demás. |
| `node --run typecheck` | `tsc --noEmit`. |
| `node --run build` | datos → tipos → web (`dist/`) → HTML único (`dist/waterpolo.html`) → control de peso. |
| `node --run preview` | Sirve `dist/` en `http://localhost:4173/iruna-stars-2/`. |
| `node --run sonido` | Vuelve a montar el banco de sonidos y las músicas (necesita las grabaciones originales; ver `tools/sonido/LEEME.md`). |
| `node --run atletas` | Vuelve a dibujar a los jugadores y a la gente del borde (dos o tres minutos; ver `tools/atletas/LEEME.md`). Solo si cambian gestos o cuerpos. |

Depuración: `F3` o `º`, `?debug=1` en la dirección, o cinco toques sobre la línea de versión del menú.
`?pantalla=datos&pestana=equipo` abre una pantalla directamente (`laboratorio`, `penaltis&rival=<id>`,
`ataque&rival=<id>&escenario=completo|entradas|boya|contra2x1|contra3x2|superioridad|inferioridad`,
`partido&rival=<id>&arbitro=<id>&minutos=1`, `leccion&leccion=<id>`, `tanda`, `entrenamiento`, `amistoso`, `ajustes`…).
En un partido, la capa de depuración tiene la fila *Árbitro* (excluir rival o nuestro, penalti a favor o en contra) y la fila
*Energía* (cansar a los nuestros o al rival) para probar sin esperar.

Al parar servidores de prueba no usar `pkill -f` con un patrón que también aparezca en la misma orden: se mata a sí
misma. Mejor `kill` con el número de proceso.

**Probar en el navegador sin pantalla:** `tools/navegador/cdp.mjs` con `google-chrome --headless=new --no-sandbox
--use-angle=swiftshader --enable-unsafe-swiftshader --remote-debugging-port=9337 --user-data-dir=<carpeta temporal>` y
`node --experimental-websocket tools/navegador/cdp.mjs 9337 <url> <pasos.json>` (pasos: size, mobile, wait, down/up de
teclas, shot, eval). Sin tarjeta gráfica va a 2–3 fps, así que en `node --run dev` existe `window.__prueba` (no llega a la
versión publicada): `congelar()` para el reloj, `avanzar(segundos)` juega y pinta un solo fotograma al final, `sesion` y
`fondo` dan lo que se está jugando. El service worker de la versión publicada cachea la anterior: saltárselo.

Escribir en la hoja de Julián: `python3 -I tools/datos/escribir-hoja.py datos/plantilla.ods valores.json copia.ods`
cambia solo las celdas pedidas (barras 1–10, *Rasgo* y los cinco rasgos físicos de la pestaña Jugadores, por dorsal) y
conserva estilos y desplegables (las columnas de rasgos las crea la primera vez); comprobar la copia con el lector del juego (`tools/datos/leer-hoja.ts`) antes de sustituir la hoja, y
mirar que no exista `datos/.~lock.plantilla.ods#` (la tiene abierta). La hoja del II es una copia de la del I: desde
el II, la buena es esta.

## Estructura

```
docs/GDD.md  GDD-II.md  diseño (no se edita sin consultar)     docs/PRUEBAS/   pruebas manuales por fase (E1…; F0–F5 son del I)
datos/plantilla.ods    la hoja de Julián (.ods o .xlsx)        assets/         sus imágenes originales
data/reglas.json  formaciones.json  jugadas.json  tuning.json  gente.json  provisional/  textos/   archivos del proyecto (gente: cómo son Miriam y Emilio)
data/generado/rivales/ plantillas de rivales, congeladas y versionadas
data/*.json, data/generado/{club,estado,reglas.ajustes}.json, data/generado/img/   GENERADOS, fuera de git
tools/datos/           conversor: leer-hoja → convertir → fusionar → informe (pipeline.ts los encadena)
tools/atletas/         taller de los dibujos: rig.js (esqueleto e IK), gestos.js (poses en el agua), personas.js (gente del borde),
                       hornear.js/.mjs (láminas)
tools/rivales/  tools/imagenes/  tools/build/  tools/navegador/
fuentes-3d/  herramientas/  muestras/   cuerpo CC0, three.js y muestras de la E0: solo en este ordenador, fuera de git
src/core/              bucle de paso fijo 60 Hz, RNG con semilla, bus de eventos, curvas
src/data/              schema.ts (zod, claves en castellano) → model.ts (tipos en inglés) → load.ts
src/sim/field.ts        geometría y coordenadas (x a lo largo, y hacia la grada, z altura)
src/sim/view.ts         ViewLens: cómo se ve la piscina en pantalla (del pad a la piscina y al revés); flatLens sin cámara
src/sim/shooting/ duel/ attack/ match/ rules/ referee/    la simulación, la del I más lo de la E3:
  attack/fakes.ts        amagos: quién pica y cómo se gastan (puro)   attack/styles.ts  qué tiro sale según quién y desde dónde (puro)
  match/centre.ts        duelo del boya por lados: empujar, girar, aguantar, y cómo le marcan (`CentreDuel`, `Stance`)
  match/defence.ts       tácticas → plan de defensa, y lo que aprende de lo que se repite (`planFor`, `Scout`; puro)
  match/plays.ts         jugadas preparadas de los rivales: cuál se canta y qué paso toca (puro); `brain.ts` las ejecuta
  attack/drill.ts        el entrenamiento: una fachada del partido con `MatchSetup.training` (sin árbitro, una y otra vez)
src/input/             mando virtual (teclado, mando, táctil) y reconocedor de gestos
src/render/camera.ts    cámara con perspectiva real (28°): en la grada (28 m) o detrás del lanzador (`yaw` ±90°, 15 m); implementa
                       ViewLens; fit()/fitFrom() encuadran un rectángulo; padInPool() gira el pad con ella
src/render/director.ts  todos los planos (ataque, contra, piscina entera, portería, tiro claro, detrás del lanzador, repetición)
src/render/arena.ts     piscina, borde, vallas y grada por los cuatro lados en un solo shader (un rayo por píxel)
src/render/deck.ts      la gente del borde: árbitro, Miriam, técnico rival, banquillos con Emilio al lado, y relojes; `DeckMind` decide (puro, con tests)
src/render/anim.ts      qué gesto, dibujo y dirección toca a cada uno (puro, con tests); atlas.ts carga las láminas
src/render/swimmer.ts   el muñeco (piel, barba, gorro, número, reflejo) y el balón; goals.ts porterías y redes (lines.ts)
src/render/party.ts     celebraciones: escenas puras, quién está dónde y qué suena en cada instante (con tests)
src/render/effects.ts   espuma, estelas, gotas y rótulos ¡PAM! ¡ZAS!; playview.ts lo junta y dibuja la información del agua
src/render/duelsource.ts la tanda y el laboratorio como si fueran una jugada; backdrop.ts el partido de detrás de los menús
src/render/intro/       portada: timeline.ts (tiempos, reparto, sonidos), scene.ts (la jugada, con muñecos de verdad y sus cámaras),
                       intro.ts (rótulos y cromos), art.ts (logo, cromo, cortinilla); src/app/intro.ts la monta y le pone sonido
src/render/atlas/       GENERADO por `atletas`, versionado: 4 láminas, sus medidas y el retrato de Miriam
src/app/session.ts     interfaz común de lo que se juega; play.ts (tanda y laboratorio), attack.ts (entrenamiento),
                       match.ts (partido y laboratorios de contraataque; banquillo y Miriam), replay.ts (repetición),
                       squad.ts (convocatoria), tutorial.ts y lessons.ts (Aprende a jugar),
                       cup.ts (la Copa como datos: sorteo, cuadro, cruces simulados, árbitros; pura) y report.ts (informe del rival; puro),
                       matchlog.ts (quién hizo qué, mejor y momentos), records.ts (carreras, récords, rivalidades), epilogue.ts
                       (cómo se cuenta) y special.ts (nombre del tiro especial); todo puro
src/audio/sfx.ts       mezcla, ambiente, reacciones de la grada y efectos, con el banco de sonidos (banco.mp3 + banco.json, de tools/sonido);
                       music.ts las músicas por pantalla; app/ambience.ts cuánto nadan
src/persist/  src/ui/ (Preact)  src/debug/
```

## Convenciones

- **Código en inglés; todo lo que ve Julián en castellano** (pantallas, informe, avisos, pestañas, commits).
- Los JSON de datos llevan claves en castellano (GDD §18.3). `src/data/model.ts` es el único sitio donde
  se traducen al modelo en inglés.
- Flujo en un solo sentido: `input → sim → eventos → presentación`. La simulación no conoce Pixi ni el DOM
  y tiene que poder ejecutarse en Node (tests y partidos sin pantalla).
- Simulación a paso fijo de 60 Hz con render interpolado. Todo azar pasa por `src/core/rng.ts`.
- Constantes de juego en `data/tuning.json`; reglamento en `data/reglas.json`. Nada de eso en el código.
- Los datos nunca rompen el juego: valor erróneo → valor por defecto + aviso "Pestaña, fila N: …".
- Rendimiento: un solo shader para todo el escenario, jugadores precocinados, sin filtros sobre contenedores,
  sin reservas de memoria por fotograma. El build falla si se supera el presupuesto de peso.
- TypeScript estricto con `noUncheckedIndexedAccess`. Tests junto a cada pieza pura.
- Partido en PixiJS 8 (WebGL 2); pantallas de menú en DOM con Preact y `rem` (1 rem = 16 px lógicos de 720).

## Reglas [FIJO] (no se cambian sin consultar a Julián)

1. Nombre: **Waterpolo Iruña Stars II**; nombre corto **Iruña Stars II**; equipo **Waterpolo Iruña 98 02**.
2. Prioridades, por orden: divertido de controlar → fácil de entender → que se reconozca como waterpolo →
   profundidad → reglamento.
3. La IA controla la estructura; el jugador toma las decisiones. No se conducen nadadores en ataque posicional.
4. Un build, dos salidas: web instalable en GitHub Pages y `waterpolo.html` autocontenido.
5. Móvil en horizontal como objetivo; también teclado y mando. En vertical, "gira el móvil".
6. Solo pad + HABILIDAD + TIRO (+ pausa). Sin más botones permanentes.
7. Gramática de controles: toque = elegir, mantener = nadar o previsualizar, HABILIDAD = acción especial,
   TIRO = lanzar o entrar al contacto.
8. Selector de receptor inteligente: el pad nunca pasa a quien no esperas.
9. El número del gorro identifica al jugador: blanco con número azul, azul con número blanco, rojo el portero.
10. Árbitro coherente: se puede aprender cómo pita; cada sanción lleva su motivo y el silbato.
11. La hoja de cálculo es la fuente de los datos. Los JSON generados no se editan a mano.
12. El juego funciona completo sin datos reales: paquete provisional y sustitución progresiva.
13. Nada de material de SNK ni de otros juegos. Todo original o con licencia libre.

## Decisiones del II

- Julián (23-12-2026): Copa y personalidad (F6 y F7 del I) solo en el II; aspecto **cómic**; muñecos con rasgos de cada
  compañero (los marcará con botones en E2; las fotos, solo en cromos y rótulos); mejoras en amagos y tiros, defensa, duelo
  del boya y rivales con tácticas; mismos controles.
- **La lógica es la del I**: con la misma semilla, `sim` da las mismas cifras en los dos juegos (comprobado con 60 partidos).
  En E1 la simulación solo cambió `tilt` por `lens` (`ViewLens`), que lleva el mando a la cámara. Si algo de E3 o E4 cambia
  las cifras, que sea a propósito y dentro del equilibrio de abajo.
- Selector de pase desde la grada: la piscina se ve achatada, así que el error de ángulo es **el peor de los dos**, en la
  piscina y en la pantalla (`offAim` en `passing.ts`; igual al cambiar de defensor). Solo con el de pantalla, → desde el
  lateral izquierdo iba al boya en vez de al extremo. `tests/unit/camara.test.ts` fija las jugadas de siempre.
- Los jugadores se dibujan a 1,5 veces su tamaño (`BODY`), el balón y las porterías se levantan 1,3 (`LIFT`) y las láminas
  están dibujadas para 28° (`PITCH`): cambiar uno obliga a mirar los otros.
- Zurdos y medio juego de direcciones son el espejo del dibujo; por eso el foco del taller está casi centrado.
- Rasgos físicos (E2): Julián los marca en una página privada con botones (https://claude.ai/artifact/3J76G3sAhbkHoo3THa4odP,
  colección `rasgos`, documentos `jugador-NN` y `emilio`); de ahí a la hoja con `escribir-hoja.py` (columnas Barba, Color de
  barba, Piel, Complexión y Altura) y los de Emilio a `data/gente.json`. **Nunca deducirlos de las fotos**: lo que no esté marcado
  sale con el aspecto neutro. Los rivales, inventados, los sacan de su mote (`inventLooks`). Los valores de la página y los de
  `looksFrom` son los mismos: si se cambia uno, el otro también.
- Quien tapa al jugador que manejas se vuelve transparente. La mira de tiro solo sale si tiras tú; la barra del rival se ve
  en juego (sirve para bloquear a tiempo), pero no en los penaltis.
- Penaltis: el cuerpo del lanzador gira hacia el palo en el que piensa (`tell`): es la pista para el portero.
- Penaltis y tanda **desde detrás del lanzador** (E2): los palos son ← y →, ↑ es a bote y ↓ vaselina. La simulación sigue
  hablando en ejes de la piscina: la sesión gira el pad con `camera.padInPool` antes de dárselo. El laboratorio se queda en la
  grada, que es desde donde se tira en un partido. La cámara nunca gira a la vista: cambia de sitio por corte.
- Repetición de gol desde dos sitios: la grada y detrás de quien tira (`repeticion` en `tuning.json`). La velocidad ya no va
  multiplicada dos veces como en el I: 0,32 es de verdad un tercio.
- Marcador arriba a la **izquierda**, como en la tele: el borde del fondo es del árbitro, los técnicos y los banquillos, que
  van a tamaño natural (`PEOPLE`), no agrandados como los jugadores, para caber ahí. Acercar el plano del ataque los corta.
- La gente del borde solo mira el partido (estado y eventos): si algo la hace fallar, el juego no lo nota. Miriam va siempre a
  la izquierda del técnico rival, y los dos suben y bajan con la jugada, así nunca se cruzan.
- Portada (E2): la del I (logo, sprint, «LOS STARS», gol del goleador de turno y Emilio; misma música y mismos tiempos) jugada
  con los muñecos, las cámaras y el borde del II. Cada cromo cae encima de su muñeco. Detrás de los menús sigue el partido de la
  máquina contra sí misma.
- Pesos: HTML único ≤ 8 MB, JavaScript comprimido ≤ 400 KB, dibujos ≤ 4 láminas de 2048 px y ≤ 2,6 MB desde la E6 (942 dibujos; las cuatro láminas están llenas) (en la E1 eran 2 y
  1,5 MB; la tercera es la gente del borde y la cuarta, Miriam y los gestos del boya).
- **Miriam es la entrenadora** (Julián, 24-12-2026): piel clara, pelo oscuro con coleta, camiseta azul del equipo y shorts negros. Tiene
  cuerpo propio (`cuerpo-mujer` del mismo paquete CC0; la coleta la hace `rig.js`) y sus dibujos `entrenadora-*`. Sustituye a Emilio en
  el borde, los bocadillos, los tiempos muertos, el descanso y las lecciones; su cara es el retrato dibujado (`miriam.webp`), y si un día
  hay foto en `assets/entrenadora/`, la foto. Emilio sigue siendo el presidente: junto al banquillo y al final de la portada. En la hoja,
  las frases «Emilio cambio» y «Emilio tiempo muerto» las dice ella (también vale escribir «Miriam …»).

## Ataque nuevo (E3)

- Amago: `shot` pulsado + pulsación de `skill` → `fake`; soltar TIRO durante el amago o con HABILIDAD pulsada → `shotCancel` (se queda el
  balón). En el táctil, el pulgar que sostiene TIRO y se desliza a HABILIDAD pulsa las dos (`touch.ts`, `slide`). Durante el amago
  `charging.time` es negativo; luego la barra sigue desde `amago.recarga`. Un defensor que lleva una persona solo pica si ya había
  subido a tapar. En los penaltis no hay amagos.
- Lección de amagos (Julián: «nunca cuela en el tutorial con el defensor»): cada amago gasta el truco para todo el equipo y el
  reto anterior ya gastaba dos, así que al décimo intento colaba el 7 %. En las lecciones (`training.gullible`,
  `tutorial.amagoCreible`) no hay suerte ni desgaste: brazo arriba ≥ 0,3 s → el defensor pica siempre; menos → nadie, y el consejo
  dice por qué. Lo que enseña una lección no puede depender de una tirada. En partido y entrenamiento sigue gastándose.
- De primeras: `onTime` compara cuándo se pulsó TIRO con cuándo llegó el pase (`tiro.primeras`); solo cuenta si el tiro sale rápido.
- Los tipos de tiro no se eligen: salen de `styleOf` y solo multiplican velocidad, dispersión y sorpresa del modelo de siempre
  (`ShotBoost`). El portero y el modelo de tiro del I no se han tocado.
- Boya: `lean` es el lado al que se vence su defensor, en el eje que cruza la piscina (signo de y). Con el balón y sin girarse mira de
  espaldas a la portería. `sujeta` es lo que hace que ganar el sitio importe: en el I, pasarle y tocar TIRO ya era gol la mitad de las
  veces, luchase o no. Ahora, con igualdad de barras: sin luchar ≈ 35 %, ganando el sitio por el lado libre ≈ 43 %, girándose por el lado
  libre ≈ 55 % (`tools/sim/ataque.ts`).
- El boya solo juega de boya **en su sitio** (`atPost`, a menos de `boya.enElSitio` m de la portería): el ataque se da por montado antes de
  que llegue nadando, y mientras tanto es uno más. Mandarle pelear antes de que llegue da ✖.
- Mientras se elige el lado del empujón, el mando es del boya (contexto `post`) y al que tiene el balón no se la pueden robar.
- La IA también amaga, tira de primeras, manda a su boya a por el sitio y le hace aguantar (`partido.ia`: `amago`, `primeras`, `lucha`,
  `aguantar`, `boya`). Para que se marque más o menos lo mismo, `umbralTiro` pasó de 0,23 a 0,265. Medido con 106 partidos (y los mismos
  cruces en el I): 3,7 goles por equipo (3,4 en el I), 2,4 exclusiones, 33 % de gol en superioridad, 79 % de posesiones al estático, gana
  el de más nivel el 79 %. Con la E4, 120 partidos dan lo mismo: 3,6 goles, 2,3 exclusiones, 78 % al estático y 82 %.
- El entrenamiento es el partido con `training`: lo nuevo se programa una sola vez, en `Match`.
- Pasar a un compañero que entra: el ángulo cuenta al mejor de los dos, donde está o adonde va (`choosePass`). Antes, apuntarle a él
  se la daba al extremo.

## Defensa, tácticas y rivales (E4)

- `Match.defenceNow` atiende HABILIDAD en el instante de pulsar (acelerón, salto, robo con el balón a la vista); si no
  había nada que hacer a tiempo, soltarla es `skillTap` (robo a destiempo o leer el pase) y mantenerla `helpStart`…`helpEnd`
  (`aviso.mantener`). Los rivales enseñan el pase (`windup`) **solo si defiende una persona**: IA contra IA no cambia.
- `DefencePlan` (`planFor`) es lo único que lee el partido de una táctica; la **equilibrada es exactamente la defensa de antes** (hay test). El
  equipo de una persona no se adapta solo; el de la IA sí (`Scout`, con tope) y al final cambia de táctica (`momento`).
- Boya tapado por delante (`post` ≤ `pase.globo.desde`): el pase es un globo (`lob`) para los dos equipos; si llega, `CentreDuel.alone()`.
- Cuánto vale defender (`tools/sim/defensa.ts`, mismas barras, % de ataques montados del rival que acaban en gol): no hacer nada 28,
  machacar HABILIDAD 38, robar a tiempo 20, robar y taponar a tiempo 18, taponar a tiempo 25, ayuda siempre 23, saltar nada más verle 32; contra
  un físico, nada 36, por delante 22 y por detrás 24. Si se toca algo, que machacar siga siendo lo peor y a tiempo lo mejor.
- Laboratorio `MatchSetup.defend` (Entrenamiento → Defensa 6 contra 6, y lecciones 8 y 9). Con `sure` (lección 8) lo hecho a tiempo sale
  siempre.
- Nunca menos de `faltas.minimoEnAgua` (4) en el agua: agarrando sin parar se podía dejar al equipo sin nadie y el partido se rompía
  (venía de la F4; lo sacó la prueba de aguante con mandos al azar).

## La Copa (E5)

- `src/app/cup.ts` es pura: cada cosa que pasa da una `CupState` nueva, que se guarda en `save.cup`; `game.ts` la une al partido (`cupMatchOver`,
  `cupPenaltiesOver`, `cupNext`) y `ui/screens/Cup.tsx` la pinta. Las terminadas dejan un `CupRecord` en `save.history` (para la E6).
- `hud.cup` ≠ null quiere decir «esto es un partido de Copa»: sin «empezar de nuevo» y con «Seguir» al acabar.
- `refreshCup` al cargar: pone al día nombre, escudo y nivel de los equipos por su ID, y devuelve null si falta uno que sigue vivo.
- Nivel → goles de los cruces simulados: `tuning.json` → `copa`, ajustado con `sim` (media 3,33 por e^(0,117 × diferencia); se usa 0,11 para dejar
  algo más de sorpresa).
- `partido.caracter.*.contra` es la táctica que aconseja el informe, medida con `tools/sim/defensa.ts 420 tacticas` (% de gol encajado):
  rápido, zona 25 frente a 30; físico, presión 26 frente a 35; defensivo, zona 26 frente a 30; equilibrado, contra 25 frente a 28. Con lanzadores y
  estrellas no hay diferencia clara: equilibrada. Si se tocan las tácticas, volver a medir: los consejos tienen que servir.
- Probarla deprisa: `?pantalla=copa&minutos=0.2`.

## Decisiones heredadas del I

Siguen vigentes salvo lo que diga el apartado anterior. «F1…F7» son las fases del I.

- Repositorio **público**, **solo motes**: la columna *Nombre* de la hoja nunca llega
  a los JSON ni al build (hay un test que lo comprueba).
- **Antes de cada `git push`**: `node --run typecheck` además de `node --run test` (Vitest no comprueba los tipos de los tests y
  el build sí: una vez falló la publicación por eso), y la columna *Nombre* de la hoja tiene que seguir vacía. Si `node --run datos`
  muestra el apartado "Privacidad", no se sube: el repositorio es público y su historial no se borra.
- Los commits se firman con la dirección anónima de GitHub de la cuenta `wpiruna` (configurada solo en
  este repositorio), para que no quede ningún correo personal a la vista.
- Fotos: filtro arcade automático en el build y cromo vertical 3:4.
- Nuestro equipo ataca siempre hacia la derecha (`reglas.json` → `partido.cambioDeCampo`).
- Las plantillas de rivales se congelan; la publicación automática hace commit de las nuevas.
- F1 probada por Julián en móvil y teclado: el tiro, la barra, el portero y el pad flotante le gustan tal
  como están. No retocar `data/tuning.json` (tiro, portero, penalti) sin motivo.
- En la tanda juega el portero real aunque tenga las barras vacías; el provisional solo si no hay ninguno.
- Selector de pase: el aviso de riesgo y la tirada real usan el mismo cálculo (`passRisk`); hay un test que
  comprueba que la frecuencia de intercepciones coincide con lo mostrado. No romper esa igualdad.
- Pase a un compañero que nada (auditoría del 28-11-2026): el balón va a donde estará si sigue a su ritmo, como mucho
  `pase.adelantoReceptor` s por delante (`receivePoint` → `aheadOf`). Antes iba a donde estaba al soltarlo, la inercia
  le alejaba más que `alcanceRecepcion` y ~7 pases por equipo y partido caían al agua sin dueño (sobre todo los saques
  del portero en la contra); ahora ~1, y casi todos adelantados a uno que entra. Hay test.
- Entradas calibradas con una curva gradual (igualados ≈ 45 % ¡LIBRE!); nada garantizado ni imposible.
- F2 aprobada («está super chulo, me encanta»).
- El entrenamiento de ataque (`AttackDrill`) y el partido (`Match`) comparten los módulos de `src/sim/attack/` pero
  cada uno tiene su orquestador; el balón y el tiro están duplicados entre ambos. Unificar cuando entre el árbitro.
- Equilibrio del partido medido con `node --run sim`: ~8 goles por equipo, 28 tiros, 36 posesiones, 7–8 contras con
  superioridad. Superioridad: «ventaja en número» mantiene la transición; solo se anuncia con un hombre libre a tiro.
- Objeción nº 3 resuelta: a Julián le resulta cómodo pasar mientras nada en el contraataque (soltar el pad y un
  toque). Se queda así; nada de «TIRO lejos = pase largo».
- Un botón pulsado antes de que cambie el momento del juego no cuenta (gesto enganchado a su contexto).
- F3 aprobada («de momento está todo muy bien»). Julián pidió **2 periodos de 6 minutos** de marcador (4 de 8 era
  demasiado largo), con el reloj a la misma velocidad (3,2×): está en `reglas.json`; el GDD sigue diciendo 4 de 8.
  El botón del menú se llama **«Entrenamiento del jueves»**.
- Barras de los 19 jugadores puntuadas por Julián en una página con botones
  (https://claude.ai/artifact/J6LxEjtBgqi5DNsZucuCin, colección `barras`, un documento `jugador-NN` con `valores`) y
  pasadas a la hoja el 21-11-2026 con `tools/datos/escribir-hoja.py`. Si las cambia ahí, repetir: leer con ArtifactData,
  escribir en una copia, comprobar con el lector del juego, sustituir la hoja y `node --run datos`. A Ángel (2) se le puso
  el rasgo Leñador. Con sus barras el equipo tiene media 7,2 (como un rival de nivel 7): `node --run sim -- nuestro=1` da
  los resultados contra cada rival (gana casi siempre a los de nivel 2–5, parejo con 6–8, pierde con Poseidón).
  Ese mismo día Julián vio que había puntuado al revés a Juli I (16) y Juli II (13): se intercambiaron en la página y
  en la hoja.
- Plantilla (Julián): solo tenemos un portero, Larry. `fusionar.ts` inventa un portero provisional de reserva solo si
  la hoja no tiene ninguno (el GDD habla de 2 porteros orientativos); con uno real, ninguno más (adiós a MURALLA).
- La pantalla *Datos del juego* la ven los compañeros: sin pestaña *Avisos* ni pendientes de imágenes (pedido por
  Julián). Los avisos siguen en `data/INFORME_DATOS.md` y en la salida de `node --run datos`; se los cuento yo.
- Ritmo pedido por Julián tras probar la F4: transiciones rápidas y pocas pérdidas en ellas; **unas 2 de cada 3
  posesiones deben llegar al ataque en estático** (arco formado, ataque y defensa) con tiempo de posesión, y 1 de cada
  3 puede ser contra o robo. En la transición todos nadan más rápido, se roba menos y los defensores que vuelven
  reaccionan tarde a los pases (`tuning.json` → `partido.transicion`: velocidad, robo, reaccionPase). Hay un test que
  lo vigila y `node --run sim` lo mide («Posesiones que llegan al ataque en estático»).
- Reglamento contrastado en F4 con World Aquatics feb. 2026 (RFEN). Donde difería del GDD manda el reglamento: «2 m» es
  el área de gol (7,16 × 2 m) por delante de la línea del balón; tiro tapado por un defensor que sale por el fondo =
  saque de portería; el excluido también vuelve si a su equipo le dan tiro libre, saque de portería o penalti.
- El árbitro nunca inventa ni agrava: solo pita lo que clasifica `rules` (o algo más leve). El sesgo es ±12/8 % por
  punto con tope de 0,25. Hay tests de Monte Carlo (`tests/unit/arbitro.test.ts`): no romper esas bandas.
- Equilibrio (`node --run sim`, 2 periodos de 6 min, con energía y cambios de la IA): ~3,8 goles por equipo, ~2,4
  exclusiones por equipo, ~0,35 penaltis, superioridad ~30–34 % de gol, ~2,4 contras con superioridad, ~78 % de posesiones
  al estático con ~25 s de posesión, ~5,8 pérdidas, ~4–6 cambios desde el banquillo por equipo. `node --run sim` también da
  la energía. Gana el de más nivel ~83 % de las veces.
- Vuelta rápida (pedida por Julián): sin superioridad (contada en toda la piscina) ni nadie solo ante el portero, el
  ataque se asienta en cuanto el balón cruza el medio campo (`transicion.margenMedio`) o a `segundosSinVentaja` de
  cambiar de manos. En posicional, quien está lejos de su puesto nada a ritmo de contra; el que lleva el balón nada
  solo a su puesto del arco (la IA, no el jugador: [FIJO] 3); los defensores esperan en la línea de recogida.
- Aura verde (Julián: el azul se confunde con el agua) bajo el jugador que se maneja, en ataque y en defensa.
- Zurdos siempre por la derecha del ataque (`ataque.zona.mano`); en defensa estática el cierre marca al boya rival
  (`partido.defensa.cierreAlBoya`). `assign` prueba todas las combinaciones: los costes pueden ser negativos
  (`bestMatching` también: poda con lo mínimo que pueden sumar las filas que faltan; antes podaba mal y repartía peor).
- El boya nunca llega solo a su sitio (Julián): mientras nada hacia él en el estático, nadie que vaya por detrás se lo
  queda (`cierreAlBoya.margen`; el cierre solo si no va detrás) y su defensor le acompaña por dentro, un poco por
  delante y a su ritmo de contra (`centreComingIn`, `escolta`). Escaparse en un contraataque sí puede pasar. Hay un
  test con partidos reales (antes llegaba solo el 82 % de las veces). Bajaron las contras de 2,1 a 1,6: el defensor
  del boya ya no se quedaba arriba.
- Solo ante el portero (`throughOnGoal`): mientras ningún defensor de campo esté más cerca de la portería que el que
  lleva el balón, el contraataque NO se asienta; puede nadar hasta `transicion.solo.cerca` (2,4 m), donde frena. En
  posicional el que lleva el balón no nada ([FIJO] 3), así que asentar antes de tiempo le deja clavado.
- Repliegue pedido por Julián: en la transición los defensores NO salen a por los atacantes al medio campo. Vuelven a su
  sitio en la defensa estática y recogen a su hombre al llegar, siempre del lado de su portería (esperan en la línea de
  recogida, ~8 m, y acompañan a ~2 m; `partido.transicion.recogida`, `colchon`, `colchonPoseedor`). Tras perder el
  balón en juego (robo, corte, rechace) tardan `reaccionPerdida` (0,6 s) en darse la vuelta: de ahí salen las contras
  (estuvo en 0,45 mientras los pases perdidos daban contras; al arreglarlos se volvió a 0,6 para mantener el ~78 %). Faltas que provoca la IA en `tuning.json` → `partido.faltas`; árbitro en `arbitro`.
- Nadie da golpes todavía: la acción violenta existe en las reglas pero no se genera en el juego.
- Faltas en ataque (pedidas por Julián): el que recibe o aguanta el balón con un defensor encima puede empujarle
  (`partido.faltas.ataque`); pocas en general, sobre todo boyas. El rasgo **Leñador** de la hoja las multiplica
  (`partido.faltas.lenador`). A Ángel (2) se lo puse en la hoja a petición de Julián: no hardcodear jugadores en el
  código, siempre por datos. En el repositorio solo motes: nunca apellidos, ni aunque Julián los diga.
- Repetición de goles (`src/app/replay.ts`, `partido.repeticion`): graba cada paso en búferes reservados una vez y,
  tras un gol, lo reproduce con zoom y a cámara lenta; al acabar devuelve el estado exacto (hay un test que lo exige).
- Tras un gol el balón se queda dentro de la red (`keepInNet` en `src/sim/shooting/trajectory.ts`, común al partido,
  al entrenamiento y a la tanda); un tiro que no es gol acaba fuera. Hay un test con partidos reales.
- Sonido (pedido por Julián el 25-12-2026: «mucho más realista y más profesional»): `src/audio/banco.mp3` son grabaciones de dominio
  público (gradas, piscina, chapuzones) y sonidos modelados (silbato, bocina, palo, red, balón), montados con `tools/sonido`. Todos
  salen del banco igual de fuertes; el equilibrio está en `MIX` (`src/audio/sfx.ts`). Medido con `OfflineAudioContext` (dBFS, RMS):
  ataque asentado ≈ −38, contra ≈ −29, silbato ≈ −20, gol nuestro ≈ −17 un par de segundos y aplauso bajando de −20 a −30, gol en
  contra ≈ −18 y silencio, expulsión y penalti en contra ≈ −20 a −24; pico máximo ≈ −3. El fondo, siempre por debajo de los efectos
  («sin ser molesto»: Ajustes → Ambiente). La grada: ovación con varias tomas, lamento, «¡uuuh!» en palos y paradas, bronca en
  expulsiones y penaltis, protesta suelta en alguna falta, palmas al empezar cada periodo y en los ataques finales igualados. Nunca se
  repite la misma toma dos veces seguidas. Cada árbitro tiene su silbato (`whistlePitch`) y la grada se aparta cuando pita.
- Música (Gemini de Julián, instrumental): portada con 🔊, menús, Copa y campeones (`trackOf` en `src/app/game.ts`); en el partido no hay.
  Ajustes → Música: normal, baja, sin música.
- No descargar audios de BigSoundBank ni de OpenGameArt: piden que los asistentes de IA no lo hagan. Internet Archive sí.
- Agua según cuánto se nada (Julián): `swimActivity` es la media de velocidades al cuadrado sobre 1,9² (≈ 1 en la contra,
  < 0,15 en el estático asentado; hay un test con partidos reales); `Sfx` la suaviza (sube en 0,3 s, baja en 1,1 s).
- Gol en partido (Julián): pitido largo del árbitro 0,3 s después y rótulo arriba (`hud.goal`, `GoalHeadline` en
  `Play.tsx`) que sustituye al marcador hasta que acaba la repetición: cromo con la foto especial (la segunda) si es
  nuestro, escudo si es del rival, «N.º GOL» si repite. El público aplaude toda la repetición. Los laboratorios
  conservan el rótulo central.
- Energía (F5, `partido.energia`, `src/sim/match/energy.ts`): en segundos reales; gasta al nadar por encima del 45 % de su
  velocidad máxima, en acelerones, entradas, lucha, tiro y contacto; recupera flotando, mucho en el banquillo, de golpe
  en el tiempo muerto y al empezar el periodo siguiente (en el descanso el banquillo enseña la energía real). Julián: un 5
  de Resistencia aguanta como mucho un periodo y llega al descanso con un 30 %. Calibrada sin cambios: Resistencia 1 →
  baja del 25 % antes del descanso; 5 → ~32 % al descanso y ~14 % al final; 10 → >60 % todo el partido. Rotaciones
  (Julián): el que sale recupera en el banquillo (del 30 % a ~90 % en ~40 s reales) y puede volver a entrar sin límite;
  la IA hace ~6 cambios por partido y en ~4 vuelve a entrar uno ya descansado. Hay test. Por debajo de la mitad: hasta −35 % de velocidad, tiro
  más flojo y desviado (modelo de tiro) y −2,5 puntos de Habilidad. Los laboratorios no gastan. Tests en
  `tests/unit/energia.test.ts`.
- Cambios (F5): los pedidos desde Pausa → Banquillo entran en la **siguiente parada** (Julián: falta, saque, fuera, gol,
  penalti, periodo, tiempo muerto) en el sitio del que sale (arcade: sin nadar a la zona de reentrada); sin límite de
  cambios. Si el balón ya está parado al cerrar el banquillo (libre sin sacar, salida antes del sprint: `Match.deadBall`)
  entran en ese momento; si el que sale está excluido, el cambio espera a la siguiente parada. Mientras esperan, aviso
  «⇄ N cambios en la próxima parada»; al hacerse, rótulo **CAMBIOS** a la derecha con «▼ SALE / ▲ ENTRA» por cada uno,
  los nuestros y los del rival (`partido.cambios.rotulo`), aparte del rótulo central para no tapar la falta. La IA cambia
  sola a los que bajan de 0,35 (`partido.cambios`); nuestros solo si Julián lo pide. Emilio grita «¡CAMBIO!» (bocadillo
  con su foto) cuando uno de los nuestros baja del 25 %. Solo jugadores de campo: el portero no se cambia.
- Tiempos muertos (F5): 2 por equipo (`reglas.json`), solo con el balón (WP); reanuda con un libre desde el medio campo
  sin reiniciar la posesión y sin devolver a los excluidos. La IA pide uno en el último minuto y medio si va empatada o
  perdiendo de 1–2. En el descanso se abre solo el banquillo con un consejo de Emilio.
- Convocatoria (F5): en el Amistoso, tras elegir rival; se guarda por ID (`save.squad`) y se completa sola si falta alguien
  (`resolveSquad`). El gorro (`settings.cap`) vale para partido, entrenamiento y tanda; el rival lleva el otro.
- Porteros (F5): Salida cuenta en tres sitios: corta pases a su área (el portero entra en `passRisk` como un cortador más,
  sin escudo del receptor y con `pase.defensor.portero.factor`; la IA evita esos pases), sale ante un tirador solo y
  cercano (+alcance, `portero.salida`) y saca en largo (su pase usa Salida en vez de Pase). Rasgos: Muro +8 % de alcance,
  Kamikaze sale 1,5 veces más y corta más, Inseguro deja entrar el 5 % de las que para (¡CANTADA!).
- Rasgos de campo (GDD §11.4, auditoría del 28-11-2026: antes solo funcionaban Diésel y Leñador): Misil tira un 7 % más
  rápido (`tiro.misil`, también en la tanda), Imán llega a los sueltos desde 1,4 veces más lejos y Regateador sufre el
  60 % de los robos (`ataque.rasgos`, partido y entrenamiento; `src/sim/attack/traits.ts`), Cerebro pasa con +1,5 de Pase
  (`pase.cerebro`) y la IA decide con la mitad de ruido (`partido.ia.cerebro`). Se ven en la convocatoria (`TRAIT_LABEL`).
- Banquillo (auditoría): cada cromo enseña goles y faltas personales del partido (2 en rojo: una más y fuera); botón
  «Cambiar a los cansados» (`Match.suggestChanges`, por debajo de `cambios.sugerencia`, mismo puesto primero; la IA usa
  el mismo emparejamiento). Miriam avisa de la 2.ª falta personal de uno de los nuestros (texto fijo en `app/match.ts`:
  no hay tipo de frase en la hoja para eso) y su bocadillo dice «Pausa › Banquillo».
- «Aprende a jugar» (pedido por Julián el 23-11-2026: a los compañeros les costaba saber pasar, nadar o tirar a bote):
  botón amarillo arriba de Extras en el menú. Nueve lecciones (la 7 es de la E3; la 8 y la 9, de la E4) jugadas en el agua con la simulación de verdad (el
  entrenamiento de ataque o los laboratorios de contra y de inferioridad, contra el rival de nivel más bajo y con
  `tutorial.margenCamara` de hueco arriba para la tarjeta). Cada reto cuenta lo que pasa de verdad (eventos → «hechos»
  en `src/app/lessons.ts`), Miriam explica los intentos que no valen, y en el móvil se iluminan los controles del reto.
  Los textos usan `{TIRO}`, `{HAB}` y `{pad}`, que se cambian por el botón o la palabra del mando en uso. La lección se
  guarda como superada (`save.tutorial`) aunque se salte algún reto, pero no si se saltan todos. Ajustes en
  `tuning.json` → `tutorial`. `?pantalla=aprender` abre la lista y `?pantalla=leccion&leccion=<id>` una lección.

## La personalidad (E6)

- `src/render/party.ts`: cada celebración es una escena pura (quién está dónde, con qué dibujo, y qué suena o se dice en cada instante);
  `PlayView.startParty` la pinta con el partido parado y `MatchSession.beginParty/endParty` la mete entre el gol y la repetición. Siempre
  delante de nuestro banquillo (`DeckView.join`), venga de donde venga el goleador. Dibujos en `tools/atletas/fiesta.js`, solo de frente.
- Añadir una: gesto en `fiesta.js`, `Antic` y `FRAMES` en `anim.ts`, `PARTIES`/`PARTY`/`star()`/`step()` en `party.ts`, el valor en `CELEBRATIONS`
  (`schema.ts`), su traducción en `model.ts` y cómo se escribe en la hoja (`convertir.ts`). Un test recorre todas.
- Racha y tiro especial: `Match.streak` y `stepStreak`, `tuning.json` → `partido.racha`; `plan.special` marca el tiro. Solo el equipo de la persona.
  Medido apuntando a un palo desde 6 m: 55 % de gol; desde 10 m, 27 %.
- `src/app/matchlog.ts` cuenta lo que hace cada uno a partir de los eventos (un test lo cuadra con el marcador en partidos reales) y saca el
  mejor y los momentos; `records.ts` lo suma a la partida guardada; `epilogue.ts` tiene los textos; `ui/screens/Cabinet.tsx` lo enseña.
- La escena de campeones es un `MatchSession` con `finale`: se ve con `?pantalla=campeones`. La vitrina, con `?pantalla=vitrina&pestana=album`.
- Las 19 van a «Cada vez una» (Julián, 25-12-2026: que sean variadas, marque quien marque): `nextParty` elige entre las que no han salido en
  los últimos `PARTY_GAP` (10) goles, y `save.parties` lo recuerda de un partido a otro. Tiro especial y Frase, vacíos a propósito: valen el
  nombre automático y las frases de cada celebración. Quitó *chitón* y *txalaparta*: sus dibujos (`hush` y `beat`) siguen en las láminas y en
  `fiesta.js`, sin usar; borrarlos de ahí y de `anim.ts` cuando toque volver a hornear. `escribir-hoja.py` ya escribe *Celebración*, *Tiro especial* y *Frase*.
- En desarrollo, `__prueba.sesion.beginParty('axe', jugador)` pone cualquier celebración.
- Las claves «_nota» de `data/*.json` no van al build (`dropNotes` en `vite.config.ts`): el JavaScript está cerca de su límite de 400 KB.
