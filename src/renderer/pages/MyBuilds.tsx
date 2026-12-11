import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FlaskConical, Lock, Plus, Star, Trophy } from 'lucide-react';
import { call } from '../lib/api';
import { useData } from '../lib/hooks';
import { Empty, FavButton, Loading, useErrorHandler } from '../components/ui';
import { ExplodedView } from '../components/Exploded';
import { STRATEGIES, STRATEGY_LABEL } from '../../shared/constants';
import { t as tr } from '../i18n';

/** Galería de tus builds con su vista despiezada. El Build Lab es para crearlas y editarlas. */
export function MyBuildsPage() {
  const navigate = useNavigate();
  const onError = useErrorHandler();
  const [favorite, setFavorite] = useState(false);
  const [strategy, setStrategy] = useState('');
  const [onlyBuildable, setOnlyBuildable] = useState(false);
  const { data, loading } = useData(() => call('builds.list', { favorite: favorite || undefined, strategy: strategy || undefined }), [favorite, strategy]);
  const list = (data ?? []).filter((b) => !onlyBuildable || b.buildable);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr('Mis builds')}</h1>
          <div className="subtitle">{tr('Tus combinaciones guardadas, pieza a pieza.')}</div>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => navigate('/builds')}>
            <FlaskConical size={15} /> {tr('Abrir Build Lab')}
          </button>
          <button className="btn primary" onClick={() => navigate('/builds?nueva=1')}>
            <Plus size={16} /> {tr('Nueva build')}
          </button>
        </div>
      </div>
      <div className="toolbar">
        <select className="input" value={strategy} onChange={(e) => setStrategy(e.target.value)}>
          <option value="">{tr('Todas las estrategias')}</option>
          {STRATEGIES.map((s) => (
            <option key={s} value={s}>
              {tr(STRATEGY_LABEL[s])}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} /> {tr('Favoritas')}
        </label>
        <label className="check">
          <input type="checkbox" checked={onlyBuildable} onChange={(e) => setOnlyBuildable(e.target.checked)} /> {tr('Sólo las que puedo montar')}
        </label>
      </div>
      {loading && !data ? (
        <Loading />
      ) : !list.length ? (
        <Empty icon={<FlaskConical size={24} />} title={tr('Todavía no hay builds')} action={<button className="btn primary" onClick={() => navigate('/builds?nueva=1')}>{tr('Crear build')}</button>}>
          {tr('Crea una en el Build Lab o guarda una combinación desde la pestaña Competitivo.')}
        </Empty>
      ) : (
        <div className="mybuilds">
          {list.map((b) => (
            <div key={b.id} className="mybuild-card" onClick={() => navigate(`/builds/${b.id}`)}>
              <ExplodedView size="sm" labels={false} parts={b.components.map((c) => ({ slot: c.slot, name: c.partName, abbreviation: c.abbreviation, imageId: c.imageId, imageUrl: c.imageUrl }))} />
              <div className="mybuild-body">
                <div className="row nowrap">
                  <span className="mybuild-name ellipsis" style={{ flex: 1 }}>
                    {b.name}
                  </span>
                  <FavButton value={b.favorite} onChange={(v) => call('builds.setFavorite', b.id, v).catch(onError)} />
                </div>
                <div className="small muted ellipsis">{b.configText}</div>
                <div className="row" style={{ gap: 6 }}>
                  <span className="badge">{tr(STRATEGY_LABEL[b.strategy as keyof typeof STRATEGY_LABEL])}</span>
                  {b.mode === 'active' ? (
                    <span className="badge reserved">
                      <Lock size={11} /> {tr('Activa')}
                    </span>
                  ) : (
                    <span className="badge accent">{tr('Teórica')}</span>
                  )}
                  {b.buildable ? <span className="badge ok">{tr('Tienes las piezas')}</span> : <span className="badge danger">{tr('Te faltan piezas')}</span>}
                  {b.record.total > 0 && (
                    <span className="badge ok">
                      <Trophy size={11} /> {Math.round((b.record.winRate ?? 0) * 100)}%
                    </span>
                  )}
                  {b.favorite && <Star size={13} fill="var(--warn)" color="var(--warn)" />}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
