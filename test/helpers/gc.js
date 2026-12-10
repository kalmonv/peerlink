import v8 from 'node:v8';
import vm from 'node:vm';

// gc() para medir memória retida, sem --expose-gc na linha de comando.
// Chame dentro do teste, nunca no topo do módulo: setFlagsFromString altera
// flags do V8 do processo inteiro, e fazê-lo enquanto os outros arquivos de
// teste estão sendo carregados (em paralelo) quebrava a coleta deles no vitest.
let gcFn = null;
export function getGc() {
  if (!gcFn) {
    if (typeof globalThis.gc === 'function') {
      gcFn = globalThis.gc;
    } else {
      v8.setFlagsFromString('--expose-gc');
      gcFn = vm.runInNewContext('gc');
    }
  }
  return gcFn;
}
