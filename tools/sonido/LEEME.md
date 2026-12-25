# Taller del sonido

Aquí se fabrica lo que suena en el juego. Solo se usa al desarrollar: el resultado (`src/audio/*.mp3` y sus `.json`) está
versionado y la publicación automática no pasa por aquí. Hace falta `ffmpeg`.

| Orden | Qué hace |
|---|---|
| `node tools/sonido/bajar.mjs` | Vuelve a bajar las grabaciones originales a `originales/` (no van al repositorio). |
| `node tools/sonido/banco.mjs` | Corta, limpia, iguala y junta todos los sonidos en `src/audio/banco.mp3` + `banco.json`. Con `--sueltos <carpeta>` los deja también uno a uno, para escucharlos. |
| `node tools/sonido/musica.mjs` | Corta las músicas en bucles de compases enteros (`menu`, `previa`, `campeones`) y escribe `musica.json`. Con `--medir <mp3>` dice el tempo y dónde se puede cortar. |

- `banco.mjs` es la receta: qué trozo de qué grabación es cada sonido. Todos salen igual de fuertes; el equilibrio entre
  ellos está en `MIX`, en `src/audio/sfx.ts`.
- `modelos.mjs`: lo que sale mejor calculado que grabado (silbato, bocina, palo, red, balón). El silbato imita los de un
  partido real de baloncesto: dos tonos hacia 3,4 y 3,8 kHz que se arquean y vibran unas 36 veces por segundo.
- El banco empieza con un chasquido: cada navegador recorta los MP3 a su manera y el juego mide ahí dónde empieza de verdad.

## De dónde sale cada cosa

Todo es de dominio público y se puede usar, cambiar y publicar sin permiso ni cita. Bajado de Internet Archive el 25-12-2026.

| Colección (archive.org/details/…) | Licencia | Para qué |
|---|---|---|
| `Red_Library_Crowds_Applause`, `…_Sports`, `…_Indoor_2` | CC0 | Murmullo, aplausos, abucheos, silbidos, un gol, sustos |
| `SSE_Library_CROWDS` | CC0 | Los «¡uuuh!», el lamento y un gol |
| `Red_Library_Water_1`, `Red_Library_Water_2`, `SSE_Library_WATER` | CC0 | Nadar, brazadas y chapuzones |
| `aporee_67254_77805` (radio aporee, gol en un estadio) | Dominio público | El estallido del gol |
| `aporee_14938_17409` (radio aporee, piscina cubierta) | Dominio público | El fondo de piscina en calma |

Red Library y SSE Library son fonotecas de cine de la Universidad del Sur de California (USC).

Las músicas las hizo el Gemini de Julián por encargo para el juego, instrumentales: «Deep End Sprint» (portada), «Cabana
Groove» (menús), «The Tunnel Walk» (Copa y previa) y «Trophy in the Shallow End» (campeones).

**No se usa BigSoundBank**: sus sonidos también son libres, pero pide que los asistentes de IA no los descarguen.
