import { render } from 'preact';
import './styles.css';
import { App } from './app';
import { loadStore } from './store';
import { registerSW } from 'virtual:pwa-register';

registerSW({ immediate: true });
loadStore().then(() => render(<App />, document.getElementById('app')!));
