# Suruyin Moon

Demo de granja de Project Thailand. Prepara la tierra, siembra y recoge tres nabos en un mapa de pixel art original.

[Jugar en GitHub Pages](https://gregoriodelasheras.github.io/project-thailand/)

## Controles

- Pulsa «Jugar» en la pantalla de bienvenida para abrir la granja.
- **Teclado** — WASD o flechas para moverse y Espacio para actuar. El botón superior abre o cierra la pantalla completa.
- **Pantalla táctil** — Al tocar «Jugar», sostén el teléfono de lado. El juego intenta entrar en pantalla completa y se muestra en horizontal. Usa la cruceta para moverte y el botón de acción para interactuar.
- Mira hacia una parcela o hacia la puerta de la casa. El recuadro amarillo y el aviso en la parte superior indican dónde y qué puedes hacer.
- «Reiniciar demo» comienza desde el día 1. Recargar la página también reinicia la partida.

## Prueba manual

1. El día 1, acércate a tres parcelas y actúa tres veces en cada una para labrar, sembrar y regar. Las parcelas superiores se trabajan desde el camino horizontal, mirando hacia arriba.
2. Ve hasta la puerta de la casa, mira hacia arriba y elige «Dormir». El día 2, vuelve a regar las tres parcelas y duerme otra vez.
3. El día 3, cosecha un nabo de cada parcela. La tercera cosecha abre la pantalla de objetivo cumplido y permite volver a jugar.
4. Para probar un día seco, siembra una cuarta parcela y duerme sin regarla. El día siguiente seguirá en la misma etapa. Regarla varias veces en un día tampoco acelera su crecimiento.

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
