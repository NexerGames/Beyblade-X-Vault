import React, { useState } from 'react';
import { ExternalLink, Heart, ShieldAlert, ShieldCheck } from 'lucide-react';
import { call } from '../lib/api';
import { Modal } from './ui';
import { APP_CONFIG, releasesPage } from '../../shared/appConfig';
import { t as tr, LANGUAGES, detectLanguage, getLanguage, setLanguage, type Lang } from '../i18n';


const open = (url: string) => call('shell.openExternal', url).catch(() => {});

/** Aviso legal: proyecto de fans, sin relación con los titulares de Beyblade. */
export function LegalText() {
  return (
    <div className="stack legal">
      <p>
        <b>{tr('Beyblade X Vault es una aplicación no oficial, hecha por fans para fans y sin ánimo de lucro.')}</b>
      </p>
      <p className="legal-privacy">
        <ShieldCheck size={15} /> <b>{tr('Privacidad: todos tus datos son privados. Tu colección, piezas, montajes, builds, precios y lista de deseos se guardan sólo en tu ordenador. La aplicación no tiene cuentas, servidores ni estadísticas de uso, y no envía nada al autor ni a nadie. Sólo se conecta a Internet cuando tú lo pides (actualizar el catálogo o los datos competitivos, ver imágenes o buscar una versión nueva) y únicamente a fuentes públicas.')}</b>
      </p>
      <p>
        {tr(
          'No está afiliada, asociada, autorizada, patrocinada ni respaldada de ninguna forma por TOMY Company, Ltd. (Takara Tomy), Hasbro, Inc. ni por ningún otro titular de derechos de Beyblade (incluidas las productoras del anime, editoriales y distribuidores). No existe ninguna alianza ni relación comercial con ellos.',
        )}
      </p>
      <p>
        {tr(
          'BEYBLADE, BEYBLADE X y todos los nombres de productos, piezas, personajes, logotipos e imágenes relacionados son marcas comerciales y propiedad de sus respectivos titulares. Se mencionan únicamente para identificar los productos de tu colección (uso descriptivo), sin intención de infringir ningún derecho.',
        )}
      </p>
      <p>
        {tr(
          'Las imágenes del catálogo se muestran directamente desde fuentes públicas (Beyblade Wiki y la web oficial de Takara Tomy) y pertenecen a sus autores; la aplicación no las incluye ni las redistribuye. Datos del catálogo: Beyblade Wiki (comunidad Fandom, licencia CC BY-SA 3.0). Datos de torneos: World Beyblade Organization (WBO), recopilados por BEYWATCH.GG.',
        )}
      </p>
      <p>
        {tr(
          'Las donaciones son totalmente voluntarias y sirven sólo para apoyar el desarrollo de esta herramienta gratuita. No compran productos, no desbloquean funciones y no implican ninguna relación con las marcas mencionadas.',
        )}
      </p>
      <p>
        {tr(
          '© 2026 Nexer. Todos los derechos reservados. Puedes descargar las versiones oficiales y usar la aplicación gratis, pero no está permitido copiarla, modificarla, redistribuirla ni reutilizar su código en otras aplicaciones sin permiso por escrito del autor.',
        )}
      </p>
      <p>
        {tr(
          'La aplicación se ofrece «tal cual», sin garantías de ningún tipo. Si eres titular de derechos y quieres que se modifique o retire algún contenido, contacta a través del repositorio del proyecto y se atenderá la solicitud.',
        )}
      </p>
    </div>
  );
}

export function LegalModal({ onClose, firstRun }: { onClose: () => void; firstRun?: boolean }) {
  return (
    <Modal
      title={firstRun ? tr('Antes de empezar') : tr('Aviso legal')}
      icon={<ShieldAlert size={20} color="var(--warn)" />}
      size="lg"
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose}>
          {tr('Entendido')}
        </button>
      }
    >
      <LegalText />
    </Modal>
  );
}

export function DonateModal({ onClose }: { onClose: () => void }) {
  const links = APP_CONFIG.donations.filter((d) => d.url);
  return (
    <Modal title={tr('Apoyar el proyecto')} icon={<Heart size={20} color="#ff2e63" fill="#ff2e63" />} onClose={onClose} footer={<button className="btn" onClick={onClose}>{tr('Cerrar')}</button>}>
      <div className="stack">
        <div>{tr('Beyblade X Vault es gratis y lo mantiene {0} en su tiempo libre. Si te resulta útil, puedes invitarle a un café. ¡Gracias!', APP_CONFIG.author)}</div>
        {links.length ? (
          <div className="stack" style={{ gap: 8 }}>
            {links.map((d) => (
              <button key={d.id} className="donate-option" onClick={() => open(d.url)}>
                <Heart size={16} />
                <div style={{ flex: 1, textAlign: 'left' }}>
                  <b>{d.label}</b>
                  <div className="small muted">{tr(d.hint)}</div>
                </div>
                <ExternalLink size={14} />
              </button>
            ))}
          </div>
        ) : (
          <div className="alert"><div><b>{tr('Próximamente')}</b> · {tr('Las donaciones todavía no están activadas. ¡Gracias por querer apoyar!')}</div></div>
        )}
        <div className="small muted">{tr('Las donaciones son voluntarias, no desbloquean funciones y no tienen relación con Takara Tomy ni Hasbro.')}</div>
      </div>
    </Modal>
  );
}

/** Pie de la barra lateral: donaciones, autor y aviso de proyecto de fans. */
export function SidebarFooter({ version, portable }: { version: string; portable: boolean }) {
  const [donate, setDonate] = useState(false);
  const [legal, setLegal] = useState(false);
  return (
    <div className="sidebar-foot">
      <button className="donate-btn" onClick={() => setDonate(true)}>
        <Heart size={15} fill="currentColor" /> {tr('Apoyar el proyecto')}
        {!APP_CONFIG.donations.some((d) => d.url) && <span className="soon-tag">{tr('Pronto')}</span>}
      </button>
      <div className="foot-line">
        {tr("v")}{version} · <span className="by">{tr("by")} {APP_CONFIG.author}</span>
      </div>
      <button className="fan-made" onClick={() => setLegal(true)} title={tr('Ver aviso legal')}>
        {tr('App no oficial · hecha por fans para fans')}
      </button>
      <div className="foot-line">{portable ? tr('modo portable') : tr('datos en tu carpeta de usuario')}</div>
      {donate && <DonateModal onClose={() => setDonate(false)} />}
      {legal && <LegalModal onClose={() => setLegal(false)} />}
    </div>
  );
}

export { releasesPage };

/** Primera apertura: elegir idioma (se muestra en los cuatro idiomas a la vez). */
export function LanguagePicker({ onDone }: { onDone: () => void }) {
  const suggested = detectLanguage();
  const pick = async (code: Lang) => {
    await call('settings.set', { language: code }).catch(() => {});
    if (code === getLanguage()) {
      setLanguage(code, false);
      onDone();
    } else setLanguage(code); // recarga la interfaz en el idioma elegido
  };
  return (
    <div className="overlay lang-overlay">
      <div className="modal lang-modal">
        <div className="lang-hero">
          <div className="brand-mark" style={{ width: 44, height: 44, fontSize: 22 }}>{tr("X")}</div>
          <div className="lang-title">{tr("Beyblade X Vault")}</div>
          <div className="lang-sub">{tr("Elige tu idioma · Choose your language · 言語を選択 · 选择语言")}</div>
        </div>
        <div className="lang-grid" style={{ padding: 20 }}>
          {LANGUAGES.map((l) => (
            <button key={l.code} className={`lang-option big ${l.code === suggested ? 'active' : ''}`} onClick={() => pick(l.code)}>
              {l.name}
            </button>
          ))}
        </div>
        <div className="small muted" style={{ padding: '0 20px 18px', textAlign: 'center' }}>
          {tr('Podrás cambiarlo cuando quieras en Ajustes.')}
        </div>
      </div>
    </div>
  );
}
