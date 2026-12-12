import { render } from 'preact';
import { PopupApp } from './PopupApp';
import './popup.css';

const root = document.getElementById('popup-root');
if (root) {
  render(<PopupApp />, root);
}
