import { Component, type ReactNode } from 'react';
import i18n from '../i18n';
import { reportError } from '../domains/ops';

interface ErrorScreenProps {
  children: ReactNode;
  /** Short name of the part of the app, in lower case. */
  area: string;
  /** `app` fills the page, `tab` keeps the navigation, `window` covers a failed pop-up. */
  kind: 'app' | 'tab' | 'window';
  onClose?: () => void;
}

/** Keeps a failure inside the part of the app where it happened. */
export class ErrorScreen extends Component<ErrorScreenProps, { error: unknown; failed: boolean }> {
  state = { error: null as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  componentDidCatch(error: unknown) {
    reportError(this.props.area, error);
  }

  retry = () => {
    // After a new release the old files are gone, so only a reload helps.
    const missingFile = this.state.error instanceof Error && /import|module|chunk/i.test(this.state.error.message);
    if (this.props.kind === 'app' || missingFile) window.location.reload();
    else this.setState({ error: null, failed: false });
  };

  close = () => {
    this.setState({ error: null, failed: false });
    this.props.onClose?.();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    const { kind, onClose } = this.props;
    const place = { app: 'min-h-dvh', tab: 'py-16', window: 'fixed inset-0 z-[60] bg-white dark:bg-neutral-950 text-[#050505] dark:text-white' }[kind];
    return (
      <div role="alert" className={`flex flex-col items-center justify-center gap-4 p-6 text-center ${place}`}>
        <h1 className="text-xl font-black">{i18n.t('errorScreen.title')}</h1>
        {kind !== 'app' && <p className="text-sm">{i18n.t('errorScreen.hint')}</p>}
        <button type="button" onClick={this.retry} className="min-h-11 px-6 rounded-xl bg-[#0866FF] text-white font-bold cursor-pointer">{i18n.t('errorScreen.retry')}</button>
        {onClose && <button type="button" onClick={this.close} className="min-h-11 px-6 font-bold cursor-pointer">{i18n.t('common.close')}</button>}
      </div>
    );
  }
}
