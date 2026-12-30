import { openFiles } from './open';

interface Launch { files?: readonly FileSystemFileHandle[] }
/** Opens files that come from outside the page: from the system's Open with menu, or shared by another app. */
export function receive() {
  const queue = (window as unknown as { launchQueue?: { setConsumer(use: (l: Launch) => void): void } }).launchQueue;
  queue?.setConsumer(({ files }) => { if (files?.length) void Promise.all(files.map((f) => f.getFile())).then((list) => openFiles(list, true, false, true)); });

  if (!new URLSearchParams(location.search).has('shared')) return;
  history.replaceState(null, '', location.pathname);
  void navigator.serviceWorker?.ready.then(({ active }) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }: MessageEvent<File[]>) => { port1.close(); if (data.length) void openFiles(data, true, false, true); };
    active?.postMessage('shared', [port2]);
  });
}
