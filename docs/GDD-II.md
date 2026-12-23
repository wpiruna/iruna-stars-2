# Waterpolo Iruña Stars II — qué cambia respecto al I

La base es `docs/GDD.md` (el diseño del primer juego). Este documento recoge solo lo que cambia. Si se contradicen, manda este.

## 1. Qué es

La segunda parte: **la misma lógica**, con un salto en **gráficos** (vista lateral desde la grada, tipo FIFA o PES, en estilo
cómic) y en **jugabilidad**. Sigue siendo 2D, ligera y con los mismos controles: pad, HABILIDAD y TIRO.

- El I se queda publicado como está. La Copa y la personalidad (F6 y F7 del I) se hacen solo en el II.
- Repositorio y dirección propios, y partidas guardadas aparte (`wis2:save`).
- Siguen las reglas [FIJO] del I. Cambia la nº 1, el nombre: **Waterpolo Iruña Stars II**.

## 2. Fases

| Fase | Qué trae | Estado |
|---|---|---|
| E0 | Tres muestras de aspecto | Aprobada: **cómic** |
| E1 | El partido desde la grada: todo lo del I, con la vista nueva | Pendiente de la prueba de Julián |
| E2 | Ambiente y cuerpos vivos: rasgos de cada uno, gestos que faltan, árbitro andando por el borde, banquillo, Emilio de pie, cámaras de penalti y repetición, portada nueva | |
| E3 | Atacar: amagos, tiros de primeras, tiros según el puesto, duelo del boya | |
| E4 | Defender, rivales y tácticas | |
| E5 | Copa de Euskal Herria | |
| E6 | Personalidad y pulido | |

## 3. Vista (sustituye a GDD §16 en lo que toca a la cámara y los jugadores)

- Cámara en la grada, a 28° sobre el agua y con perspectiva real. Se mueve a lo largo de la piscina, nunca gira.
- Planos: piscina entera en el sprint, seguimiento del balón en la contra, medio campo en el ataque montado, portería en
  penaltis y goles, y más cerca en la repetición.
- Los jugadores son dibujos sacados de un cuerpo en 3D: 14 gestos, 8 direcciones, 484 dibujos en dos láminas. En el juego todo
  es 2D.
- El número del gorro mira siempre a la cámara. Aura verde y mote bajo el jugador que se maneja.
- ↗ en el mando es ↗ en la pantalla, para pasar, mandar entradas, cambiar de defensor y nadar.

## 4. Jugabilidad nueva (E3 y E4)

- **Amago:** con TIRO mantenido, toque de HABILIDAD (en el móvil, deslizar el pulgar de TIRO a HABILIDAD). El defensor o el
  portero pueden picar. Repetirlo mucho lo gasta, y aguantar el balón arriba arriesga el robo.
- **De primeras:** TIRO justo cuando llega el pase da más velocidad y pilla al portero moviéndose.
- **Tiros según el puesto:** rosca y revés del boya, muñeca desde el extremo, cañonazo exterior.
- **Duelo del boya:** se ve quién gana el agua interior y se elige el lado por el que empuja.
- **Ayuda, bloqueo y robo a tiempo, defensor del boya** por delante, por detrás o de lado.
- **Rivales con carácter** y **táctica propia**: equilibrada, presión, zona o contra.
- Los avisos previos de gesto son solo del rival: a las acciones propias no se les añade retardo.
