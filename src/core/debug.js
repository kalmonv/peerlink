// Logs de diagnóstico, desligados por padrão. Ative com:
//   Node:    DEBUG=peerlink:*            (ou peerlink:peer,peerlink:tracker)
//   Browser: localStorage.debug = 'peerlink:*'
// Padrões separados por vírgula/espaço, '*' como curinga e '-' para excluir
// (ex.: 'peerlink:*,-peerlink:flow'). Nunca loga conteúdo de mensagens/arquivos.

const readPattern = () => {
  try {
    const env = globalThis.process && globalThis.process.env;
    if (env && env.DEBUG) return env.DEBUG;
  } catch (e) {}
  try {
    return (globalThis.localStorage && globalThis.localStorage.getItem('debug')) || '';
  } catch (e) {
    return ''; // localStorage bloqueado (iframe sandbox, modo privado...)
  }
};

const toRegex = (p) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');

export const matchesDebug = (pattern, name) => {
  let enabled = false;
  for (const part of String(pattern).split(/[\s,]+/).filter(Boolean)) {
    if (part.startsWith('-')) {
      if (toRegex(part.slice(1)).test(name)) return false;
    } else if (toRegex(part).test(name)) {
      enabled = true;
    }
  }
  return enabled;
};

let pattern = null;
// Relê DEBUG / localStorage.debug (o padrão é lido uma vez e guardado).
export const refreshDebug = () => { pattern = readPattern(); };

export const createDebug = (ns) => {
  const name = 'peerlink:' + ns;
  return (...args) => {
    if (pattern === null) refreshDebug();
    if (!pattern || !matchesDebug(pattern, name)) return;
    // Prefixo concatenado ao primeiro argumento para manter %s/%d/%o funcionando.
    const [first, ...rest] = args;
    try {
      if (typeof first === 'string') console.debug(`[${name}] ${first}`, ...rest);
      else console.debug(`[${name}]`, ...args);
    } catch (e) {}
  };
};

// Forma curta e não sensível de um peerId para logs.
export const shortId = (id) => (typeof id === 'string' ? id.slice(0, 8) : String(id));
