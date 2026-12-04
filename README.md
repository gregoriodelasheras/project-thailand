# Suruyin Moon

Demo de granja de Project Thailand. Cultiva nabos, deposítalos en el baúl y cobra al amanecer.

[Jugar en GitHub Pages](https://gregoriodelasheras.github.io/project-thailand/)

## Controles

- Pulsa «Jugar» en la pantalla de bienvenida para abrir la granja.
- **Teclado** — WASD o flechas para moverse y navegar, Espacio para actuar, I para la mochila y Esc para cerrar los menús. X elige una unidad para vender e Y elige toda la pila.
- **Pantalla táctil** — Al tocar «Jugar», sostén el teléfono de lado. Usa la cruceta para moverte, A para interactuar o confirmar y B para cerrar. START abre o cierra la mochila. En el baúl, X elige una unidad e Y elige toda la pila.
- Mira hacia una parcela, la puerta de la casa o el baúl. El recuadro amarillo y el aviso superior indican qué puedes hacer.
- «Reiniciar demo» comienza desde el día 1. Recargar la página también reinicia la partida.

## Prueba manual

1. El día 1, acércate a tres parcelas y actúa tres veces en cada una para labrar, sembrar y regar. Las parcelas superiores se trabajan desde el camino horizontal, mirando hacia arriba.
2. Mira hacia la puerta de la casa y elige «Dormir». Pulsa «Continuar» en el resumen nocturno. El día 2, vuelve a regar las tres parcelas y duerme otra vez.
3. El día 3, cosecha los tres nabos y abre la mochila con START o I. Los nabos ocupan una sola pila.
4. Acércate al baúl a la derecha de la casa. Deposita un nabo con X y A, luego el resto con Y y A. El saldo sigue en cero hasta el amanecer.
5. Duerme para ver el resumen. Pulsa «Continuar» para empezar el día 4 con **30 monedas** y seguir jugando.

## Desarrollo

Con Node.js 24, ejecuta:

```sh
npm ci
npm run dev
```

Abre la ruta `/project-thailand/` en la dirección que indique Vite. Para comprobar la versión de producción:

```sh
npm run build
npm run preview
```

La compilación comprueba TypeScript y minifica con Terser. Cuando se actualiza `main`, GitHub Actions copia `dist` a la rama de publicación `gh-pages` y solicita la compilación de GitHub Pages.
