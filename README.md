# Suruyin Moon

Demo de granja de Project Thailand. Cultiva, pesca desde el muelle y visita los seis establecimientos del pueblo.

[Jugar en GitHub Pages](https://gregoriodelasheras.github.io/project-thailand/)

## Controles

- **Pantalla táctil o ratón** — Toca el mapa o haz clic para caminar e interactuar. Mantén pulsado para seguir el puntero. Toca árboles, piedras y cultivos para que la protagonista se acerque y use la herramienta apropiada. Para labrar, sembrar o regar tierra vacía, selecciona la herramienta en la barra rápida y toca dos veces la misma casilla.
- **Teclado** — WASD o flechas para moverse. X cambia el objeto de la barra rápida e Y lo usa. Espacio recoge la cosecha, interactúa o confirma. I abre el menú y Esc lo cierra. Selecciona con 1–9, 0, clic o la rueda sobre el mapa. Desliza la barra izquierda o usa la rueda sobre ella para pasar de página. Con la barra enfocada también puedes usar Av Pág y Re Pág.
- El icono de menú abre la mochila y las estadísticas. Usa «Mover» y confirma el destino para intercambiar objetos. En el baúl puedes elegir cantidad mediante los botones o con izquierda y derecha, y confirmar con Espacio.
- Equipa manualmente la regadera o la caña y toca el agua para buscar una orilla accesible. Toca el agua frente al extremo del muelle para pescar desde los tablones. Durante la pesca, toca el escenario o pulsa Y cuando pique el pez.
- La jornada va de 06:00 a 02:00 y dura unos 14 minutos reales de juego. Los menús pausan el reloj. Atravesar la puerta lleva a la cabaña. Interactúa con la cama para dormir. Si llegas a las 02:00, la protagonista se duerme automáticamente. En ambos casos amanece junto a la cama después de confirmar las ventas.
- El navegador guarda la partida al empezar el día 1 y al confirmar cada resumen nocturno. Desde Mochila o Estadísticas puedes salir al título. «Continuar partida» recupera el último amanecer a las 06:00. «Nueva partida» pide confirmación antes de reemplazar un guardado.
- En la granja exterior, la cámara sigue a la protagonista cuando el mapa completo queda fuera de la vista. El sendero principal conecta la abertura oeste de la granja con la entrada este del pueblo. El ramal al muelle bordea el campo por el norte.

## Pueblo

Cruza la abertura oeste y toca la puerta frontal de un establecimiento. Dentro, toca al personaje o acércate y pulsa Espacio. Las compras, mejoras, construcciones y animales se guardan al confirmar el resumen nocturno.

| Establecimiento | Horario diario | Servicio |
| --- | --- | --- |
| Tienda de semillas | 08:00–17:00 | Semillas de temporada |
| Tienda de animales | 08:00–17:00 | Gallinas y alimento |
| Carpintería | 08:00–17:00 | Construcción y ampliación del gallinero |
| Herrería | 09:00–17:00 | Mejoras de herramientas |
| Ayuntamiento | 09:00–16:00 | Calendario, avisos e información del pueblo |
| Restaurante | 10:00–22:00 | Pan e infusión para recuperar energía |

En la mochila, selecciona un alimento y pulsa «Consumir». Para criar gallinas, construye el gallinero, compra una o más gallinas según sus plazas y compra alimento. Alimenta a cada gallina en el gallinero y recoge su huevo al día siguiente para venderlo en el baúl.


## Prueba manual

1. Equipa el hacha o el martillo desde la mochila. Usa Y frente a un árbol o una piedra hasta retirarlos. Comprueba el material en Estadísticas y que puedes pasar por la casilla despejada.
2. Selecciona la caña, camina hasta el extremo del muelle y pulsa Y mirando al este. Pulsa Y otra vez al ver la señal de picada. Hay peces distintos por la mañana, la tarde y la noche.
3. Labra, siembra y riega en el campo de tierra clara al sur de la casa. Entra a la cabaña e interactúa con la cama con Espacio, un clic o un toque. Riega el cultivo otra vez al día siguiente para cosecharlo al tercer día.
4. Deposita un pez o un nabo en el baúl y confirma el resumen nocturno. Recarga para comprobar que se conservaron el pago, el terreno y la mochila.

5. Entra en el pueblo después de las 08:00 y compra semillas. Prueba entrar fuera de horario y verifica que el reloj y la mochila se conservan al volver.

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

Con la vista previa en ejecución, instala Chromium de Playwright y ejecuta las pruebas de navegador:

```sh
npx playwright install chromium
FARM_SHOTS=/tmp/suruyin-farm VILLAGE_SHOTS=/tmp/suruyin-village npm run test:browser
```

Usa `FARM_URL` si la vista previa está en otra dirección y `FARM_BASELINE_URL` para capturar también una versión anterior con el mismo guardado de prueba. Para la comprobación en un teléfono físico, gira el dispositivo y verifica que la hotbar quede fuera del recorte de pantalla y que el mapa responda al toque junto a ella.

La compilación comprueba TypeScript y minifica con Terser. Cuando se actualiza `main`, GitHub Actions copia `dist` a la rama de publicación `gh-pages` y solicita la compilación de GitHub Pages.
