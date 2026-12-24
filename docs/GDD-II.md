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
| E1 | El partido desde la grada: todo lo del I, con la vista nueva | Aprobada |
| E2 | Ambiente y cuerpos vivos: rasgos de cada uno, gestos que faltan, árbitro andando por el borde, banquillo, Emilio de pie, cámaras de penalti y repetición, portada nueva | En curso |
| E3 | Atacar: amagos, tiros de primeras, tiros según el puesto, duelo del boya | |
| E4 | Defender, rivales y tácticas | |
| E5 | Copa de Euskal Herria | |
| E6 | Personalidad y pulido | |

## 3. Vista (sustituye a GDD §16 en lo que toca a la cámara y los jugadores)

- Cámara en la grada, a 28° sobre el agua y con perspectiva real. Se mueve a lo largo de la piscina, nunca gira a la vista.
- Planos: piscina entera en el sprint, seguimiento del balón en la contra, medio campo en el ataque montado y un poco más cerca
  cuando alguien tira sin nadie encima.
- **Penaltis y tanda, desde detrás del lanzador**: ← y → son los palos, ↑ a bote y ↓ vaselina. Al parar, ← y → también.
- Repetición de cada gol desde dos sitios: la grada y detrás de quien marca.
- Los jugadores son dibujos sacados de un cuerpo en 3D: 18 gestos en 8 direcciones. En el juego todo es 2D.
- Cada compañero tiene sus rasgos (barba y su color, piel, complexión y altura), marcados por Julián; las fotos, solo en cromos
  y rótulos.
- Gestos con sentido: el portero va raso, por alto o arriba según el tiro; quien hace falta protesta; el boya que gira da la
  vuelta; el goleador saca el puño; el expulsado sale del agua y se va andando a su banquillo.
- El número del gorro mira siempre a la cámara. Aura verde y mote bajo el jugador que se maneja.
- ↗ en el mando es ↗ en la pantalla, para pasar, mandar entradas, cambiar de defensor y nadar.

### El borde y la grada

- **Árbitro** que acompaña la jugada andando por el borde y señala lo que pita: hacia quién va el balón, exclusión, penalti (los
  cinco dedos), gol y tarjetas.
- **Emilio** de pie, siguiendo a los nuestros: grita, aplaude, protesta y celebra. Al otro lado, el técnico del rival.
- **Banquillos** con los suplentes de verdad, su número y sus rasgos. Se levantan en los goles.
- **Relojes de posesión** en las esquinas, además del marcador (arriba a la izquierda, como en la tele).
- Grada por los cuatro lados: banderas, salta en los goles, se lleva las manos a la cabeza en los del rival. En los
  entrenamientos, vacía.

## 4. Jugabilidad nueva (E3 y E4)

- **Amago:** con TIRO mantenido, toque de HABILIDAD (en el móvil, deslizar el pulgar de TIRO a HABILIDAD). El defensor o el
  portero pueden picar. Repetirlo mucho lo gasta, y aguantar el balón arriba arriesga el robo.
- **De primeras:** TIRO justo cuando llega el pase da más velocidad y pilla al portero moviéndose.
- **Tiros según el puesto:** rosca y revés del boya, muñeca desde el extremo, cañonazo exterior.
- **Duelo del boya:** se ve quién gana el agua interior y se elige el lado por el que empuja.
- **Ayuda, bloqueo y robo a tiempo, defensor del boya** por delante, por detrás o de lado.
- **Rivales con carácter** y **táctica propia**: equilibrada, presión, zona o contra.
- Los avisos previos de gesto son solo del rival: a las acciones propias no se les añade retardo.
