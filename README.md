# Suruyin Moon

Demo de granja de Project Thailand. Cultiva nabos, deposítalos en el baúl y cobra al amanecer.

[Jugar en GitHub Pages](https://gregoriodelasheras.github.io/project-thailand/)

## Controles

- Pulsa «Jugar» en la pantalla de bienvenida para abrir la granja.
- **Teclado** — WASD o flechas para moverse y navegar. X cambia el objeto de la barra rápida e Y lo usa. Espacio recoge la cosecha, interactúa o confirma. I abre la mochila y Esc cierra el menú. También puedes seleccionar con 1–4, clic o rueda.
- **Pantalla táctil** — Al tocar «Jugar», sostén el teléfono de lado. Usa la cruceta para moverte, X para cambiar de objeto, Y para usarlo y A para interactuar o confirmar. START abre la mochila y B cierra el menú. Puedes tocar directamente la barra rápida.
- La barra rápida muestra los cuatro primeros espacios de la mochila. Usa «Mover» y confirma en el destino para intercambiar dos espacios.
- En el baúl, arriba y abajo eligen el producto. Izquierda y derecha alternan entre una unidad y la pila completa. También puedes tocar las opciones de cantidad.
- El navegador guarda la partida al empezar el día 1 y al confirmar cada resumen nocturno. Al recargar vuelves al último amanecer. «Reiniciar demo» pide confirmación antes de reemplazar el guardado.

## Prueba manual

1. El día 1, usa el azadón sobre tres casillas de hierba libre. Selecciona las semillas para sembrarlas y después la regadera para regar. Comprueba que los senderos quedan intactos y puedes caminar sobre los cultivos.
2. Mira hacia la puerta y pulsa A para dormir. Confirma el resumen nocturno para comenzar el día 2 con la energía llena. Rellena la regadera usando Y frente al río cuando lo necesites.
3. Riega los tres cultivos el día 2 y duerme. El día 3, cosecha los tres nabos con A. Aparecerán en una sola pila.
4. Acércate al baúl junto a la casa. Deposita un nabo y después la pila restante. Pulsa «Continuar» en el resumen nocturno para empezar el día 4 con **30 monedas**.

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
