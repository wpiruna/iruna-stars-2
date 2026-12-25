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
| E3 | Atacar: amagos, tiros de primeras, tiros según el puesto, duelo del boya. Miriam, entrenadora | Aprobada |
| E4 | Defender a tiempo, ayudas, el defensor del boya, tácticas propias y rivales con carácter | Aprobada |
| E5 | Copa de Euskal Herria: sorteo, cuadro, informe del rival, penaltis si hay empate, campeones o GAME OVER | Publicada, con equipos inventados |
| E6 | Personalidad y pulido: celebraciones, racha y tiro especial, mejor del partido, momentos, récords, vitrina y álbum | En curso |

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
- **Robo a tiempo** (E4): el rival enseña algunos pases (levanta el brazo y se le cierra un aro; el hábil lo esconde más). HABILIDAD
  entonces roba a menudo y fallar no cuesta; fuera de ese momento casi nunca, y el atacante se va hacia la portería.
- **Tapón a tiempo** (E4): el salto dura un tercio de segundo. Si el balón sale justo entonces, tapona mucho más que un brazo
  levantado, y el balón cae junto al que ha saltado; si salta antes, cae y no estorba. A quien salta siempre le amagan más.
- **Ayuda** (E4): HABILIDAD mantenida trae al compañero más cercano a doblar al que tiene el balón. Su hombre queda solo (¡SOLO!) y, si se
  la pasan, el que ha ayudado tarda en volver.
- **Defensor de su boya** (E4): con él, el pad mantenido dice cómo juega. **Por delante** niega el pase, pero si se la echan por encima
  (globo) el boya se queda solo; **por detrás** le deja recibir y le cuesta girarse y tirar, con más riesgo de exclusión; **de lado**, término medio.
  Un boya tapado por delante recibe siempre por encima, también el nuestro.
- **Táctica propia** (E4): equilibrada (la defensa de siempre), presión, zona o contra. Se elige en la convocatoria, en el banquillo y en
  los tiempos muertos.
- **Rivales con carácter** (E4): cada estilo tiene su táctica, sus jugadas preparadas (`data/jugadas.json`) y su manera de atacar. Repiten lo
  que les funciona y se preparan, con tope, para lo que repite el otro; Miriam lo avisa. Al final, el que pierde de dos o más presiona y el que
  gana se cierra.
- Los avisos previos de gesto son solo del rival: a las acciones propias no se les añade retardo.

## 5. La Copa (E5; sigue GDD §3.2 y §14)

- Ocho equipos y sorteo puro, sin cabezas de serie. Convocatoria → sorteo → cuadro → cartel → informe → convocatoria → partido, hasta la final.
- **Informe** de Emilio (es el presidente quien habla antes del partido; durante el juego, Miriam): dos jugadores a vigilar, que son los
  mismos que llevan el ⚠ en el agua; cómo atacan y cómo defienden, sacado de su táctica y su jugada preferida de verdad; la táctica que mejor
  ha salido contra equipos así, medida con el simulador; y cómo pita el árbitro. Si la hoja tiene un consejo para ese equipo, sale ese.
- **Empate**: tanda en el momento, con los convocados que no estén expulsados.
- Los otros cruces se simulan con el nivel de cada equipo; los marcadores están ajustados a 340 partidos del propio juego.
- Lo jugado, jugado está: en un partido de Copa no hay «empezar de nuevo» en la pausa. Dejarlo a medias lo empieza de cero.
- La Copa se guarda sola (también el empate pendiente de penaltis). Si un equipo que sigue vivo desaparece de la hoja, se avisa y se empieza
  otra; si solo cambian su nombre, escudo o nivel, se ponen al día.

## 6. Personalidad (E6; sigue GDD §17)

- **Celebraciones**: tras un gol nuestro, el goleador celebra a su manera delante de nuestro banquillo (3–4 s, se salta con cualquier botón)
  y luego va la repetición. El partido espera: nada de lo que se ve cambia la simulación. Son 15: puño al cielo, saca músculo, va por el
  banquillo, piña, aizkolari, trainera, tiburón (ronda al portero rival), natación sincronizada, selfi, llamada a casa, a dormir,
  avión, corazones, bailoteo y besos a la grada. Cada una tiene sus frases; si la hoja trae *Frase* para él, sale la mitad de las veces.
- La de cada uno la dice la columna *Celebración* de la hoja; mientras esté vacía, vale la propuesta de `data/provisional/personalidad.json`.
  «Cada vez una» (o «Absurda») es una distinta en cada gol: ninguna vuelve hasta que han salido otras diez, tampoco de un partido a otro.
  Julián la ha elegido para los 19 (25-12-2026): variadas, marque quien marque. Eran 17; quitó chitón y txalaparta.
- Tres son de todos: el **gol de la victoria** (nos pone por delante en los últimos 40 s), el **manteo** al mejor del partido al ganar, y
  **Miriam al agua** al ganar la Copa, también si se gana en los penaltis.
- **Racha**: de cero a llena con goles, robos, paradas, tapones, exclusiones del rival y amagos que cuelan; baja al encajar y, muy despacio,
  sola. Llena se queda esperando. Entonces, mantener TIRO hasta el final de la barra lanza el **tiro especial**: rótulo con su foto y su
  nombre, más velocidad y precisión, difícil de taponar. No es gol seguro (algo más de la mitad desde 6 m). Se gasta al usarlo. Solo lo tiene
  quien juega; la IA no. El nombre es el de la hoja o su mote en «-azo» (El Taintazo).
- **Mejor del partido**, **momentos legendarios** (quince) y **récords** en el resultado, y guardados en **Vitrina y álbum** con las carreras
  de los nuestros, las rivalidades y los cromos (insignias: debut, primer gol o diez paradas, mejor de un partido y campeón).
- Humor sobre compañeros de verdad, siempre amable: nada de físico ni de cosas que no han hecho.

## 7. Sonido

Sustituye a GDD §16 («todo sintetizado»): el público y el agua son grabaciones reales de dominio público; el silbato, la bocina, el palo,
la red y el balón se calculan a partir de cómo suenan los de verdad. Fuentes y licencias en `tools/sonido/LEEME.md`.

- La grada reacciona a lo que pasa: goles a favor y en contra, paradas, palos, tiros fuera, contras claras, robos, faltas, expulsiones y
  penaltis. Anima con palmas al empezar cada periodo y en los últimos ataques de un partido igualado.
- Lo que pasa a la izquierda de la pantalla suena a la izquierda; todo tiene el eco de una piscina cubierta.
- Música en la portada, los menús, la Copa y la celebración de campeones. Durante el partido no: se tienen que oír la grada y el árbitro.
