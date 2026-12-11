import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Search } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced } from '../lib/hooks';
import { Loading, useErrorHandler, useToast } from '../components/ui';
import { HistoryTimeline } from '../components/HistoryTimeline';
import { HISTORY_ACTION_LABEL } from '../../shared/constants';

import { t as tr } from '../i18n';

export function HistoryPage() {
  const [params] = useSearchParams();
  const [beybladeId, setBeybladeId] = useState<number | ''>(Number(params.get('beyblade')) || '');
  const [action, setAction] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 200);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [limit, setLimit] = useState(100);
  const { data: beys } = useData(() => call('collection.beyblades', {}), []);
  const { data, loading } = useData(() => call('history.list', { beybladeId: beybladeId || undefined, action: action || undefined, search: dq || undefined, from: from || undefined, to: to || undefined, limit }), [beybladeId, action, dq, from, to, limit]);
  const toast = useToast();
  const onError = useErrorHandler();
  const exportCsv = async () => {
    const file = await call('dialog.save', { defaultPath: 'beyblade-x-historial.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] });
    if (!file) return;
    try {
      await call('data.exportCsv', 'history', file);
      toast('ok', tr("Historial exportado"));
    } catch (e) {
      onError(e);
    }
  };
  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="page-head">
        <div>
          <h1>{tr("Historial")}</h1>
          <div className="subtitle">{tr("Registro automático de todo lo que ocurre en tu colección ·")} {data?.total ?? 0} {tr("eventos")}</div>
        </div>
        <div className="actions">
          <button className="btn" onClick={exportCsv}>
            <Download size={15} /> {tr("Exportar CSV")}
          </button>
        </div>
      </div>
      <div className="filters">
        <div className="input-icon" style={{ minWidth: 240 }}>
          <Search size={14} />
          <input className="input" placeholder={tr("Buscar en el historial…")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" value={beybladeId} onChange={(e) => setBeybladeId(Number(e.target.value) || '')}>
          <option value="">{tr("Todos los Beyblades")}</option>
          {(beys ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select className="input" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">{tr("Todas las acciones")}</option>
          {Object.entries(HISTORY_ACTION_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {tr(v)}
            </option>
          ))}
        </select>
        <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} title={tr("Desde")} />
        <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} title={tr("Hasta")} />
      </div>
      <div className="panel">
        {loading && !data ? <Loading /> : <HistoryTimeline items={data?.items ?? []} />}
        {data && data.total > data.items.length && (
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn" onClick={() => setLimit(limit + 200)}>
              {tr("Cargar más (")}{data.total - data.items.length} {tr("restantes)")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
