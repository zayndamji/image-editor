import { mount } from 'svelte';
import './app.css';
import App from './ui/App.svelte';
import { receive } from './ui/receive';

receive();
mount(App, { target: document.getElementById('app')! });
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js').catch(() => { /* the editor still works, just not offline */ });
}
