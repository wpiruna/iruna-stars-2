# Taller de los jugadores

Aquí se dibujan los jugadores y la gente del borde. Solo se usa al desarrollar: el resultado (`src/render/atlas/`) está versionado y la
publicación automática no pasa por aquí.

    node --run atletas                                                   # todo: 942 dibujos, dos o tres minutos
    node --experimental-websocket tools/atletas/hornear.mjs ver a.png float/0/1,shoot/2/6    # unos pocos, para mirarlos

Los nombres son `gesto/dibujo/dirección` (0 = de cara a la grada, 2 = hacia la derecha, 4 = de espaldas, 6 = hacia la izquierda).

- `gestos.js` — los gestos de waterpolo como funciones de una fase de 0 a 1, y cuántos dibujos y direcciones tiene cada uno. Si
  cambia el número de dibujos, cambiar también `FRAMES` en `src/render/anim.ts` (hay un test).
- `personas.js` — la gente del borde (árbitro, técnicos, Miriam y suplentes), con la misma notación: de pie o sentados, vestidos.
- `rig.js` — carga el cuerpo (el de hombre, o el de mujer con su coleta), le pone el gorro y coloca brazos y piernas (dos huesos con un polo para codo y rodilla).
- `hornear.js` / `hornear.html` — dibuja cada gesto en Chrome sin pantalla: parte sumergida, cuerpo, barba y gorro por separado.
- `fiesta.js` — los gestos de las celebraciones (con hacha, remo, móvil o palos de txalaparta) y Miriam por los aires.
- `hornear.mjs` — lo lanza y guarda las láminas y el retrato de Miriam (`miriam.webp`, para los bocadillos).

## Lo que hace falta en el ordenador (no está en el repositorio: pesa mucho)

- `fuentes-3d/quaternius/extraido/` — cuerpo y barba de *Universal Base Characters* (Standard), de Quaternius, licencia
  **CC0 1.0**: <https://quaternius.com/packs/universalbasecharacters.html>. Se usan `Superhero_Male_FullBody` (gltf, bin y
  texturas) en `cuerpo/` y `Hair_Beard`, `Hair_Buzzed` y `Hair_SimpleParted` en `pelo/`. Para Miriam, del mismo
  paquete: `Superhero_Female_FullBody` (gltf, bin y `T_Superhero_Female_Light_BaseColor`, más `T_Eye_Brown`) en `cuerpo-mujer/` y
  `Hair_BuzzedFemale` en `pelo/`; la coleta se hace con código.
- `herramientas/three/` — three.js 0.188.0 (MIT), del registro de npm: `build/` y `examples/jsm/`.
