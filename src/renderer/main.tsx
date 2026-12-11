import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

import { t as tr } from './i18n';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <div style={{ padding: 40, fontFamily: 'Segoe UI, sans-serif', color: '#e8ecf5', background: '#0d1017', height: '100%' }}>
          <h2>{tr("Se ha producido un error en la interfaz")}</h2>
          <p>{tr("Tus datos están a salvo en la base de datos local. Pulsa el botón para recargar la ventana.")}</p>
          <pre style={{ whiteSpace: 'pre-wrap', opacity: 0.7 }}>{this.state.error.message}</pre>
          <button onClick={() => location.reload()} style={{ padding: '8px 16px', borderRadius: 8 }}>
            {tr("Recargar")}
          </button>
        </div>
      );
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
