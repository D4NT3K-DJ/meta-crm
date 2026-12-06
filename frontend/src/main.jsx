import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.jsx';
import './index.css';

// Registro silencioso con estrategia autoUpdate para aplicar nuevas versiones automáticamente
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    // Verifica actualizaciones cada 30 minutos mientras la app permanece abierta
    setInterval(() => {
      registration.update().catch(() => {});
    }, 30 * 60 * 1000);
  },
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
