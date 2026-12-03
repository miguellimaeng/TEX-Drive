# Matriz de requisitos e checklist de homologação — V2.1

Legenda: **Impl.** = implementado no código · **Auto** = coberto por teste automático (Chromium simulado) · **iPad** = precisa ser validado no iPad 3.

| Requisito | Impl. | Auto | iPad |
|---|---|---|---|
| Código ES5 sem sintaxe moderna | Sim | Sim (acorn ES5 na verificação) | — |
| Leaflet local (sem unpkg) | Sim | Sim | Pendente |
| Mapa, busca, rota, clima, rádios via `/api` | Sim | Sim (rede simulada) | Pendente |
| Rota automática ao escolher destino | Sim | Sim | Pendente |
| "Ir agora" ativa condução | Sim | Sim | Pendente |
| Mapa gira pela direção do deslocamento | Sim | Sim | Pendente |
| Alternar direção/norte fixo | Sim | Sim | Pendente |
| Zoom manual durante a navegação (+/−) | Sim | Parcial | Pendente |
| Seta e instruções de manobra | Sim | Sim | Pendente |
| Erro temporário de GPS não apaga a rota | Sim (correção V2.0) | Sim | Pendente |
| Direção calculada pelo deslocamento | Sim (correção V2.0) | Sim | Pendente |
| Precisão aceita até 100 m (era 50 m) | Sim | — | Pendente |
| Painel inicial enxuto (mapa em destaque) | Sim | Visual | Pendente |
| Botão Mais / menu de 5 botões | Sim | Sim | Pendente |
| Rádios por estilo e favoritas | Sim | Sim (catálogo simulado) | Pendente (stream real) |
| Bloqueio de vídeo em movimento | Preservado | — | Pendente |
| Alertas de manutenção no Início | Sim | — | — |
| Limite de velocidade da via na navegação | Sim (depende de `maxspeed` no OpenStreetMap) | Sim (dado simulado) | Pendente |
| Início automático da rota (5 s) com cancelamento | Sim | Sim | Pendente |
| Atalhos grandes (Casa, Trabalho, Última rota, Rádio) | Sim | Visual | Pendente |
| Cache de imagens de mapa já vistas (IndexedDB) | Sim | Sim (Chromium) | Pendente (IndexedDB do iOS 9) |
| Download de regiões inteiras para offline | **Não** (proibido pela política do OSM) | — | — |
| Preferências "false" (ex.: voz desligada) lembradas | Sim (correção V2.1) | Sim | — |
| Guia de música pelo iPhone (Bluetooth do carro) | Sim | — | Pendente |
| Backup/restauração | Preservado | — | Pendente |
| Rotas alternativas / mais rápida / menor distância | Preservado | Sim | Pendente |
| Perfis carro/bicicleta/a pé | Preservado | — | Pendente |
| Perfil moto específico | **Não** (sem serviço aberto adequado) | — | — |
| Rotas sem pedágio | **Não** (serviço não oferece) | — | — |
| Spotify com conta integrada (OAuth) | **Bloqueado** (exige app registrado, Premium e navegador moderno) | — | — |
| Pesquisa YouTube sem copiar link | Depende de chave oficial (não fornecida) | — | — |
| OBD2 | **Não implementado** (Safari iOS 9 não tem Web Bluetooth) | — | — |
| Controle da central do Peugeot | **Não existe API web**; só áudio Bluetooth pelo sistema | — | Pendente |
| Comando de voz (entrada) | **Não** (iOS 9 sem reconhecimento de voz web) | — | — |
| Mapa 3D / perspectiva Waze | **Não** (2D otimizado, por desempenho) | — | — |

## Checklist no iPad 3 (com o carro parado, depois em movimento com um passageiro)
1. Ajustes → Sobre: anotar modelo e versão do iOS.
2. Abrir `https://tex-drive.vercel.app` no Safari. Anotar: carrega sem aviso de certificado?
3. Adicionar à Tela de Início e abrir pelo ícone.
4. Ajustes → *Testar conexão e funções*: GPS, bússola, mapa, voz, MP3, rede.
5. Mapa carrega as imagens? Zoom +/− responde?
6. Buscar um endereço, escolher, conferir rota e **Ir agora**.
7. Em movimento: a seta anda, o mapa gira, a voz fala, o recálculo ocorre ao sair da rota.
8. Rádio: tocar uma estação, voltar ao mapa (áudio continua?). Parear Bluetooth com o Peugeot e testar som.
9. Botão **Mais**; registrar abastecimento; fechar e reabrir (dados mantidos?).
10. Navegar até um destino conhecido: a placa de limite aparece? bate com a via real?
11. Escolher um destino e **não tocar** em nada: a rota inicia em 5 s?
12. Ver uma área com internet, desligar o Wi-Fi/dados e reabrir o mapa na mesma área: as imagens aparecem?
13. Anotar travamentos, lentidão, recargas inesperadas de página (memória de 1 GB).
