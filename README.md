# Huella

Libretas digitales para escribir a mano. Hojas A4 reales en vista de doble página, con lapicera,
lápiz, fibrón, resaltador y goma, stickers y fotos, plantillas (cuadriculada, rayada, punteada,
agendas…) y la sensación de escribir en papel: lo que escribís queda, y si no te gusta, lo borrás.

Todo vive en una carpeta de tu disco (el *vault*), como en Obsidian: tus libretas son archivos tuyos,
legibles y fáciles de respaldar sin la app.

> La especificación completa está en [SPEC.md](SPEC.md).

---

## Instalación

Las versiones listas para usar están en la sección **Releases** del repositorio
(`Huella-Setup-x.y.z.exe`, `Huella-x.y.z-portable.exe` y `Huella-x.y.z-x86_64.AppImage`).

### Windows

Hay dos opciones:

- **Instalador** — `Huella-Setup-x.y.z.exe`
  1. Descargalo y hacé doble clic.
  2. Windows puede mostrar *"Windows protegió su PC"* (SmartScreen), porque la app no está firmada:
     tocá **Más información → Ejecutar de todos modos**.
  3. Elegí la carpeta de instalación y terminá. Queda en el menú Inicio y en el escritorio.
  4. Para desinstalar: *Configuración → Aplicaciones → Huella → Desinstalar*.

- **Portable** — `Huella-x.y.z-portable.exe`
  No se instala: lo descargás y lo abrís con doble clic (sirve desde un pendrive).
  El primer arranque tarda unos segundos más porque se descomprime.

### Linux (AppImage)

1. Descargá `Huella-x.y.z-x86_64.AppImage`.
2. Dale permiso de ejecución y abrilo:

   ```bash
   chmod +x Huella-*-x86_64.AppImage
   ```

   ```bash
   ./Huella-*-x86_64.AppImage
   ```

3. Las AppImage necesitan **FUSE 2**. Si al abrir aparece `error loading libfuse.so.2`, instalalo:

   | Distribución | Comando |
   |---|---|
   | Arch / Manjaro / Omarchy | `sudo pacman -S fuse2` |
   | Ubuntu 22.04+ / Debian | `sudo apt install libfuse2` (en Ubuntu 24.04+: `libfuse2t64`) |
   | Fedora | `sudo dnf install fuse fuse-libs` |

   Sin instalar nada, también se puede correr así:

   ```bash
   APPIMAGE_EXTRACT_AND_RUN=1 ./Huella-*-x86_64.AppImage
   ```

4. Opcional: para que aparezca en el lanzador de aplicaciones, usá
   [Gear Lever](https://flathub.org/apps/it.mijorus.gearlever) o
   [AppImageLauncher](https://github.com/TheAssassin/AppImageLauncher), o movela a `~/Applications`.

### Primer uso

Al abrir Huella por primera vez, tocá **Abrir o crear un vault** y elegí una carpeta (vacía, para
empezar de cero, o una que ya tenga libretas). Después: `Ctrl+N` crea una libreta, `Ctrl+P` abre la
paleta con todos los comandos y `Ctrl+,` muestra los atajos.

Con tableta gráfica (Wacom u otra), los ajustes del lápiz (presión, botones, puntero en cruceta o
círculo) están en el ícono de la lapicera de la barra izquierda.

---

## Desarrollo

Requisitos: **Node.js 22 o más nuevo** y npm.

```bash
npm install
```

```bash
npm run dev
```

| Script | Qué hace |
|---|---|
| `npm run dev` | Abre la app en modo desarrollo, con recarga en caliente. |
| `npm run build` | Compila main, preload y renderer en `out/`. |
| `npm run start` | Abre la versión compilada. |
| `npm run typecheck` | Chequeo de tipos de TypeScript. |
| `npm run dist:linux` | Genera la AppImage en `dist/`. |
| `npm run dist:win` | Genera el instalador y el portable de Windows en `dist/`. |

### Generar las versiones

- **Linux → AppImage**: `npm run dist:linux` (en Linux).
- **Windows → .exe**: `npm run dist:win`. Se puede compilar en Windows directamente, o desde Linux
  con [Wine](https://www.winehq.org/) instalado (lo usa para poner el ícono y los datos del `.exe`).

Los ejecutables no están firmados digitalmente, por eso Windows muestra el aviso de SmartScreen.

### Estructura

```
src/
  main/       proceso principal de Electron: vault, archivos, exportación
  preload/    puente seguro entre la app y el disco (window.huella)
  renderer/   la interfaz (React): libreta, motor de tinta, stickers, plantillas
  shared/     tipos compartidos
build/        íconos de la app
```

Hecho con Electron, electron-vite, React, TypeScript y zustand.
