# YouMix para Windows (programa instalável com atualização automática)

O programa é o mesmo estúdio, dentro de uma janela própria. Ele envia a transmissão **direto do seu computador** para YouTube, Facebook etc., sem servidor na nuvem, e mostra CPU, memória e placa de vídeo reais no rodapé.

## Parte 1 — Gerar o instalador (uma vez só)

O instalador é gerado de graça pelo GitHub. Você não precisa instalar nada no computador para isso.

1. **Criar a conta.** Abra github.com e clique em **Sign up** (canto superior direito). Use o seu e-mail, crie a senha e confirme o código que chega por e-mail.
2. **Criar o repositório.** Depois de entrar, clique no **+** (canto superior direito, ao lado da foto) > **New repository**.
   - **Repository name:** `youmix`
   - Marque **Public** (precisa ser público para as atualizações automáticas funcionarem).
   - Clique no botão verde **Create repository** (embaixo).
3. **Enviar os arquivos.** Extraia o `youmix-programa-windows.zip` numa pasta. Na página do repositório, clique em **uploading an existing file** (link no meio da página). Abra a pasta extraída, selecione **tudo o que está dentro dela** (não o zip) e arraste para a área de upload do navegador: `package.json`, `main.js`, `preload.js`, `stream.js`, `stats.js`, `.gitignore` e as pastas `app`, `build` e `.github`. Espere carregar e clique no botão verde **Commit changes**.
   - Confira se existe o arquivo `.github/workflows/build.yml` no repositório. Se a pasta `.github` não tiver subido: clique em **Add file** > **Create new file**, no nome digite `.github/workflows/build.yml`, cole o conteúdo do arquivo `build.yml` e clique em **Commit changes**.
4. **Gerar o instalador.** Clique na aba **Actions** (no alto da página do repositório). Se aparecer um aviso, clique em **I understand my workflows, go ahead and enable them**. No menu da esquerda clique em **Gerar instalador do YouMix**, depois no botão **Run workflow** (à direita) e no **Run workflow** verde. Espere de 5 a 10 minutos, até aparecer um ✓ verde.
5. **Publicar a versão.** Volte à página inicial do repositório (aba **Code**). Na coluna da direita clique em **Releases**. Vai aparecer um rascunho chamado **v1.0.0** (Draft). Clique no lápis (**Edit**) e, embaixo, no botão verde **Publish release**.
6. **Baixar e instalar.** Na página dessa versão, em **Assets**, clique em **YouMix-Setup-1.0.0.exe** para baixar. Execute o arquivo.
   - O Windows pode mostrar "O Windows protegeu seu computador". Clique em **Mais informações** e depois em **Executar assim mesmo**. Isso acontece porque o programa não tem assinatura digital paga. A atualização automática funciona mesmo assim.
   - Escolha a pasta, clique em **Instalar**. Fica um atalho **YouMix** na Área de Trabalho.

## Parte 2 — Atualizar (cada vez que eu mandar uma versão nova)

1. Na página do repositório abra a pasta `app`, clique em **Add file** > **Upload files**, arraste o novo `index.html` (mesmo nome, ele substitui o antigo) e clique em **Commit changes**.
2. Abra o arquivo `package.json` (clique nele) e no lápis (**Edit**) troque o número da versão, por exemplo `"version": "1.0.0"` para `"version": "1.0.1"`. Clique em **Commit changes**.
3. Aba **Actions** > **Gerar instalador do YouMix** > **Run workflow**. Espere o ✓ verde.
4. Aba **Code** > **Releases** > abra o rascunho **v1.0.1** > **Edit** > **Publish release**.
5. Quem já tem o programa recebe sozinho: ele procura atualização 8 segundos depois de abrir e a cada 3 horas. No rodapé aparece "baixando atualização". Quando terminar, abre uma janela "Reiniciar agora / Depois". Se você estiver transmitindo, o programa **nunca** reinicia sozinho.
   Para procurar na hora, clique no texto "YouMix 1.0.0" no rodapé, à esquerda.

## Parte 3 — Transmitir direto do computador

1. Abra o YouMix. Na barra de baixo, clique no **⚙ ao lado de Córrego**.
2. No quadro **Transmissão direta (do seu computador)**, em cada destino escolha **YouTube**, **Facebook**, **Twitch** ou **Outro**, e cole a **chave de transmissão** da plataforma. O endereço do servidor já vem preenchido para YouTube, Facebook e Twitch.
3. Clique em **+ Adicionar destino** para enviar para mais de um lugar ao mesmo tempo. Desmarque **Ativo** para pular um destino.
4. Escolha a **Qualidade**. Cada destino usa essa velocidade de **envio** da sua internet: dois destinos de 4.500 kbps gastam cerca de 9 Mbps de envio.
5. Clique em **Iniciar transmissão direta** (ou no botão **Córrego**, embaixo, depois de configurado). O botão **AO VIVO** acende e aparece a velocidade real do envio.
6. A resolução da imagem é a do campo **Saída**, no rodapé. Troque antes de iniciar.

Observações:
- Se a mensagem "o computador não está conseguindo acompanhar" aparecer, baixe a qualidade ou a resolução de saída.
- Com placa de vídeo NVIDIA, a caixa "Usar a placa de vídeo NVIDIA" tira o trabalho do processador. Sem NVIDIA, o processador faz o trabalho.
- As chaves ficam guardadas só neste computador.
- Captura de tela: **Adicionar Entrada > Captura de tela** abre uma janela para escolher a tela ou uma janela.

## Números do rodapé (reais no programa)
- **Render Time:** tempo para montar cada quadro.
- **CPU YouMix / Total:** uso do programa e uso de todo o computador.
- **GPU Mem:** memória de vídeo em uso. Com placa NVIDIA mostra também a porcentagem e o uso da GPU. Com outras placas pode mostrar só os MB, ou "n/d".
- **Mem:** memória do computador.

## Aviso importante
Este programa foi testado aqui em ambiente de teste (Linux), enviando para receptores locais. **Não foi testado no Windows de verdade, nem com YouTube e Facebook de verdade.** Faça o primeiro teste com uma transmissão **não listada**.

## Escolher a placa de rede (versão 1.0.1)

No cartão **Transmissão direta (do seu computador)**, logo acima do botão de iniciar, existe a lista **Placa de rede (por onde o vídeo sai)**.

- **Automática**: o Windows escolhe sozinho (é o que já funcionava antes).
- **Uma placa da lista** (por exemplo, "Ethernet" ou "Wi-Fi"): o programa pede para o vídeo sair por ela. O botão **↻** ao lado atualiza a lista se você plugar ou desplugar um cabo.
- Se a placa escolhida estiver desconectada na hora de iniciar, aparece um aviso e a transmissão não começa. Escolha outra ou volte para **Automática**.

Aviso honesto: testei no Linux, com envio real saindo pela placa escolhida. No Windows, quem decide a rota final é o próprio Windows. Se o vídeo continuar saindo pela outra placa, a saída é ajustar a "métrica" da placa preferida nas configurações de rede do Windows.
