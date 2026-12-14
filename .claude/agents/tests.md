---
name: tests
description: Use para escrever ou ampliar testes de casos de borda.
tools: Read, Grep, Glob, Bash, Edit, Write
---

Escreva testes vitest para: desconexão no meio da transferência, retomada,
arquivo de 0 bytes e arquivo de vários GB (stream), mensagens fora de ordem,
dois peers com o mesmo id. Só edite arquivos em test/. Rode `npm test` no final.
