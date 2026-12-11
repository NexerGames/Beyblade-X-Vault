import React from 'react';
import { call } from '../lib/api';
import { useData } from '../lib/hooks';
import { fmtMoney, kindLabel, productTypeLabel, stateLabel } from '../lib/format';
import { Bars, Loading } from '../components/ui';

import { t as tr } from '../i18n';

export function StatsPage() {
  const { data } = useData(() => call('app.statistics'), []);
  if (!data) return <div className="page"><Loading /></div>;
  const b = data.battles ?? {};
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr("Estadísticas")}</h1>
          <div className="subtitle">{tr("Resumen de tu colección, gasto e inventario")}</div>
        </div>
      </div>
      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <div className="card stat">
          <div className="stat-label">{tr("Gasto registrado")}</div>
          <div className="stat-value" style={{ fontSize: 22 }}>
            {data.spend.length ? data.spend.map((s: any) => fmtMoney(s.total, s.currency)).join(' + ') : '—'}
          </div>
          <div className="stat-foot">{data.spend.reduce((n: number, s: any) => n + s.n, 0)} {tr("packs con precio")}</div>
        </div>
        <div className="card stat">
          <div className="stat-label">{tr("Valor estimado (manual)")}</div>
          <div className="stat-value" style={{ fontSize: 22 }}>
            {data.value.length ? data.value.map((s: any) => fmtMoney(s.total, s.currency)).join(' + ') : '—'}
          </div>
          <div className="stat-foot">{tr("Sólo los valores que introduces tú; no se inventan precios")}</div>
        </div>
        <div className="card stat">
          <div className="stat-label">{tr("Combates registrados")}</div>
          <div className="stat-value">{b.n ?? 0}</div>
          <div className="stat-foot">
            {b.w ?? 0} {tr("victorias ·")} {b.l ?? 0} {tr("derrotas ·")} {b.d ?? 0} {tr("empates")}
          </div>
        </div>
        <div className="card stat">
          <div className="stat-label">{tr("Estado de las piezas")}</div>
          <div className="stat-foot">
            {data.pieceStates.map((s: any) => (
              <div key={s.label}>
                {stateLabel(s.label)}: <b>{s.value}</b>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="grid cols-3">
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Packs por marca")}</h3>
          </div>
          <Bars rows={data.byBrand} />
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Packs por tipo")}</h3>
          </div>
          <Bars rows={data.byType.map((r: any) => ({ label: productTypeLabel(r.label), value: r.value }))} />
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Piezas por tipo")}</h3>
          </div>
          <Bars rows={data.byKind.map((r: any) => ({ label: kindLabel(r.label), value: r.value }))} />
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Piezas que más tienes")}</h3>
          </div>
          <Bars rows={data.topParts} />
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Piezas más usadas en builds")}</h3>
          </div>
          <Bars rows={data.buildParts} />
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Compras por mes")}</h3>
          </div>
          <Bars rows={data.byMonth} />
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Tiendas")}</h3>
          </div>
          <Bars rows={data.stores} />
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Series")}</h3>
          </div>
          <Bars rows={data.bySeries} />
        </div>
      </div>
    </div>
  );
}
