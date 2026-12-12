# Beyblade X Vault — Manual detallado y desarrollo

Guía completa de uso (en español) y documentación técnica. La presentación de la app está en el [README](../README.md).

## 1. Ejecutables

Tras compilar (`npm run dist`) en la carpeta `release/`:

| Archivo | Qué es | Dónde guarda los datos |
|---|---|---|
| `BeybladeXVault-Portable.exe` | Un único `.exe` portable. No se instala. | `%APPDATA%\Beyblade X Vault\` (persistente). Puedes mover el `.exe` a cualquier carpeta sin perder nada. |
| `BeybladeXVault-Portable-Folder.zip` | Carpeta completa del programa. Descomprímela y ejecuta `Beyblade X Vault.exe`. | En la subcarpeta `BeybladeXVault-Data\` junto al ejecutable. Copia la carpeta entera para llevarla a otro PC o a un USB. |

Diferencias:

- **Exe único**: más cómodo; al arrancar se descomprime en una carpeta temporal (tarda unos segundos), pero **los datos nunca van a la carpeta temporal**: siempre a `%APPDATA%\Beyblade X Vault`.
- **Carpeta ZIP**: arranque más rápido y datos *junto al programa* (modo portable real). Si borras o renombras `BeybladeXVault-Data`, el programa usa `%APPDATA%` en su lugar.
- Puedes activar el modo portable con el exe único creando una carpeta llamada `BeybladeXVault-Data` junto al `.exe`.

No requiere Docker, Python, servidores ni terminales. Requiere Windows 10/11 x64.

## 2. Uso rápido

- **Añadir pack** (`Ctrl+N`): busca el producto en el catálogo (nombre, código `BX-01`, `F9580`… o Beyblade que contiene), revisa las piezas que trae tu caja, añade fecha/precio si quieres y pulsa **Añadir a mi colección**. Se crean las unidades físicas (`WR-001`, `R570-001`, `BIT-B-001`…) y se guarda el montaje original.
- Si no está en el catálogo: **Añadir pack manualmente** (opcionalmente «Guardar también en el catálogo»).
- **Mi colección**: cuadrícula, lista o tabla; filtros por marca, serie, tipo, Blade/Ratchet/Bit, fecha, estado, etiquetas, favoritos y «sólo modificados».
- **Ficha de un Beyblade**: compara *Montaje original de fábrica* y *Montaje actual* (las ranuras distintas se resaltan), **Cambiar** pieza por ranura, **Intercambiar con otro**, **Desmontar** y **Restaurar montaje original**.
  - Si una pieza está montada en otro Beyblade o reservada por una build, la app avisa y pide confirmación.
  - La restauración comprueba cada pieza original y, si se vendió/perdió, ofrece otra unidad libre de la misma pieza.
  - El original no se puede modificar. Si lo registraste mal, **Corregir registro** crea una versión nueva y conserva la anterior.
- **Inventario de piezas**: todas las unidades físicas con estado (Libre, Montada, Reservada, Vendida, Perdida, Dañada), pack de origen, color, ubicación y notas. Vista **Disponibilidad** agrupada por pieza.
- **Build Lab** (`Ctrl+B`): builds **teóricas** (no bloquean nada) o **activas** (reservan unidades concretas; dos builds nunca reservan la misma). Comparador, aviso de piezas compartidas, resultados de batalla y «Montar en un Beyblade».
- **Buscador global** (`Ctrl+K` o `/`): «Hexa», «9-60», «Wizard Rod», «Ball», «BIT-B-001», colores…
- **Identificar piezas**: galería visual de Bits, Ratchets y Blades con abreviaturas, descripción, packs y unidades que tienes.
- **Historial**: todo queda registrado (fecha, acción, Beyblade, piezas, antes/después). Filtrable por Beyblade.

Atajos: `Ctrl+K` buscar · `Ctrl+N` añadir pack · `Ctrl+B` nueva build · `Ctrl+1…9` secciones · `Ctrl+,` ajustes · `Esc` cerrar.

## 2b. Competitivo

Pestaña **Competitivo**: qué combinaciones ganan en los torneos y si tú puedes montarlas.

- **Fuente:** resultados públicos de torneos de la **World Beyblade Organization (WBO)**, el circuito competitivo organizado por la comunidad, recopilados por [BEYWATCH.GG](https://beywatch.gg) (que agrega el hilo *Winning Combinations* de la WBO, WBO Leagues y MetaBeys). Takara Tomy y Hasbro no publican resultados de sus torneos en un formato consultable.
- **No se inventa ni se recalcula nada:** top cuts, victorias, % de 1.º puesto, uso y tier se muestran tal como los publica la fuente. Cada torneo enlaza a su resultado original en la WBO para comprobarlo.
- **Periodos:** últimos 30 días, 90 días e histórico. Pestañas: Combinaciones, Blades (tier list), Torneos recientes (con el top 3 de cada uno) y una explicación de cada dato.
- **Cruce con tu inventario:** «Puedes montarlo ya» (todas las piezas libres), «Tienes las piezas (en uso)» o «Te falta: …». El botón **Build** crea una build teórica en el Build Lab (no bloquea piezas).
- **Actualizar datos:** unas 9 peticiones por actualización, con pausas; los datos quedan guardados para usarlos sin Internet. La app incluye una instantánea inicial. Si la actualización automática del catálogo está activada, también actualiza estos datos.
- Limitación: los torneos sólo publican su top 3, así que las cifras comparan lo que llega arriba, no todo lo que se juega.

## 3. Actualizar el catálogo

**Actualizar catálogo** → botón **Actualizar catálogo**:

1. Comprueba la conexión.
2. Consulta cada fuente activa (si una falla, las demás continúan).
3. Compara con el catálogo local y muestra: nuevos, modificados, conflictos (elementos que editaste tú), pendientes de verificar y elementos que no se pudieron consultar.
4. Tú aceptas o rechazas (individualmente o en bloque). Al aceptar un producto se incorporan también sus Beyblades y piezas.
5. **Antes de aplicar se crea una copia de seguridad automática.** Nunca se elimina nada y la colección personal no se toca. Lo rechazado no vuelve a proponerse salvo que la fuente lo cambie.

Actualización automática (desactivada por defecto): al iniciar, semanal o mensual (Ajustes o en la propia pantalla).

**Descargar imágenes para uso offline** guarda las imágenes del catálogo dentro de la base de datos.

Si una fuente deja de funcionar: **Catálogo global → Importar JSON / CSV** (formato en [docs/FORMATO_CATALOGO.md](FORMATO_CATALOGO.md)), o añade/edita productos, Beyblades y piezas a mano.

## 4. Fuentes de información

| Fuente | Acceso | Qué aporta | Limitaciones |
|---|---|---|---|
| **Beyblade Wiki (Fandom)** `beyblade.fandom.com` | API pública MediaWiki (`api.php`), con pausas entre peticiones | Montajes oficiales (Blade/Lock Chip/Main/Assist/Over/Metal Blade, Ratchet, Bit, piezas integradas), códigos Takara Tomy **y** Hasbro, nombres Hasbro, fechas, precios, packs (Random Boosters con variantes, Deck Sets, Dual Packs, Multipacks…), descripciones y estadísticas de piezas, imágenes | Contenido comunitario (CC BY-SA 3.0): cada elemento conserva su página de origen. Las categorías se descubren dinámicamente, así que las temporadas nuevas se incluyen solas. Algunas piezas sin página propia quedan *pendientes de verificar*. |
| **Takara Tomy — web oficial** `beyblade.takaratomy.co.jp/beyblade-x/lineup/` | Página pública del listado (permitida por su `robots.txt`), una lectura por actualización | Código, nombre japonés, categoría, precio, fecha de venta e imagen oficiales; detecta productos nuevos antes que el wiki | No publica montajes: los productos que sólo aparecen aquí quedan *pendientes de verificar*. Los códigos `-00` se reutilizan para artículos de evento y se ignoran. Si cambian el diseño de la web, la fuente falla de forma aislada. |
| Hasbro | Evaluada y descartada | — | Sin API ni listado estable; contenido dinámico protegido. Los datos Hasbro se obtienen del wiki. |

No se usan métodos para saltarse protecciones, captchas ni autenticaciones. Para fechas, precios y nombre japonés de productos japoneses manda la web oficial.

El catálogo inicial incluido (`resources/catalog-seed.json`) se generó ejecutando **el mismo motor de sincronización** contra estas fuentes (`npm run seed`); no contiene datos inventados.

## 5. Copias de seguridad

- Cada cambio se guarda al instante en SQLite (modo WAL).
- **Copia automática** al abrir la app (diaria por defecto; configurable: desactivada / cada apertura / diaria / semanal). Se conservan las N últimas automáticas; las manuales nunca se borran.
- **Copia automática obligatoria** antes de aplicar actualizaciones del catálogo, importar catálogos, restaurar copias o importar exportaciones.
- **Ajustes → Copias de seguridad**: crear copia ahora, elegir carpeta (otra unidad, USB, carpeta en la nube), restaurar (de la lista o desde un archivo `.db`), comprobar integridad.
- La restauración valida el archivo (integridad SQLite, versión y tablas), guarda una copia del estado actual y, si algo falla, vuelve automáticamente al estado anterior.
- **Exportación completa JSON** (con o sin imágenes) e **importación** (reconstruye la base de datos). **CSV** de packs, Beyblades, inventario, builds e historial (`;` + UTF-8 con BOM para Excel).

Las copias son archivos `.db` normales: `beyblade-x-vault_AAAAMMDD-HHMMSS_motivo.db`.

## 6. Arquitectura

- **Electron 45** (Node 24 + Chromium) con **SQLite nativo** (`node:sqlite`, SQLite 3.54): sin módulos nativos que compilar.
  *Se eligió Electron en lugar de Tauri 2 porque el equipo no tenía Rust ni las herramientas C++ de Visual Studio (requieren administrador y ~6 GB); decisión confirmada por el usuario.*
- **React 19 + TypeScript + Vite** para la interfaz; CSS propio con tema oscuro (por defecto) y claro.
- `src/core/` — toda la lógica (sin dependencias de Electron): esquema y migraciones, servicios (catálogo, colección, inventario, montajes, builds, historial, copias), motor de sincronización y fuentes.
- `electron/` — proceso principal: rutas de datos, IPC con lista blanca, protocolo `vault-img://` para las imágenes guardadas en SQLite, ventana aislada (`contextIsolation`, `sandbox`, sin Node en la interfaz).
- `src/renderer/` — interfaz.

### Base de datos

Catálogo global y colección personal están separados:

- Catálogo: `brands`, `catalog_sources`, `catalog_parts` (+ vistas `blade_catalog`, `ratchet_catalog`, `bit_catalog`), `catalog_beyblades`, `catalog_beyblade_parts` (montaje oficial), `catalog_products`, `product_components`, `catalog_sync_history`, `catalog_sync_staging`, `catalog_rejections`.
- Colección: `collection_packs`, `collection_beyblades`, `physical_pieces`, `original_configurations` + `original_configuration_components`, `current_configurations`, `builds`, `build_components`, `reservations`, `battle_results`, `history_events`, `tags`, `entity_tags`, `images`, `settings`, `backups`.

Garantías a nivel de base de datos:

- `current_configurations.piece_id` es **UNIQUE**: una pieza física no puede estar montada en dos sitios.
- `reservations.piece_id` es **UNIQUE**: dos builds no reservan la misma unidad.
- Disparadores que **impiden modificar o borrar** el montaje original (las correcciones crean versiones nuevas).
- Disparador que impide montar piezas vendidas o perdidas; claves foráneas activas.
- Todas las operaciones de montaje son transaccionales (todo o nada).

Las ranuras son genéricas (`blade`, `ratchet_blade`, `lock_chip`, `main_blade`, `over_blade`, `metal_blade`, `assist_blade`, `ratchet`, `ratchet_bit`, `bit`), así que las generaciones futuras de Beyblade X caben sin rediseñar la base de datos. Las migraciones se versionan (`PRAGMA user_version`).

## 7. Desarrollo

```powershell
npm install
npm run dev        # Vite + Electron en desarrollo (datos en .devdata/)
npm test           # pruebas automatizadas (Vitest)
npm run typecheck
npm run seed       # regenera el catálogo inicial desde las fuentes reales
npm run dist       # genera release/ (exe portable + zip)
```

Pruebas de interfaz sobre la app real (modo desarrollo, requieren `npm run build`): `node tests/e2e/flows.mjs <carpeta>`, `smoke.mjs`, `competitive.mjs`, `i18n.mjs`, `lang-audit.mjs <en|ja|zh>`, `image-audit.mjs` y `security.mjs`. El ejecutable final lleva los fusibles de Electron activados, que bloquean la depuración remota; por eso las pruebas automáticas se ejecutan en modo desarrollo.

### Privacidad y seguridad

Sin servidores, sin cuentas y sin telemetría: todo ocurre en el ordenador de cada usuario y los datos quedan en un archivo SQLite local. Sólo hay conexiones cuando el usuario actualiza datos, ve imágenes del catálogo o se comprueba si hay versión nueva, y siempre directamente a fuentes públicas (Beyblade Wiki, Takara Tomy, BEYWATCH.GG, imágenes del wiki y GitHub). Nunca se envía nada al desarrollador. La interfaz está aislada y sólo puede usar archivos que el usuario elija en un diálogo del sistema o los de la carpeta de la propia app.

## 8. Funciones pendientes / futuras

- Reconocimiento de piezas por foto: la arquitectura está preparada (fotos en `images`, piezas con imagen de referencia; un módulo sólo tendría que devolver candidatos `part_id` + confianza), pero no hay IA en esta versión.
- Firma digital del ejecutable (Windows SmartScreen puede avisar la primera vez: «Más información → Ejecutar de todas formas»).
- Valor de mercado automático: no se implementa a propósito para no inventar precios; el valor estimado es manual.
