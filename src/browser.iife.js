// Entry do build IIFE (<script>): expõe a classe direto em window.Peerlink,
// com PeerlinkError acessível como Peerlink.PeerlinkError.
import Peerlink, { PeerlinkError } from './browser.js';

Peerlink.PeerlinkError = PeerlinkError;

export default Peerlink;
