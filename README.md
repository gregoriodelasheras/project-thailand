# Suruyin Moon

Demo de granja de Project Thailand. Cultiva nabos, recoge madera y piedra, y pesca en el río.

[Jugar en GitHub Pages](https://gregoriodelasheras.github.io/project-thailand/)

## Controles

- Pulsa «Jugar» en la pantalla de bienvenida para abrir la granja.
- **Teclado** — WASD o flechas para moverse y navegar. X cambia el objeto de la barra rápida e Y lo usa. Espacio recoge la cosecha, interactúa o confirma. I abre el menú Start y Esc cierra el menú. También puedes seleccionar con 1–4, clic o rueda.
- **Pantalla táctil** — Al tocar «Jugar», sostén el teléfono de lado. Usa la cruceta para moverte, X para cambiar de objeto, Y para usarlo y A para interactuar o confirmar. START abre el menú y B cierra el menú. Puedes tocar directamente la barra rápida.
- En el menú Start, X alterna entre Mochila y Estadísticas. También puedes tocar o hacer clic en las pestañas.
- La barra rápida muestra los cuatro primeros espacios de la mochila de doce. Usa «Mover» y confirma en el destino para intercambiar dos espacios.
- En el baúl, arriba y abajo eligen el producto. Izquierda y derecha alternan entre una unidad y la pila completa. También puedes tocar las opciones de cantidad.
- La jornada va de 06:00 a 02:00 y dura unos 14 minutos reales de juego. Los menús pausan el reloj. Si llegas a las 02:00, la protagonista se duerme y regresa a casa después de confirmar las ventas.
- El navegador guarda la partida al empezar el día 1 y al confirmar cada resumen nocturno. Al recargar vuelves al último amanecer. «Reiniciar demo» pide confirmación antes de reemplazar el guardado.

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
