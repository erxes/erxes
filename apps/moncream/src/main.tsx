import { hydrateRoot } from 'react-dom/client';
import { App } from './app';
import './styles.css';
import './moncream-theme.css';

const root = document.getElementById('root');
if (root) hydrateRoot(root, <App path={root.dataset.path ?? '/'} renderClock={Number(root.dataset.clock)} />);