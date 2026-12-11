# Preço Justo

Site no ar: https://preco-justo-roan.vercel.app

Calculadora de preço justo para **carros e motos** usados. Você digita o nome do veículo, o app traz a **tabela FIPE** do mês, mostra a **evolução da FIPE no ano** e ajusta o valor por quilometragem, conservação, histórico, tendência de mercado e anúncios comparáveis.

Site estático (HTML, CSS e JavaScript puros, sem build) com uma função serverless opcional para a Vercel.

## O que ele faz

- **Busca por nome** de carros e motos. A API da FIPE não tem busca por texto, então o app combina marca e modelo no navegador. Digite `honda biz`, `onix`, `vw gol`, `yamaha fazer`.
- **FIPE do mês** preenchida automaticamente, com o ano e a versão escolhidos.
- **Gráfico de evolução** dos últimos 12 meses, com mínima, máxima e variação. O botão "Completar o ano" busca os meses que a API gratuita não entrega no histórico.
- **Tendência sugerida** pela variação da FIPE nos últimos 3 meses.
- **Critérios próprios para moto** (motor e transmissão, freios e suspensão, pneus, pintura e carenagens, elétrica) e quilometragem esperada diferente da de carro.
- **Anúncios comparáveis**: cada anúncio é corrigido pela diferença de quilometragem, anúncios fora do padrão saem do cálculo e o peso sobe com a quantidade.
- **Modo comprando ou vendendo**, com oferta inicial, alvo e teto (ou preço de anúncio, alvo e piso).
- **Confiança da estimativa**, com dicas do que falta para melhorar.
- Reparos necessários e débitos descontados em reais, resumo para copiar e avaliações salvas no navegador.

## Estrutura

```
index.html            página
css/styles.css        visual (claro e escuro)
js/config.js          endereços da API e limites
js/core.js            cálculo, critérios, busca e série da FIPE (sem DOM, testável)
js/fipe.js            cliente da FIPE: cache, contador de consultas, modo demonstração
js/demo-data.js       dados de EXEMPLO usados quando a API não responde
js/app.js             interface e gráfico
api/fipe.js           proxy da Vercel (token no servidor + cache de borda)
tests/                testes (node:test, sem dependências)
```

## Rodar localmente

```bash
npm run dev        # http://localhost:8080
npm test           # testes da lógica, do cliente e do proxy
```

Sem a função da Vercel, o app tenta a API direto do navegador. Se ela não puder ser acessada, abre em **modo demonstração**, com veículos e valores de exemplo (o aviso aparece no topo da página).

## Publicar

**Recomendado: GitHub + Vercel.** O código fica no GitHub e a Vercel publica a cada `git push`.

1. Crie o repositório no GitHub e envie esta pasta.
2. Na Vercel, **Add New > Project**, importe o repositório e clique em Deploy. Não há build.
3. Opcional: em **Settings > Environment Variables**, crie `FIPE_TOKEN` com um token gratuito da API (sobe a cota de 500 para 1.000 consultas por dia).
4. Abra o site. O aviso no topo deve dizer **"FIPE ao vivo"**. Se disser "Modo demonstração", veja a seção de problemas abaixo.

Por que a Vercel ajuda: o proxy guarda o token no servidor, evita bloqueio de CORS e usa cache de borda. O preço de um veículo não muda dentro do mês, então várias pessoas consultando o mesmo carro gastam uma única consulta da cota.

**Só GitHub Pages.** Funciona como hospedagem estática, mas sem proxy: cada visitante consulta a API direto do navegador, sem token, e só funciona se a API aceitar CORS. Teste antes de contar com isso.

## Limites e cuidados

- A API gratuita limita as consultas por dia (500 sem token, 1.000 com token gratuito, no momento da escrita). O app guarda tudo em cache no navegador (marcas e modelos por 7 dias, preços por mês de referência) e mostra um contador quando consulta direto.
- Com o proxy, **todos os visitantes compartilham a cota do servidor**. O cache de borda reduz o consumo, mas um site com muito acesso deve usar um plano pago da API. Confira os termos da API para uso comercial.
- Completar o ano gasta uma consulta por mês que falta (até 11), com pausa entre elas. Os meses passados ficam em cache.
- A FIPE é preço médio de referência, não valor de venda. Os percentuais de ajuste são estimativas do app: ajuste-os em `js/core.js` (`PROFILES`, `COMP_DISCOUNT`, `OUTLIER`).

## Se aparecer "Modo demonstração" depois de publicar

1. Abra o console do navegador (F12) e veja o erro da requisição `/api/fipe/references`.
2. `404` na rota `/api/fipe`: a função não foi publicada. Confira se a pasta `api/` está na raiz do projeto.
3. `429`: a cota diária acabou. Configure `FIPE_TOKEN` ou aguarde o dia seguinte.
4. `502`: a API da FIPE não respondeu. Tente de novo mais tarde.
5. Se a API mudou de endereço, ajuste `FIPE_UPSTREAM` na Vercel e `directBase` em `js/config.js`.

## Observação sobre os testes

O ambiente em que este projeto foi montado não tinha acesso à internet aberta, então o contato com a API real da FIPE **não foi testado ao vivo**. O cliente segue a documentação pública (rotas `/references`, `/{tipo}/brands`, `/models`, `/years`, preço e `/history`) e foi testado contra uma API simulada. O primeiro teste de verdade é abrir o site publicado e conferir o aviso "FIPE ao vivo".

## Fonte dos dados

Tabela FIPE (Fundação Instituto de Pesquisas Econômicas), consultada pela API pública fipe.api.br. Os dados pertencem à FIPE.
