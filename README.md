# Suruyin Moon

Demo de granja de Project Thailand. Cultiva nabos, recoge madera y piedra, y pesca en el río.

[Jugar en GitHub Pages](https://gregoriodelasheras.github.io/project-thailand/)

## Controles

- **Pantalla táctil o ratón** — Toca el mapa o haz clic para caminar e interactuar. Mantén pulsado para seguir el puntero. Toca árboles, piedras y cultivos para que la protagonista se acerque y use la herramienta apropiada. Para labrar, sembrar o regar tierra vacía, selecciona la herramienta en la barra rápida y toca dos veces la misma casilla.
- **Teclado** — WASD o flechas para moverse. X cambia el objeto de la barra rápida e Y lo usa. Espacio recoge la cosecha, interactúa o confirma. I abre el menú y Esc lo cierra. También puedes seleccionar con 1–4, clic o rueda.
- El icono de menú abre la mochila y las estadísticas. Usa «Mover» y confirma el destino para intercambiar objetos. En el baúl puedes elegir cantidad mediante los botones o con izquierda y derecha, y confirmar con Espacio.
- Equipa manualmente la regadera o la caña y toca el agua para buscar un acceso a la orilla. Durante la pesca, toca el escenario o pulsa Y cuando pique el pez.
- La jornada va de 06:00 a 02:00 y dura unos 14 minutos reales de juego. Los menús pausan el reloj. Si llegas a las 02:00, la protagonista se duerme y regresa a casa después de confirmar las ventas.
- El navegador guarda la partida al empezar el día 1 y al confirmar cada resumen nocturno. Al recargar vuelves al último amanecer. Puedes reiniciar la partida desde Estadísticas con confirmación.

## Prueba manual

1. Equipa el hacha o el martillo desde la mochila. Usa Y frente a un árbol o una piedra hasta retirarlos. Comprueba el material en Estadísticas y que puedes pasar por la casilla despejada.
2. Selecciona la caña y pulsa Y frente al río, al este. Pulsa Y otra vez al ver la señal de picada. Hay peces distintos por la mañana, la tarde y la noche.
3. Labra una casilla de hierba, siembra y riega. A frente a la puerta abre el resumen nocturno. Riega el cultivo otra vez al día siguiente para cosecharlo al tercer día.
4. Deposita un pez o un nabo en el baúl y confirma el resumen nocturno. Recarga para comprobar que se conservaron el pago, el terreno y la mochila.

## Desarrollo

Con Node.js 24, ejecuta:

```sh
npm ci
npm run dev
```

Abre la ruta `/project-thailand/` en la dirección que indique Vite. Para comprobar la versión de producción:

```sh
npm test
npm run build
npm run preview
```

La compilación comprueba TypeScript y minifica con Terser. Cuando se actualiza `main`, GitHub Actions copia `dist` a la rama de publicación `gh-pages` y solicita la compilación de GitHub Pages.
