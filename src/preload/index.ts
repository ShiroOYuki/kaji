import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { CALLS } from '../shared';

const listen = (channel: string) => (fn: (value: unknown) => void) => {
  const on = (_: IpcRendererEvent, value: unknown) => fn(value);
  ipcRenderer.on(channel, on);
  return () => { ipcRenderer.off(channel, on); };
};

contextBridge.exposeInMainWorld('kaji', {
  ...Object.fromEntries(CALLS.map(c => [c, (...args: unknown[]) => ipcRenderer.invoke(c, ...args)])),
  onState: listen('state'),
  onItem: listen('item'),
  onDialog: listen('dialog'),
});
