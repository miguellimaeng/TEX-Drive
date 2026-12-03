# TEX Drive V2.0

Central multimídia automotiva em PWA para iPad antigo (alvo: iPad 3 / iOS 9.3.6), com navegação GPS, rádios, computador de bordo e gestão do veículo.
Aplicativo independente, inspirado em CarPlay/Android Auto/Waze. Não é um produto Apple nem substitui um navegador homologado.

- App: https://tex-drive.vercel.app
- Estrutura: HTML/CSS/JS estáticos (ES5, sem build) + funções de servidor em `api/` (Vercel).

## Arquivos

| Caminho | Função |
|---|---|
| `index.html` | Estrutura da página |
| `css/app.css` | Estilos |
| `js/app.js` | Aplicação (ES5, `"use strict"`) |
| `js/sw-register.js` | Registro do Service Worker (apenas navegadores que o suportam) |
| `vendor/leaflet/` | Leaflet 1.0.3 hospedado localmente (suporta iOS 7+) |
| `api/*.js` | Funções de servidor: `tile`, `geocode`, `route`, `weather`, `radios` |
| `sw.js`, `manifest.json` | PWA |
| `diagnostic/` | Página de diagnóstico do aparelho |
| `tests/e2e.js` | Teste ponta a ponta (Chromium 1024×768, GPS e rede simulados) |
| `docs/` | Manual, matriz de requisitos, checklist de homologação |

## Por que existe a pasta `api/`

O iOS 9 não confia em certificados HTTPS emitidos após 2021 por várias autoridades (ex.: Let's Encrypt) e não tem CORS/TLS modernos. Para que o iPad fale **apenas com o domínio do próprio app**, mapa, busca, rotas, clima e rádios passam por funções de servidor que repassam a consulta aos serviços abertos (OpenStreetMap, Nominatim, OSRM/FOSSGIS, Open-Meteo, Radio Browser). Se `/api` falhar, o app tenta o endereço direto do serviço.
Os destinos são fixos (não é um proxy aberto) e os mapas usam cache longo na borda, conforme a política de uso dos tiles do OpenStreetMap. Uso pessoal.

## Desenvolvimento

```bash
npx vercel dev            # ou qualquer servidor estático para a interface
NODE_PATH=$(npm root -g) node tests/e2e.js
```

Regras do código: somente ES5 (sem `=>`, `let`, `const`, `async`, template strings, vírgula final em chamadas), sem dependências pesadas, sem WebGL.
