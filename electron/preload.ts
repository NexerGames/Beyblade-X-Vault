import { contextBridge, ipcRenderer } from 'electron';

/** Puente mínimo y seguro: la interfaz no tiene acceso a Node ni al sistema de archivos. */
contextBridge.exposeInMainWorld('vault', {
  call: (method: string, args: unknown[]) => ipcRenderer.invoke('vault:call', method, args),
  onProgress: (cb: (msg: string) => void) => {
    const h = (_e: unknown, m: string) => cb(m);
    ipcRenderer.on('vault:progress', h);
    return () => ipcRenderer.removeListener('vault:progress', h);
  },
  onEvent: (cb: (ev: any) => void) => {
    const h = (_e: unknown, ev: any) => cb(ev);
    ipcRenderer.on('vault:event', h);
    return () => ipcRenderer.removeListener('vault:event', h);
  },
});
