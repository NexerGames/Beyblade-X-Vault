# Formato de catálogo de Beyblade X Vault

Sirve para actualizar el catálogo **sin modificar el código**: si una fuente automática deja de funcionar, o quieres añadir productos en bloque, prepara un archivo y usa **Catálogo global → Importar JSON / CSV**.

Reglas al importar (iguales que en la actualización automática):

- Se crea una copia de seguridad antes de aplicar.
- **Nunca se borra nada** del catálogo, y la colección personal (packs, piezas físicas, montajes originales) no se toca.
- Los elementos que editaste tú aparecen como *conflicto* y sólo se sobrescriben si los aceptas.
- Puedes elegir entre «Importar y revisar cambios» (van a la pantalla *Actualizar catálogo*) o «Importar y aplicar».
- Los duplicados se evitan por `uid`; si falta, por nombre (piezas y Beyblades) o por marca + código (productos).

## 1. JSON

```json
{
  "format": "beyblade-x-vault-catalog",
  "version": 1,
  "generatedAt": "2026-12-11T00:00:00Z",
  "source": { "key": "mi-lista", "name": "Mi lista de productos" },
  "parts": [
    { "kind": "bit", "name": "Hexa", "abbreviation": "H", "system": "BX", "type": "Balance" }
  ],
  "beyblades": [
    {
      "name": "WizardRod 5-70DB",
      "westernName": "Wand Wizard 5-70DB",
      "system": "BX",
      "parts": { "blade": "WizardRod", "ratchet": "5-70", "bit": "Disk Ball" }
    }
  ],
  "products": [
    {
      "brand": "takara_tomy",
      "code": "BX-03",
      "name": "BX-03 Starter WizardRod 5-70DB",
      "productType": "starter",
      "releaseDate": "2023-07-15",
      "region": "Japón (Takara Tomy)",
      "contents": [ { "beyblade": "WizardRod 5-70DB" } ]
    }
  ]
}
```

> El ejemplo es ilustrativo del formato: comprueba siempre los datos con la caja o una fuente fiable.

### Campos

**parts[]** — `kind` (obligatorio): `blade`, `ratchet_blade`, `lock_chip`, `main_blade`, `over_blade`, `metal_blade`, `assist_blade`, `ratchet`, `ratchet_bit`, `bit`, `other`. `name` (obligatorio). Opcionales: `uid`, `abbreviation`, `jpName`, `westernName` (nombre Hasbro), `aliases` (lista), `system` (`BX`/`UX`/`CX`), `type`, `spin`, `weightG`, `description`, `stats` (objeto numérico: `attack`, `defense`, `stamina`, `dash`, `burst`…), `firstProductCode`, `releaseJp`, `releaseWest`, `imageUrl`, `sourceRef`, `sourceUrl`, `incomplete` (true = pendiente de verificar).

**beyblades[]** — `name` (obligatorio) y `parts`: objeto *ranura → pieza*. La pieza puede indicarse por `uid` (`"bit:hexa"`) o por nombre (`"Hexa"`); si no existe se crea como pendiente de verificar. Opcionales: `uid`, `westernName`, `jpName`, `system`, `type`, `spin`, `colorVariant`, `description`, `imageUrl`, `sourceRef`, `sourceUrl`, `incomplete`.

**products[]** — `name` y `brand` (`takara_tomy` | `hasbro` | `other`) obligatorios. `productType`: `single`, `starter`, `booster`, `random_booster`, `multipack`, `dual_pack`, `deck_set`, `battle_set`, `other`. `contents[]`: `{ "beyblade": nombre|uid, "variant": "05", "random": true, "quantity": 1 }` o `{ "part": uid, "quantity": 2 }`. Opcionales: `uid`, `code`, `jpName`, `series`, `system`, `region`, `releaseDate` (AAAA-MM-DD), `priceText`, `imageUrl`, `officialUrl`, `sourceRef`, `sourceUrl`, `incomplete`.

Los códigos acabados en `-00` (BX-00, UX-00, CX-00) los reutiliza Takara Tomy para artículos de evento distintos, así que **no se usan como identificador único**.

La opción **Catálogo → Exportar** genera exactamente este formato con todo tu catálogo.

## 2. CSV

Una fila por cada Beyblade incluido en un producto (separador `;` o `,`, UTF-8):

```
marca;codigo;producto;tipo_producto;fecha_lanzamiento;region;beyblade;nombre_hasbro;blade;ratchet;bit;lock_chip;main_blade;assist_blade;variante;imagen;precio;notas
Hasbro;F0000;Mi Starter;starter;2025-01-01;EE. UU.;Mi Bey 1-60F;;WizardRod;1-60;Flat;;;;;;;
```

- Obligatorias: `marca` (Takara Tomy / Hasbro / otra) y `producto`.
- Columnas de ranura admitidas: `blade`, `ratchet_blade`, `lock_chip`, `main_blade`, `over_blade`, `metal_blade`, `assist_blade`, `ratchet`, `ratchet_bit`, `bit`.
- Varias filas con el mismo `codigo` forman un único producto (por ejemplo, un Dual Pack).
- Una fila sin `beyblade` registra sus piezas como piezas sueltas del producto.
- `variante` (01, 02…) marca el contenido como aleatorio (Random Booster).
