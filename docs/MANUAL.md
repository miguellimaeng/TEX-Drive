# Manual resumido — TEX Drive V2.1

## Instalar no iPad
1. No Safari do iPad abra `https://tex-drive.vercel.app`.
2. Toque em Compartilhar → **Adicionar à Tela de Início**. Abra pelo ícone (tela cheia).
3. Permita a localização quando o iPad pedir. No iOS 9 o aviso pode reaparecer a cada abertura do ícone: é um comportamento do sistema.
4. Em **Mais → Ajustes**, confirme *Modo atual: Legacy*. Toque em **Testar conexão e funções**.

## Usar no carro
- **Ir para um lugar:** digite no campo *Para onde vamos?* e toque em **Buscar**; toque no resultado; a rota é calculada sozinha; toque em **Ir agora**. Casa/Trabalho e destinos recentes iniciam com um toque (salve-os uma vez em *GPS → Rotas*).
- **Início automático:** ao escolher o destino, a rota é calculada e a navegação começa sozinha após 5 s (aparece a contagem). Toque em **Cancelar início automático** para escolher outra rota ou outro modo. Dá para desligar em *Ajustes*.
- **Atalhos grandes no Início:** Casa, Trabalho, Última rota, Rádio e Favoritos.
- **Limite de velocidade:** durante a navegação, uma placa sobre o mapa mostra o limite da via (dado do OpenStreetMap, quando existe) e a velocidade do GPS. A placa fica amarela se você passar do limite.
- **Durante a condução:** o mapa gira conforme a direção. **+ / −** ajustam o zoom; **Mapa: direção/norte** alterna a rotação; **Expandir mapa** amplia; **Recentralizar** volta ao carro; **Encerrar rota** termina.
- **Música:** *Início* tem atalhos de rádios favoritas; *Música* lista rádios por estilo (sem colar links). Áudio continua ao navegar.
- **Vídeo (YouTube):** só estacionado; é bloqueado automaticamente em movimento.
- **Veículo:** quilometragem, abastecimentos, manutenção, despesas. Lembretes vencidos aparecem no *Início*.
- **Backup:** *Ajustes → Exportar backup JSON*. Faça antes de atualizar o aparelho.

## Som no Peugeot 2008 (Bluetooth)
O áudio sai pelo Bluetooth do iPad: pareie o iPad com a central do carro (menu Bluetooth do 2008) como se fosse um celular. O TEX Drive **não** controla a central; o volume e a fonte são escolhidos na central/iPad. Se o iPad 3 não conseguir parear como fonte de áudio (Bluetooth 4.0 antigo), use o iPhone 6s como fonte de música (Spotify/YouTube Music no iPhone → Bluetooth do carro) e deixe o iPad só com mapa e GPS.

## Cache do mapa
O app guarda no aparelho as imagens de mapa que você já viu com internet (até 500). Se o sinal cair numa área já vista, o mapa continua aparecendo. **Não baixa regiões inteiras**: a política de uso do OpenStreetMap proíbe download em massa. Em áreas nunca vistas, sem internet, o mapa fica vazio.

## Limitações conhecidas
- Sem trânsito ao vivo; sem mapas offline; sem OBD2 (não implementado, nenhum dado simulado).
- iOS 9: sem Service Worker (sem modo offline); GPS em segundo plano não é garantido; o GPS do iPad 3 pode oscilar.
- Spotify/YouTube incorporados dependem de navegador moderno e podem não funcionar no iOS 9.
- Moto usa o perfil de carro (aviso exibido no app).
