# Huella — Especificación del proyecto

> App de escritorio de *doodling* / *journaling* a mano alzada. Libretas digitales con hojas A4 reales, vista de doble página (spread) y la sensación de escribir en papel: lo que escribís queda, y si no te gusta, lo borrás. Nada más.

---

## 1. Visión

Huella busca replicar la experiencia de una libreta física (bocetos, apuntes de charlas, stickers, garabatos en los márgenes) en un entorno digital organizado como un **vault** al estilo Obsidian.

Principios que guían cada decisión:

1. **Papel, no editor.** No hay selección, ni mover, ni redimensionar, ni capas. Se escribe y se borra.
2. **La hoja es un A4 de verdad.** Proporciones, tamaño físico y exportación respetan 210 × 297 mm.
3. **Siempre se ve la libreta abierta.** La vista principal son dos hojas lado a lado, como en las fotos de referencia.
4. **Los archivos son del usuario.** Todo vive en una carpeta local (el vault), legible y respaldable sin la app.
5. **Latencia mínima.** El trazo tiene que seguir al lápiz sin retraso perceptible; es lo que más pesa en la sensación de "papel".

---

## 2. Conceptos

| Concepto | Qué es |
|---|---|
| **Vault** | Una carpeta del disco que contiene libretas. Se pueden tener varios vaults y alternar entre ellos (como Obsidian). |
| **Libreta (Notebook)** | Colección ordenada de hojas. Tiene nombre, color/imagen de tapa y una plantilla de hoja por defecto. Puede organizarse en carpetas dentro del vault. |
| **Hoja (Page)** | Un A4 vertical. Tiene una plantilla de fondo y sus trazos. |
| **Spread** | Dos hojas mostradas pegadas (izquierda + derecha), con el lomo en el medio. |
| **Plantilla (Template)** | El diseño de fondo de una hoja: lisa, cuadriculada, rayada, punteada, agenda semanal, etc. |
| **Trazo (Stroke)** | Una línea dibujada con el lápiz/mouse, con presión. Es la unidad mínima de contenido. |

---

## 3. Requisitos funcionales

### 3.1 Vault y organización (estilo Obsidian)

- Al abrir la app por primera vez: pantalla de bienvenida para **crear** o **abrir** un vault (elegir carpeta).
- Lista de vaults recientes; cambiar de vault desde el menú.
- **Explorador lateral** (sidebar izquierda) con árbol de carpetas y libretas del vault.
  - Crear / renombrar / borrar (a la papelera del sistema) libretas y carpetas.
  - Reordenar con drag & drop.
- **Pestañas**: se pueden tener varias libretas abiertas en pestañas en el área central.
- **Paleta de comandos** (`Ctrl+P`): todos los comandos de la app (nueva libreta, insertar hoja, ir a la tapa o a la última hoja, herramientas, vista, zoom, exportar…) y las libretas del vault para abrirlas. Busca sin tildes y muestra primero lo usado hace poco.
- **Búsqueda rápida** (`Ctrl+O`): abrir libreta por nombre.
- La app detecta cambios externos en la carpeta (si se copian libretas a mano, aparecen).

### 3.2 Libretas

- Crear libreta: nombre, color de tapa **o una imagen propia** (el color queda para el interior) y **color de las hojas** (con una hoja de muestra). La plantilla nace cuadriculada; plantilla y color se cambian después en cada hoja.
- Al abrir una libreta se ve la **tapa** primero; al "abrirla", la tapa gira sobre el lomo como una tapa real y deja ver el primer spread (y al revés al cerrarla).
- A la tapa se le pueden **pegar stickers** (igual que en una hoja) y cambiar o quitar la imagen con clic derecho.
- La contratapa tiene **Agregar hoja** y **Cerrar libreta** (la contratapa se cierra sobre las hojas).
- **Se escribe en la tapa** (por fuera, encima de la imagen y los stickers), en el **interior de la tapa** y en la **contratapa**, con las mismas herramientas que en una hoja. Cada cara se guarda como una hoja aparte (`pages/cover-front.json`, `cover-inside.json`, `cover-back.json`), lisa y con el color de la tapa como papel; no cuenta como hoja de la libreta. En la tapa cerrada, un **toque** (o →) abre la libreta y **arrastrar** escribe; con la mano, un clic la abre.
- Añadir hoja nueva al final (con la plantilla por defecto o eligiendo otra).
- Insertar hoja entre dos existentes.
- Borrar hoja (con confirmación; es la única operación "destructiva" fuera del borrador).
- Vista de **miniaturas** (sidebar derecha o modo grilla) para navegar las hojas.

### 3.3 Hojas y plantillas

- Cada hoja es un **A4 vertical (210 × 297 mm)**. Internamente todo se mide en milímetros, para ser independiente de la resolución de pantalla.
- Cada hoja tiene **su propia plantilla**: en un mismo spread la izquierda puede ser rayada y la derecha cuadriculada (como en las fotos).
- Plantillas incluidas:
  - **Lisa** (blanco / crema).
  - **Cuadriculada** (5 mm, como la hoja derecha de las referencias).
  - **Rayada** (renglón 7–8 mm, con o sin margen).
  - **Punteada** (dot grid 5 mm).
  - **Agenda semanal** (columna con MON…SUN, como la hoja izquierda de las referencias).
  - **Cornell** (columna de claves + resumen al pie).
- Color de papel por hoja: crema, blanco, gris claro, amarillo, rosa, celeste, menta, kraft, gris oscuro, azul noche y negro. En papel oscuro la trama se dibuja en tonos claros, y la tinta negra por defecto pasa sola a blanca (y de vuelta a negra en papel claro); un color elegido a mano no se toca.
- Las plantillas se definen como datos (JSON + generador SVG/canvas).
- **Plantillas propias** (menú de plantilla de la hoja → *Nueva plantilla…*): trama (renglones, cuadrícula, puntos o lisa), separación, márgenes de la trama, línea de margen vertical y línea de encabezado, con una hoja de muestra en vivo. Se guardan en la biblioteca del vault (`.huella/templates.json`) y aparecen en el menú de todas las libretas. Cada hoja guarda una copia completa de los parámetros: editar o borrar la plantilla de la biblioteca no cambia las hojas que ya la usan.
- La plantilla de una hoja **se puede cambiar en cualquier momento**, aunque tenga tinta: es solo el fondo y los trazos no se tocan (si se escribió siguiendo los renglones, la letra puede dejar de coincidir con las líneas nuevas).

### 3.4 Vista de doble página (spread)

- Vista principal: dos hojas A4 pegadas, con un lomo central sutil (sombra/pliegue).
- Paginación tipo libro: hoja 1 sola a la derecha (detrás de la tapa), después spreads 2–3, 4–5…
- Navegar con flechas ← →, `PageUp/PageDown`, gesto de swipe, o clic en las esquinas.
- Animación breve de paso de página (deslizamiento o *page flip* sutil; desactivable).
- **Zoom**: "ajustar spread a la ventana" por defecto; `Ctrl + rueda` o pinch para acercar; pan con barra espaciadora + arrastre, rueda, o dos dedos.
- **Girar la vista** (como inclinar el papel sobre la mesa para escribir cómodo): botones ⟲ ⟳ de a 15°, `Alt+←/→`, `Alt + rueda`, o `R` + arrastrar (se engancha a los ángulos rectos). `Alt+0` o clic en el ángulo la endereza. Solo cambia la vista: la tinta se guarda en mm de la hoja, sin girar.
- Modo **una sola hoja** opcional (para pantallas chicas o para dibujar en detalle).
- Modo **foco/pantalla completa** (oculta sidebars, solo la libreta).

### 3.5 Escritura a mano (núcleo de la app)

**Herramientas (intencionalmente pocas):**

| Herramienta | Detalle |
|---|---|
| **Lapicera** | Trazo con presión. 3 grosores fijos (fino / medio / grueso). |
| **Lápiz** | Trazo más fino y algo texturado/translúcido, para bocetos como los de las referencias. |
| **Fibrón** | Grueso, punta pareja y tinta casi opaca, para títulos y rellenos. 3 grosores (2,4 / 3,6 / 5,5 mm). Atajo `B`. |
| **Texto** | Escribir con el teclado: clic en la hoja, tipear (Enter = renglón nuevo) y Esc, Ctrl+Enter o clic afuera para dejarlo. Usa el color elegido y 3 tamaños de letra (4 / 6 / 9 mm). Una vez puesto queda como la tinta: no se edita ni se mueve, la goma lo borra y `Ctrl+Z` lo deshace. Atajo `T`. |
| **Resaltador** | Semitransparente, punta ancha, se dibuja "por debajo" de la tinta. |
| **Borrador** | Borra como una goma: lo que pasa por debajo desaparece (borrado por área, no por objeto). 2 tamaños. |

- **Puntero**: con la goma, un círculo del tamaño real que borra. Con las herramientas de tinta, a elección (ajustes del lápiz, o `C`): **cruceta** o **círculo** del tamaño de la punta, con un punto al centro.
- **Paleta corta de colores** (≈ 6–8: negro, azul, rojo, verde, etc. — como las lapiceras de las fotos). Paleta editable en ajustes, pero no un selector libre en la barra.
- Soporte de **presión e inclinación** de tableta gráfica / stylus (Wacom, Surface Pen, iPad vía Sidecar no aplica).
- **Rechazo de palma**: opción "solo lápiz dibuja" (con stylus, el toque con dedo solo hace pan/zoom).
- Mouse y trackpad también dibujan (sin presión → presión simulada por velocidad).

**Lo que NO existe a propósito:**

- Seleccionar, mover, copiar, escalar o rotar trazos.
- Capas.
- Editar un trazo después de dibujado.
- Formas automáticas / "reconocimiento de figuras".

**Deshacer:**

- Solo `Ctrl+Z` para el **último trazo**, y solo mientras no se haya cambiado de spread. Es el equivalente a "me salió mal recién". No hay historial infinito. *(Ver preguntas abiertas: podría ser cero deshacer.)*

### 3.6 Stickers (fase 2)

Inspirado en la tercera foto de referencia:

- Pegar una imagen (PNG con transparencia, foto, etc.) desde archivo, portapapeles (`Ctrl+V`) o arrastrándola sobre la libreta, como **sticker**.
- Tinta y stickers se apilan **en el orden en que se agregaron**: un sticker tapa lo que ya estaba escrito, y lo que se escribe después queda encima. La goma borra tinta (también la que quedó debajo de un sticker), nunca el sticker.
- Mientras se está colocando se puede mover/rotar/escalar; al confirmar baja un poco desde arriba, se aprieta contra la hoja y queda **pegado y fijo** — como un sticker real.
- Un sticker solo se puede **arrancar** (eliminar entero, con clic derecho), no reubicar.
- Biblioteca de stickers por vault (carpeta `stickers/`).
- Opcional: borde blanco automático tipo "die-cut".

### 3.7 Guardado y exportación

- **Guardado automático** continuo (sin botón guardar). Debounce de ~1 s tras el último trazo y al cambiar de spread / cerrar.
- Escritura atómica (archivo temporal + rename) para no corromper datos.
- **Exportar**: hoja, spread o libreta entera a **PDF** (A4 real, vectorial) y a **PNG** (por hoja o spread, a 300 ppp).
  El PDF se arma como SVG (papel, plantilla y tinta en vector; la goma como máscara) y lo imprime Chromium en una ventana oculta sin JavaScript. Los stickers son las únicas imágenes.
  Para pruebas automáticas, `HUELLA_EXPORT_TO=<carpeta>` exporta directo ahí, sin el diálogo de guardar.
- Miniaturas generadas en caché para el navegador de hojas.

---

## 4. Interfaz (inspirada en Obsidian)

Se toma de Obsidian la **estructura visual**, no su funcionalidad de notas.

```
┌──┬────────────────┬──────────────────────────────────────────┬──────────────┐
│R │ EXPLORADOR     │ [Libreta A] [Libreta B ×]                │ HOJAS        │
│i │ ▾ Charlas      ├──────────────────────────────────────────┤ ┌──┐ ┌──┐    │
│b │   ▸ Buck Talk  │                                          │ │1 │ │2 │    │
│b │   ▸ Lecture 2  │      ┌───────────────┬───────────────┐   │ └──┘ └──┘    │
│o │ ▾ Bocetos      │      │               │               │   │ ┌──┐ ┌──┐    │
│n │   ▸ Gatos      │      │   HOJA  A4    │   HOJA  A4    │   │ │3 │ │4 │    │
│  │ ▸ Stickers     │      │   (izq.)      │   (der.)      │   │ └──┘ └──┘    │
│⚙ │                │      │               │               │   │              │
│  │                │      └───────────────┴───────────────┘   │              │
│  │                │   [✒ ✏ 🖍 ⌫]  ● ● ● ● ●   ─ ═ ≡          │              │
├──┴────────────────┴──────────────────────────────────────────┴──────────────┤
│ Vault: Huella · Libreta: Buck Talk · Hojas 4–5 de 24 · 100%      ● guardado │
└─────────────────────────────────────────────────────────────────────────────┘
```

- **Ribbon** (columna de íconos a la izquierda): explorador, búsqueda, stickers, ajustes, cambiar vault.
- **Sidebar izquierda**: árbol del vault. Colapsable.
- **Área central con pestañas**: la libreta abierta en vista spread, sobre un fondo neutro oscuro.
- **Barra de herramientas flotante** (abajo o lateral, minimal): herramientas, colores, grosor. Se puede ocultar.
- **Sidebar derecha**: miniaturas de hojas. Colapsable.
- **Barra de estado**: vault, libreta, página actual, zoom, estado de guardado.
- **Tema oscuro por defecto** (con tema claro), colores via variables CSS, tipografía sans del sistema. Paneles redimensionables.
- Atajos de teclado configurables (`Ctrl+,` o el ícono de teclado en la ribbon): cada comando puede tener varios atajos; si uno ya estaba en uso, pasa al comando nuevo. Se guardan en este equipo, no en el vault. Los tooltips muestran el atajo actual.

---

## 5. Stack técnico propuesto

### 5.1 Base

| Capa | Elección | Por qué |
|---|---|---|
| Shell de escritorio | **Electron** (última estable) | Pedido del proyecto; acceso a FS, multiplataforma. |
| Build / dev | **electron-vite** + **Vite** | HMR rápido para main, preload y renderer en un solo setup. |
| Lenguaje | **TypeScript** (estricto) en main, preload y renderer | Modelo de datos tipado compartido entre procesos. |
| UI | **React 19** | Ecosistema para el shell de la app (sidebars, pestañas, diálogos). |
| Estado | **Zustand** | Simple, sin boilerplate; el estado del canvas se maneja fuera de React. |
| Componentes base | **Radix UI** (primitivos sin estilo) | Menús, diálogos, tooltips accesibles, estilados a gusto. |
| Íconos | **lucide-react** | El mismo estilo de íconos que usa Obsidian. |
| Paleta de comandos | **cmdk** | Paleta tipo `Ctrl+P` lista para usar. |
| Paneles redimensionables | **react-resizable-panels** | Sidebars arrastrables como Obsidian. |
| Estilos | **CSS Modules + variables CSS** | Temas claro/oscuro con variables, como Obsidian. |
| Empaquetado | **electron-builder** | AppImage / .deb (Linux), .dmg, .exe. |

### 5.2 Motor de dibujo

Es la parte crítica. Se recomienda **Canvas 2D nativo + perfect-freehand**, sin un framework gráfico pesado:

| Pieza | Elección | Por qué |
|---|---|---|
| Geometría del trazo | **Trazador propio** (`ink/geometry.ts`) | Cadena de discos unidos por tangentes sobre una línea central suavizada: punta siempre redonda, sin artefactos al levantar el lápiz. Reemplazó a perfect-freehand. |
| Render | **Canvas 2D** con contexto `desynchronized: true` | Latencia mínima; no hace falta un scene graph porque no hay edición de objetos. |
| Entrada | **Pointer Events** + `getCoalescedEvents()` + `getPredictedEvents()` | Presión/inclinación del stylus, todos los puntos intermedios y predicción para reducir latencia percibida. |
| Plantillas | **SVG** generado desde la definición de la plantilla | Nítido en cualquier zoom; se rasteriza una vez como fondo. |
| Rasterizado en segundo plano | **OffscreenCanvas** en un **Web Worker** | Repintar spreads completos y generar miniaturas sin trabar la UI. |
| Exportación PDF | **pdf-lib** | PDF A4 vectorial (los contornos de perfect-freehand se convierten en paths). |

**Arquitectura de capas por hoja:**

1. **Fondo**: plantilla (SVG rasterizado al zoom actual).
2. **Tinta confirmada**: bitmap con todos los trazos ya hechos (incluye borrados). Se repinta solo al cambiar zoom o al cargar.
3. **Tinta en vivo**: canvas superior donde se dibuja el trazo en curso. Al soltar el lápiz, el trazo se "hornea" en la capa 2 y se limpia esta.

**Borrador como goma real:** el borrado se guarda como un trazo más con modo `erase`, que se compone con `globalCompositeOperation = 'destination-out'`. Ventajas: borra parcialmente (como una goma), el formato sigue siendo un log de trazos *append-only*, y "deshacer el último trazo" funciona igual para tinta y borrado.

**¿Por qué no Konva / PixiJS / Fabric?** Están pensados para objetos seleccionables y editables, justamente lo que la app no quiere. Agregan latencia y complejidad sin beneficio. Si en el futuro se necesitara WebGL (libretas enormes, efectos de textura), **PixiJS** sería la opción.

### 5.3 Proceso principal (Electron main)

| Pieza | Elección |
|---|---|
| Acceso a archivos | `node:fs/promises`, siempre desde main (el renderer nunca toca el FS). |
| Escritura segura | **write-file-atomic** |
| Observar el vault | **chokidar** |
| Ajustes de la app / vaults recientes | **electron-store** |
| Papelera del sistema | `shell.trashItem()` |
| Comunicación | IPC tipado vía `contextBridge` (preload). `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. |

---

## 6. Formato de datos en disco

El vault es una carpeta legible a mano:

```
MiVault/
├── .huella/
│   ├── vault.json            # ajustes del vault, paleta, plantilla por defecto
│   └── cache/thumbnails/     # miniaturas (regenerables, se pueden borrar)
├── stickers/                 # biblioteca de stickers (fase 2)
├── Charlas/                  # carpeta normal = carpeta en el explorador
│   └── Buck Talk.huella/     # una libreta = una carpeta con extensión .huella
│       ├── notebook.json     # metadatos + orden de hojas
│       ├── cover.png         # opcional
│       └── pages/
│           ├── 01J8X….json   # una hoja (id ULID), trazos
│           └── …
└── Bocetos/
    └── Gatos.huella/
```

### 6.1 Tipos (TypeScript)

```ts
type Mm = number; // todas las coordenadas en milímetros, origen arriba-izquierda de la hoja

interface Notebook {
  version: 1;
  id: string;                    // ULID
  title: string;
  cover: { kind: 'color'; color: string } | { kind: 'image'; file: string };
  defaultTemplate: TemplateRef;
  pages: string[];               // ids de hoja, en orden
  createdAt: string;             // ISO
  updatedAt: string;
}

interface Page {
  version: 1;
  id: string;
  size: { w: 210; h: 297 };      // A4 vertical, mm
  template: TemplateRef;
  paperColor: string;
  strokes: Stroke[];             // append-only, el orden es el orden de pintado
  stickers?: Sticker[];          // fase 2
}

interface TemplateRef {
  id: 'blank' | 'grid' | 'lined' | 'dots' | 'weekly' | 'cornell' | string;
  options?: Record<string, number | string | boolean>; // p. ej. { spacing: 5 }
}

interface Stroke {
  id: string;
  tool: 'pen' | 'pencil' | 'highlighter' | 'eraser';
  color: string;                 // ignorado para eraser
  size: Mm;                      // diámetro base
  points: [x: Mm, y: Mm, pressure: number][]; // pressure 0..1
  createdAt: number;             // epoch ms
}

interface Sticker {
  id: string;
  file: string;                  // ruta relativa a stickers/
  x: Mm; y: Mm; w: Mm; h: Mm;
  rotation: number;              // grados
}
```

- Los puntos se guardan con 2 decimales para mantener los archivos chicos. Si las hojas crecen mucho, se puede pasar a binario (MessagePack) sin cambiar el modelo.
- El campo `version` permite migraciones futuras.

---

## 7. Estructura del código

```
huella/
├── electron.vite.config.ts
├── package.json
├── src/
│   ├── main/                 # proceso principal
│   │   ├── index.ts          # ventana, menú, ciclo de vida
│   │   ├── vault/            # abrir/crear vault, árbol, watcher
│   │   ├── storage/          # leer/escribir libretas y hojas (atómico)
│   │   ├── export/           # PDF / PNG
│   │   └── ipc.ts            # handlers IPC
│   ├── preload/
│   │   └── index.ts          # API expuesta al renderer (contextBridge)
│   ├── shared/
│   │   └── types.ts          # Notebook, Page, Stroke… + contrato IPC
│   └── renderer/
│       ├── app/              # layout: ribbon, sidebars, pestañas, status bar
│       ├── features/
│       │   ├── explorer/     # árbol del vault
│       │   ├── notebook/     # vista spread, navegación, tapa
│       │   ├── ink/          # motor de dibujo (sin React)
│       │   │   ├── input.ts      # pointer events, presión, palm rejection
│       │   │   ├── renderer.ts   # capas canvas, perfect-freehand
│       │   │   ├── eraser.ts
│       │   │   └── worker.ts     # OffscreenCanvas, miniaturas
│       │   ├── templates/    # definiciones + generador SVG
│       │   ├── toolbar/
│       │   └── commands/     # paleta de comandos, atajos
│       ├── store/            # zustand
│       └── styles/           # variables CSS, temas
└── resources/                # íconos, plantillas por defecto
```

Regla: el módulo `ink/` es TypeScript puro, sin React. React solo monta el `<canvas>` y le pasa herramienta/color; el bucle de dibujo nunca pasa por el render de React.

---

## 8. Requisitos no funcionales

- **Latencia de trazo**: objetivo < 16 ms entre evento de puntero y píxel pintado (un frame a 60 Hz).
- **Apertura de libreta**: < 300 ms para una libreta de 100 hojas (se cargan solo los spreads visibles + vecinos; el resto, lazy).
- **Fluidez**: 60 fps al pasar de página y hacer zoom.
- **Resolución**: render nítido en pantallas HiDPI (`devicePixelRatio`).
- **Integridad**: ningún cierre inesperado debe corromper una hoja (escritura atómica, guardado tras cada trazo con debounce).
- **Offline total**: sin cuentas ni red.
- **Plataformas**: Linux primero (entorno de desarrollo), luego Windows y macOS.

---

## 9. Roadmap

### Fase 0 — Prototipo de tinta (validar la sensación)
- Una ventana Electron con un spread fijo de 2 hojas A4 cuadriculadas.
- Lapicera con presión (perfect-freehand), borrador por área, deshacer último trazo.
- Sin guardado. **Objetivo: que escribir se sienta bien.** Si esto no se siente bien, nada más importa.

### Fase 1 — MVP
- Vault: crear/abrir, explorador lateral, libretas y carpetas.
- Libretas con tapa, agregar/borrar hojas, navegación por spreads.
- Las 6 plantillas, por hoja.
- Herramientas: lapicera, lápiz, resaltador, borrador; paleta de colores; grosores.
- Guardado automático en el formato de la sección 6.
- Interfaz estilo Obsidian: ribbon, sidebars, pestañas, status bar, tema oscuro.

### Fase 2
- ✅ Stickers (biblioteca en `stickers/`, pegar/arrastrar, ubicar, arrancar).
- ✅ Miniaturas de hojas en sidebar derecha (`Ctrl+Shift+B`).
- ✅ Exportar PDF / PNG.
- ✅ Paleta de comandos y atajos configurables.
- ✅ Más colores de hoja (incluidas oscuras), elegidos al crear la libreta.
- ✅ Animación de paso de página.
- ✅ Vista como lienzo con cámara: zoom y desplazamiento fluidos, una o dos hojas, zoom recordado por pestaña.

### Fase 3 (ideas)
- ✅ Plantillas personalizadas por el usuario (trama, separación, márgenes, línea de margen y encabezado).
- ✅ Grano de lápiz: el lápiz deja grano fijo a la hoja (como el diente del papel), igual en la vista, el PNG y el PDF. (Textura de papel: probada y descartada, el papel queda liso.)
- Búsqueda por reconocimiento de escritura (OCR local).

---

## 10. Decisiones (antes "preguntas abiertas")

Resueltas el 2026-12-15:

1. **Deshacer**: se deshace solo el último trazo, una vez. Sin historial.
2. **Qué hojas se ven juntas**: siempre consecutivas, como un libro.
3. **Hardware**: se usa con lápiz Wacom, y es prioridad. Hecho: panel **Lápiz** (ribbon o paleta) con zona de prueba en vivo (presión, inclinación, botones), curva de sensibilidad (firme ↔ suave) y grosor mínimo; la punta de atrás del lápiz borra; cada botón lateral se elige entre mover la hoja, goma o nada (por defecto: abajo mueve, arriba borra). Se guarda en el equipo, no en el vault. Pendiente de probar con la tableta real: que la presión llegue en Wayland y la punta-goma.
4. **Tamaño de hoja**: solo A4.
5. **Stickers**: hechos (fase 2). La imagen de tapa no es un sticker: va con las fotos (`.huella/photos/`), no en la biblioteca.
6. **Orientación**: solo vertical.

Descartado: importar fotos de libretas reales como hojas.
