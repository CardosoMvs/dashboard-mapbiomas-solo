# Dashboard MapBiomas Solo

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-site%20est%C3%A1tico-8c3b1e)](https://cardosomvs.github.io/dashboard-mapbiomas-solo/)
[![Dados](https://img.shields.io/badge/dados-MapBiomas%20Solo%20Cole%C3%A7%C3%A3o%204-1f8d49)](https://plataforma.mapbiomas.org)
[![Última atualização](https://img.shields.io/badge/%C3%9Altima%20atualiza%C3%A7%C3%A3o-30%2F12%2F2026-555555)](https://github.com/CardosoMvs/dashboard-mapbiomas-solo/commits/main)

Dashboard estático para explorar o **estoque de carbono orgânico do solo (COS)**, o uso e a cobertura da terra e a granulometria do Brasil.

O site roda inteiramente no navegador, sem backend, e pode ser publicado no GitHub Pages. Todos os agregados são calculados previamente a partir dos dados brutos e entregues como arquivos estáticos.

**Site:** https://cardosomvs.github.io/dashboard-mapbiomas-solo/
**Repositório:** https://github.com/CardosoMvs/dashboard-mapbiomas-solo

![Tela inicial do dashboard](docs/home.png)

## Visão geral

O dashboard parte de uma home com três módulos:

- **Estoque de Carbono Orgânico do Solo:** mapas anuais de 1985 a 2025, análise por pixel e amostras de treinamento.
- **Granulometria:** teores de areia, silte, argila e fração grossa em 0 a 100 cm, com resolução vertical de 10 cm e três esquemas de classificação textural.
- **Mapas e gráficos:** geração de mapas em PNG/GIF e gráficos prontos para análise e divulgação.

A navegação é separada por tema. O botão da casa volta para a home. Cada tema tem suas próprias abas internas.

## Módulos

### 1. Estoque de Carbono Orgânico do Solo

![Visão geral do estoque de carbono orgânico](docs/cos.png)

A visão geral agrega os pixels brutos por UF, bioma, região intermediária, região imediata ou município. É possível escolher o ano, o intervalo de conversão e as classes visíveis.

Recursos principais:

- Série de 1985 a 2025, com 41 anos.
- Composição do uso e cobertura da terra.
- Estoque médio e estoque total de COS por classe.
- Conversões entre classes ao longo do tempo.
- KPIs de área, estoque médio, estoque total, pixels, municípios e cobertura.
- Filtros por classe, com seleção de top 10, todas ou nenhuma.

O módulo tem quatro abas, nesta ordem:

- **Cruzamento com o Uso e Cobertura C11:** composição, estoque por classe, dispersão, séries anuais, tabela e conversões.
- **Cruzamento com a Textura C04:** cruzamento do COS com uso e cobertura e grupo textural.
- **Análise por pixel:** eventos de mudança, heatmap, séries da amostra, transições e ranking de alterações.
- **Amostras de Treinamento:** exploração das amostras, mapa de pontos, séries e composição por uso e cobertura.

### 2. Cruzamento com a textura

![Estoque de carbono orgânico por uso e textura](docs/cos-textura.png)

Aba dedicada ao estoque de carbono orgânico do solo por classe textural. A análise está disponível por grupo textural (5 classes) e subgrupo textural (8 classes). A classe textural (13 classes) será habilitada quando a agregação por classe estiver pronta. O uso e cobertura da terra entra como camada complementar nas análises.

Recursos:

- Triângulos texturais interativos por grupo, subgrupo e classe.
- Clique numa classe para deixar só ela ativa; novos cliques somam classes.
- Clicar novamente na mesma classificação restaura todas as classes.
- O triângulo do nível selecionado fica com borda destacada. Clicar em outro triângulo troca o nível de textura e restaura a seleção do triângulo anterior.
- A seleção filtra KPIs, mapa de calor, barras, tabela e série temporal. A classe textural ainda é ilustrativa.
- Mapa de calor por uso e grupo textural.
- Barras por área ou massa de COS.
- Tabela com área, estoque médio e massa.
- Participação da área e da massa de COS.
- Comparação temporal entre anos.
- Seleção das classes de uso exibidas.
- Gráfico de tendência.
- Exportação dos gráficos.

O cruzamento usa o censo completo de todos os anos, com área real de pixel.

### 3. Granulometria

![Módulo de granulometria](docs/granulometria.png)

Módulo em preparação. A base cobre:

- Areia, silte e argila na terra fina.
- Fração grossa.
- Profundidade de 0 a 100 cm.
- Resolução vertical de 10 cm.
- Três esquemas de classificação textural: grupo, subgrupo e classe.

A plataforma também fornece intervalos combinados para as classes texturais: 0 a 10, 0 a 20, 0 a 30, 20 a 40, 30 a 60 e 60 a 100 cm.

As abas **Análise por pixel** e **Amostras de Treinamento** serão habilitadas quando o processamento e a validação dos mosaicos terminarem.

### 4. Mapas e gráficos

![Ferramentas de mapas e gráficos](docs/ferramentas.png)

O módulo de ferramentas tem duas áreas.

**Gerador de mapas**

- Mapas de COS por ano.
- Areia, silte e argila por profundidade.
- Grupo, subgrupo e classe textural.
- Pedregosidade.
- Recorte por território ou desenho livre no mapa.
- Sobreposições de Brasil, biomas, estados e regiões.
- Exportação em PNG e GIF anual.

**Gráficos gerais**

- Área por classe de textura.
- Proporção dos biomas em cada classe de textura.
- Cobertura e uso da terra por textura.
- Cobertura e uso agrupada por textura.
- Gráficos de COS por uso, grandes classes, agricultura, classes de COS e biomas.
- Amostras de treinamento por bioma.
- Exportação em CSV e PNG.
- Editor de gráfico com controle de textos, cores, eixos, rótulos, legenda, proporção das barras, área em Mha, sobreposição de rótulos e ajuste à tela.
- Configuração do editor salva no link, para compartilhar o gráfico montado.

## Dados

Resumo dos principais números de 2025:

| Indicador | Valor |
|---|---|
| Período | 1985 a 2025, 41 anos |
| Resolução espacial | 30 m |
| Pixels processados | 9.779.062.518 |
| UFs | 27 |
| Municípios | 5.573 |
| Área total | 850.936.086 ha |
| Área do cruzamento com textura | 831,83 Mha, somente classes texturais válidas |
| Pixels do cruzamento com textura | 9,558 bilhões |
| Massa de COS no cruzamento com textura | 39,56 Gt |
| Estoque total de COS | 39,56 Gt |
| Estoque médio de COS | cerca de 48 t/ha |
| Cruzamento COS x uso x textura | 391,9 bilhões de pixels-ano |
| Granulometria | 0 a 100 cm, camadas de 10 cm |

Fontes:

- **COS:** MapBiomas Solo, Coleção 4, 0 a 30 cm.
- **Uso e cobertura:** MapBiomas Coleção 11, 30 m.
- **Malhas territoriais:** IBGE 2025.
- **Biomas:** MapBiomas.

Os valores são brutos, sem reclassificação ou filtro de anomalias. A agregação é feita no grão do pixel, não a partir de médias de mapas já prontos.

## Como os números são calculados

A área e a massa usam a área real de cada pixel, corrigida pela latitude, e não um valor fixo de 0,09 ha.

A base de 0,09 ha é apenas uma aproximação de 30 m x 30 m. Na grade WGS84 usada nos mosaicos, o pixel de 30 m tem **0,0893977 ha no equador**. Usar 0,09 superestima a área em cerca de 0,67%.

```text
area_ha = 0.0893977 * cos(lat) / (1 - 0.00669437999014 * sin²(lat))²
```

Onde `lat` é a latitude em radianos.

A massa de COS é calculada como:

```text
massa_COS = estoque_medio_de_COS * area_com_COS_valido
```

A média de COS por classe considera apenas os pixels com estoque válido. A área total pode apresentar pequenas diferenças em relação a estatísticas oficiais por causa da grade de pixels e da projeção.

## Pipeline dos dados

```mermaid
flowchart LR
  A[Parquet bruto<br/>3.069 tiles] --> B[DuckDB<br/>9,78 bilhões de pixels]
  B --> C[Agregados territoriais]
  B --> D[Amostras de treinamento]
  B --> E[COS x uso x textura]
  C --> F[data.json.gz<br/>pixel_data.js]
  D --> G[training_*.js]
  E --> H[cos_texture_data.js]
  F --> I[Dashboard estático]
  G --> I
  H --> I
```

Os scripts de processamento ficam no projeto de análise, em Python e DuckDB. O repositório publicado contém apenas os agregados e o código do site.

## Estrutura do repositório

```text
.
├── index.html                  Estrutura da home e dos módulos
├── pixel.js                    Navegação, COS, análise por pixel e treinamento
├── cos_texture.js              Aba COS x uso x textura
├── tools.js                    Gerador de mapas e gráficos gerais
├── training.js                 Amostras de treinamento
├── training_map.js             Mapa das amostras
├── chart_edit_hook.js          Botão "Editar Gráfico" nos cards
├── chart_editor_generic.html   Editor genérico de gráficos
├── pixel.css                   Estilos dos módulos
├── style.css                   Estilos base
├── extra.css                   Ajustes visuais
├── data.json.gz                Agregados territoriais
├── geo.json.gz                 Malha municipal simplificada
├── pixel_data.js               Agregados da análise por pixel
├── training_data.js            Dados das amostras de treinamento
├── training_series.js          Séries das amostras
├── training_previous.js        Dados anteriores das amostras
├── training_lulc.js            Uso e cobertura das amostras
├── pontos_geo.js               Coordenadas das amostras
├── graficos_data.js            Agregados dos gráficos gerais
├── cos_texture_data.js         Censo COS x uso x textura
├── texture_area_data.js        Área por textura e bioma
├── docs/                       Capturas usadas neste README
└── icones/                     Logos e imagens da interface
```

Principais arquivos de dados:

| Arquivo | Tamanho aproximado | Conteúdo |
|---|---|---|
| `data.json.gz` | 30 MB | Agregados por município, bioma e UF |
| `geo.json.gz` | 7 MB | Malha municipal simplificada |
| `pixel_data.js` | 13 MB | Agregados da análise por pixel |
| `training_data.js` | 13 MB | Amostras de treinamento |
| `training_series.js` | 19 MB | Séries temporais das amostras |
| `training_previous.js` | 3,4 MB | Dados anteriores das amostras |
| `training_lulc.js` | 7,7 MB | Uso e cobertura das amostras |
| `pontos_geo.js` | 3,5 MB | Coordenadas das amostras |
| `cos_texture_data.js` | 1,8 MB | Censo de todos os anos do cruzamento COS x uso x textura |
| `graficos_data.js` | 35 KB | Agregados dos gráficos gerais |
| `texture_area_data.js` | 3 KB | Área por classe de textura em 2025 |

## Como rodar localmente

Não abra o `index.html` diretamente como `file://`. O navegador bloqueia o `fetch` dos arquivos `.gz`.

Na pasta do repositório:

```bash
python -m http.server 8000
```

Depois abra:

```text
http://localhost:8000
```

Qualquer servidor HTTP estático também funciona.

## Publicar no GitHub Pages

O site é publicado pela branch `main`, na pasta raiz do repositório.

Para atualizar:

```bash
git add .
git commit -m "Atualiza o dashboard"
git push
```

Configuração inicial do GitHub Pages:

1. Abra **Settings** no repositório.
2. Entre em **Pages**.
3. Em **Source**, escolha **Deploy from a branch**.
4. Selecione a branch `main` e a pasta `/ (root)`.
5. Salve e aguarde o build.

Não use Git LFS. O GitHub Pages não publica arquivos mantidos no LFS. O `data.json.gz` tem cerca de 30 MB e deve ser enviado pelo `git push` normal. O upload pelo navegador tem limite de 25 MB por arquivo.

## Desempenho e compatibilidade

- Primeiro carregamento: cerca de 69 MB de dados e código, além da descompressão do `data.json.gz`.
- O JSON descomprimido do `data.json.gz` tem cerca de 126 MB.
- As abas de treinamento carregam arquivos adicionais sob demanda.
- Os carregamentos seguintes usam o cache do navegador.
- É necessário um navegador moderno com suporte a `DecompressionStream`: Chrome e Edge recentes, Firefox 113 ou superior, Safari 16.4 ou superior.
- Leaflet e ECharts são carregados por CDN, então o primeiro acesso precisa de internet.
- O dashboard não tem backend e não processa os Parquet no navegador. Todo o processamento pesado é feito antes da publicação.

## Status e próximos passos

- Módulo de COS: completo.
- Análise por pixel: completa.
- Amostras de treinamento: completa.
- Cruzamento COS x uso x textura: completo.
- Gráficos gerais e editor de gráficos: completos.
- Módulo de granulometria: em preparação.
- Mosaicos de textura: em processamento e validação.
- Estudos futuros: composição de teores em intervalos agregados, como argila de 0 a 30 cm.

## Créditos e uso dos dados

Dados de solo e uso da terra fornecidos pela MapBiomas. Malhas territoriais do IBGE.

- MapBiomas: https://mapbiomas.org
- Plataforma MapBiomas: https://plataforma.mapbiomas.org
- IBGE: https://ibge.gov.br

Consulte os termos de uso e a política de citação da MapBiomas antes de redistribuir ou publicar os dados. O repositório não inclui um arquivo de licença formal para o código.

Dúvidas, correções e sugestões podem ser enviadas pela aba **Issues** do repositório.
