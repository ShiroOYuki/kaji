import '@fontsource-variable/noto-sans-tc/index.css';
import './style.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Overlay } from './Overlay';
import { Workbench } from './Workbench';

const overlay = location.hash === '#overlay';
document.documentElement.dataset.view = overlay ? 'overlay' : 'main';
createRoot(document.getElementById('root')!).render(<StrictMode>{overlay ? <Overlay /> : <Workbench />}</StrictMode>);
