import './i18n';
import {createRoot} from 'react-dom/client';
import App from './App';
import { ErrorScreen } from './components/ErrorScreen';
import { ThemeProvider } from './lib/theme';
import { reportUncaughtErrors } from './domains/ops';
import './index.css';

reportUncaughtErrors();

createRoot(document.getElementById('root')!).render(<ThemeProvider><ErrorScreen area="app" kind="app"><App /></ErrorScreen></ThemeProvider>);
