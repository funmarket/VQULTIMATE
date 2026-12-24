import './i18n';
import {createRoot} from 'react-dom/client';
import App from './App';
import { ErrorScreen } from './components/ErrorScreen';
import { ThemeProvider } from './lib/theme';
import './index.css';

createRoot(document.getElementById('root')!).render(<ThemeProvider><ErrorScreen><App /></ErrorScreen></ThemeProvider>);
