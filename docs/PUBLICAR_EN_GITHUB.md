# Cómo publicar Beyblade X Vault en GitHub (paso a paso)

El objetivo: que cualquiera entre en una página, pulse **Descargar** y tenga el programa, sin instalar nada.

## Privacidad: que no aparezca ningún dato tuyo

Hazlo **antes** de subir nada (lo que se sube a GitHub queda público):

- Usa un **correo nuevo** sólo para el proyecto (GitHub, Ko-fi, PayPal) y el alias **Nexer** en todas partes.
- GitHub → *Settings → Emails* → activa **Keep my email addresses private** y **Block command line pushes that expose my email**. Copia el correo anónimo `…@users.noreply.github.com`.
- GitHub Desktop → *File → Options → Git*: nombre `Nexer` y ese correo anónimo (Git guarda nombre y correo en cada cambio que subes).
- Perfil de GitHub y de Ko-fi sin nombre real ni foto personal.
- PayPal: cuenta **Business** con nombre comercial "Nexer" y el correo del proyecto (con una cuenta personal, quien dona puede ver tu nombre real y tu correo).
- Stripe (pagos con tarjeta en Ko-fi): en los datos públicos pon "NEXER" como descriptor del extracto bancario y el correo del proyecto como contacto.
- El código ya está revisado: no contiene correos, nombres reales ni rutas de tu ordenador. Tu colección (`%APPDATA%\Beyblade X Vault`) nunca se sube.

## Una sola vez

1. **Crea una cuenta** en https://github.com (gratis) con el correo del proyecto.
2. **Instala GitHub Desktop** (https://desktop.github.com): es la forma más fácil, sin comandos.
3. En GitHub Desktop: *File → Add local repository* → elige la carpeta `Beyblade x inv` → te dirá que no es un repositorio: pulsa **create a repository**. Nombre sugerido: `beyblade-x-vault`.
4. Pulsa **Publish repository** (déjalo **público** para que la gente pueda descargarlo).
5. Abre `src/shared/appConfig.ts` y rellena:
   - `githubRepo: 'NexerGames/Beyblade-X-Vault'` → activa el aviso de nuevas versiones dentro de la app.
   - Las URL de donación que uses (ver más abajo).
   Guarda, y en GitHub Desktop haz **Commit** + **Push**.

> No se suben tus datos personales: tu colección está en `%APPDATA%\Beyblade X Vault`, fuera de esta carpeta. El archivo `.gitignore` ya excluye `release/`, `node_modules/` y `.devdata/`.

## Cada vez que quieras sacar una versión

1. En GitHub Desktop: *Repository → Open in Command Prompt* y escribe:
   ```
   git tag v1.1.0
   git push origin v1.1.0
   ```
   (cambia el número en cada versión: v1.1.0, v1.2.0…)
2. GitHub compila solo el programa (pestaña **Actions**, tarda ~10 minutos) y crea la página de la versión en **Releases** con:
   - `BeybladeXVault-Portable.exe` (un clic, sin instalar)
   - `BeybladeXVault-Portable-Folder.zip` (versión carpeta / USB)
3. Los usuarios con la app abierta verán un aviso «Hay una nueva versión disponible».

## El enlace de "un clic"

Comparte este enlace (descarga siempre la última versión):

```
https://github.com/NexerGames/Beyblade-X-Vault/releases/latest/download/BeybladeXVault-Portable.exe
```

Y para la página con todas las descargas:

```
https://github.com/NexerGames/Beyblade-X-Vault/releases/latest
```

## Donaciones (plataforma recomendada)

| Plataforma | Por qué | Comisión |
|---|---|---|
| **Ko-fi** (recomendada) | Funciona en casi todo el mundo, acepta tarjeta y PayPal, la gente no necesita cuenta | 0 % en donaciones (sólo la de PayPal/Stripe) |
| GitHub Sponsors | Integrado en GitHub (botón ❤ Sponsor en el repositorio) | 0 % para cuentas personales; requiere solicitud y cuenta Stripe |
| PayPal (enlace paypal.me) | Muy conocido | Comisión de PayPal |

Para Ko-fi: crea la cuenta en https://ko-fi.com, copia tu enlace (p. ej. `https://ko-fi.com/nexer`) y pégalo en `appConfig.ts` en la entrada de Ko-fi. El botón **Apoyar el proyecto** de la app mostrará sólo las plataformas que tengan enlace.

Opcional: crea `.github/FUNDING.yml` con `ko_fi: tu_usuario` y GitHub mostrará un botón *Sponsor* en el repositorio.

## Aviso de Windows (SmartScreen)

Como el ejecutable no está firmado con un certificado de pago, Windows puede mostrar «Windows protegió su PC» la primera vez. Los usuarios deben pulsar **Más información → Ejecutar de todas formas**. Ya se explica en el README. Firmarlo cuesta dinero (certificado de firma de código); no es obligatorio.

## Antes de publicar: aspectos legales (no es asesoramiento jurídico)

- La app ya muestra en el primer arranque, en Ajustes y en el README que es **no oficial, hecha por fans** y **sin relación** con TOMY/Takara Tomy ni Hasbro, y que las marcas pertenecen a sus dueños.
- **No se distribuyen imágenes oficiales**: la app las muestra desde las fuentes públicas cuando hay Internet.
- Los datos del catálogo vienen del Beyblade Wiki con licencia **CC BY-SA 3.0**: hay que mantener la atribución (ya está) y, si alguien reutiliza ese catálogo, debe hacerlo con la misma licencia.
- El nombre contiene la marca "Beyblade". Es habitual en proyectos de fans, pero la opción más prudente es un nombre que no empiece por la marca (p. ej. "Vault for Beyblade X" o "BX Vault"). Si algún titular de derechos lo pidiera, habría que cambiarlo.
- Elige una **licencia** para el código (p. ej. MIT) y añade un archivo `LICENSE`. Sin licencia, legalmente nadie puede reutilizar el código.
- Si tienes dudas concretas, consulta con un profesional.
