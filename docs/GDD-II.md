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
| E2 | Ambiente y cuerpos vivos: rasgos de cada uno, gestos que faltan, árbitro andando por el borde, banquillo, cámaras de penalti y repetición, portada nueva | Aprobada |
| E3 | Atacar: amagos, tiros de primeras, tiros según el puesto, duelo del boya. Miriam, entrenadora | En curso |
| E4 | Defender, rivales y tácticas | |
| E5 | Copa de Euskal Herria | |
| E6 | Personalidad y pulido | |

## 3. Vista (sustituye a GDD §16 en lo que toca a la cámara y los jugadores)

- Cámara en la grada, a 28° sobre el agua y con perspectiva real. Se mueve a lo largo de la piscina, nunca gira a la vista.
- Planos: piscina entera en el sprint, seguimiento del balón en la contra, medio campo en el ataque montado y un poco más cerca
  cuando alguien tira sin nadie encima.
- **Penaltis y tanda, desde detrás del lanzador**: ← y → son los palos, ↑ a bote y ↓ vaselina. Al parar, ← y → también.
- Repetición de cada gol desde dos sitios: la grada y detrás de quien marca.
- Los jugadores son dibujos sacados de un cuerpo en 3D: 22 gestos en 8 direcciones. En el juego todo es 2D.
- Cada compañero tiene sus rasgos (barba y su color, piel, complexión y altura), marcados por Julián; las fotos, solo en cromos
  y rótulos.
- Gestos con sentido: el portero va raso, por alto o arriba según el tiro; quien hace falta protesta; el boya empuja de lado, aguanta de espaldas
  y da la vuelta al girar; el goleador saca el puño; el expulsado sale del agua y se va andando a su banquillo.
- El número del gorro mira siempre a la cámara. Aura verde y mote bajo el jugador que se maneja.
- ↗ en el mando es ↗ en la pantalla, para pasar, mandar entradas, cambiar de defensor y nadar.

### El borde y la grada

- **Árbitro** que acompaña la jugada andando por el borde y señala lo que pita: hacia quién va el balón, exclusión, penalti (los
  cinco dedos), gol y tarjetas.
- **Miriam**, la entrenadora (Julián, 24-12-2026): piel clara, pelo oscuro con coleta, camiseta azul del equipo y shorts negros. Sigue a
  los nuestros por el borde: grita, aplaude, protesta y celebra. Al otro lado, el técnico del rival. Es ella quien pide los cambios, habla
  en los tiempos muertos y en el descanso, y da las lecciones: **lo que el GDD del I pone en boca de Emilio durante el juego, aquí lo dice
  Miriam**.
- **Emilio** sigue siendo el presidente: de pie junto a nuestro banquillo, y al final de la portada.
- **Banquillos** con los suplentes de verdad, su número y sus rasgos. Se levantan en los goles.
- **Relojes de posesión** en las esquinas, además del marcador (arriba a la izquierda, como en la tele).
- Grada por los cuatro lados: banderas, salta en los goles, se lleva las manos a la cabeza en los del rival. En los
  entrenamientos, vacía.

## 4. Jugabilidad nueva (E3 y E4)

- **Amago** (E3): con TIRO mantenido, toque de HABILIDAD (en el móvil, deslizar el pulgar de TIRO a HABILIDAD). El brazo baja y vuelve a
  subir: si se sigue apretando, la barra empieza otra vez; si se suelta, el balón se queda en la mano. Pueden picar el defensor (deja de
  estorbar y de tapar un segundo) y el portero (se va hacia el palo que se le enseña y lee tarde el tiro). Cuela más con Habilidad y con el
  brazo arriba un momento; repetirlo lo gasta, y con el balón arriba demasiado rato lo roban. No hay amagos en los penaltis.
- **De primeras** (E3): TIRO justo cuando llega el pase: más velocidad, y el portero aún moviéndose si el balón ha cruzado.
- **Tiros según el puesto** (E3), con las mismas direcciones: rosca y revés del boya de espaldas, muñeca desde el extremo, cañonazo exterior.
- **Duelo del boya** (E3): su defensor se vence a un lado o al otro, y se ve. HABILIDAD + dirección hacia el boya le da el mando: ↑ o ↓ es
  por dónde empuja; al lado que ha dejado el defensor sale bien, contra él no. Con el balón puede tirar de espaldas (rosca o revés),
  girarse hacia el palo al que se apunta, soltarla fuera o **aguantar** (HABILIDAD mantenida) para sacar la exclusión. Tirar de espaldas
  sin haber ganado el sitio acaba a menudo con el brazo agarrado.
- **Ayuda, bloqueo y robo a tiempo, defensor del boya** por delante, por detrás o de lado.
- **Rivales con carácter** y **táctica propia**: equilibrada, presión, zona o contra.
- Los avisos previos de gesto son solo del rival: a las acciones propias no se les añade retardo.
