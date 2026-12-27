/// <reference types="electron-vite/node" />
import type { KajiApi } from './shared';
declare global { interface Window { kaji: KajiApi } }
