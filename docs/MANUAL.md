# Manual resumido — TEX Drive V2.0

## Instalar no iPad
1. No Safari do iPad abra `https://tex-drive.vercel.app`.
2. Toque em Compartilhar → **Adicionar à Tela de Início**. Abra pelo ícone (tela cheia).
3. Permita a localização quando o iPad pedir. No iOS 9 o aviso pode reaparecer a cada abertura do ícone: é um comportamento do sistema.
4. Em **Mais → Ajustes**, confirme *Modo atual: Legacy*. Toque em **Testar conexão e funções**.

## Usar no carro
- **Ir para um lugar:** digite no campo *Para onde vamos?* e toque em **Buscar**; toque no resultado; a rota é calculada sozinha; toque em **Ir agora**. Casa/Trabalho e destinos recentes iniciam com um toque (salve-os uma vez em *GPS → Rotas*).
- **Durante a condução:** o mapa gira conforme a direção. **+ / −** ajustam o zoom; **Mapa: direção/norte** alterna a rotação; **Expandir mapa** amplia; **Recentralizar** volta ao carro; **Encerrar rota** termina.
- **Música:** *Início* tem atalhos de rádios favoritas; *Música* lista rádios por estilo (sem colar links). Áudio continua ao navegar.
- **Vídeo (YouTube):** só estacionado; é bloqueado automaticamente em movimento.
- **Veículo:** quilometragem, abastecimentos, manutenção, despesas. Lembretes vencidos aparecem no *Início*.
- **Backup:** *Ajustes → Exportar backup JSON*. Faça antes de atualizar o aparelho.

## Som no Peugeot 2008 (Bluetooth)
O áudio sai pelo Bluetooth do iPad: pareie o iPad com a central do carro (menu Bluetooth do 2008) como se fosse um celular. O TEX Drive **não** controla a central; o volume e a fonte são escolhidos na central/iPad. Se o iPad 3 não conseguir parear como fonte de áudio (Bluetooth 4.0 antigo), use o iPhone 6s como fonte de música (Spotify/YouTube Music no iPhone → Bluetooth do carro) e deixe o iPad só com mapa e GPS.

## Limitações conhecidas
- Sem trânsito ao vivo; sem mapas offline; sem OBD2 (não implementado, nenhum dado simulado).
- iOS 9: sem Service Worker (sem modo offline); GPS em segundo plano não é garantido; o GPS do iPad 3 pode oscilar.
- Spotify/YouTube incorporados dependem de navegador moderno e podem não funcionar no iOS 9.
- Moto usa o perfil de carro (aviso exibido no app).
