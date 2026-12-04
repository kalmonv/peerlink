// Gerado por scripts/build-types.js a partir de node.d.ts — não edite.
// Entry do Node: a mesma API do browser + conversões entre streams do Node e Web Streams.
/// <reference types="node" />
import type { Readable } from 'node:stream';

export * from './index.cjs';
export { default } from './index.cjs';

/** Converte um Web ReadableStream (ex.: incoming.stream) em Readable do Node. */
export declare function toNodeReadable(webStream: ReadableStream<Uint8Array>): Readable;
/** Converte um Readable do Node em Web ReadableStream. */
export declare function fromNodeReadable(nodeStream: Readable): ReadableStream<Uint8Array>;
