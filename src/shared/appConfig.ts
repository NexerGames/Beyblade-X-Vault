/**
 * Configuración pública de la aplicación (autor, repositorio y donaciones).
 * Para publicar: rellena githubRepo y las URL de donación que uses. Lo que quede vacío no se muestra.
 */
export const APP_CONFIG = {
  author: 'Nexer',
  /** Repositorio de GitHub en formato "usuario/repositorio" (activa el aviso de nuevas versiones). */
  githubRepo: 'NexerGames/Beyblade-X-Vault',
  /** Plataformas de donación. Deja la URL vacía en las que no uses. */
  donations: [
    { id: 'kofi', label: 'Ko-fi', url: 'https://ko-fi.com/nexergames', hint: 'Donación con tarjeta, única o mensual' },
    { id: 'github', label: 'GitHub Sponsors', url: '', hint: 'Directamente desde GitHub' },
    { id: 'paypal', label: 'PayPal', url: '', hint: 'Donación única con PayPal' },
  ],
} as const;

export const releasesPage = () => (APP_CONFIG.githubRepo ? `https://github.com/${APP_CONFIG.githubRepo}/releases/latest` : null);
