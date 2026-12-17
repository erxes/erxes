import { hydrateRoot } from 'react-dom/client';
import { App } from './app';
import type { ProductDetail } from './catalog';
import './styles.css';

const root = document.getElementById('root');
const pageData = document.getElementById('product-detail-data')?.textContent;
const detail: ProductDetail | undefined = pageData ? JSON.parse(pageData) : undefined;
if (root) hydrateRoot(root, <App path={root.dataset.path ?? '/'} clock={Number(root.dataset.clock)} detail={detail} />);
