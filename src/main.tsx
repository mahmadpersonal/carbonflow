import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { applyThemeToDocument, getStoredTheme } from './lib/theme.ts';
import './index.css';

applyThemeToDocument(getStoredTheme());

createRoot(document.getElementById('root')!).render(<App />);
