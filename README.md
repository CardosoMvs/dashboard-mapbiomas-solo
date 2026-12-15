# Dashboard Brasil — Estoque de COS × Uso e Cobertura

Página estática para GitHub Pages com os agregados dos **5.573 municípios** do Brasil.

## Arquivos

- `index.html` — página do dashboard.
- `data.json.gz` — agregados por município/bioma/UF (≈30.8 MB comprimidos).
- `geo.json.gz` — malha municipal simplificada (≈7.2 MB comprimidos).
- `app.js`, `style.css`, `extra.css`, `icones/` — código e imagens.
- `.nojekyll` — evita o processamento do Jekyll no GitHub Pages.

Os arquivos `.gz` são baixados e descomprimidos no navegador com `DecompressionStream`.
Por isso a página precisa ser servida por **HTTP(S)**; abrir `index.html` como `file://`
não funciona (o navegador bloqueia o `fetch` local).

## Publicar no GitHub Pages

1. Crie um repositório vazio no GitHub.
2. Neste diretório:

   ```bash
   git init
   git add .
   git commit -m "Dashboard Brasil - COS x uso e cobertura"
   git branch -M main
   git remote add origin https://github.com/USUARIO/REPO.git
   git push -u origin main
   ```

3. No repositório: **Settings → Pages → Source** = `Deploy from a branch`;
   **Branch** = `main` e pasta `/ (root)`; salve.
4. Aguarde o build e acesse `https://USUARIO.github.io/REPO/`.

> Não use Git LFS: o GitHub Pages não publica arquivos que ficam no LFS.
> Envie o `data.json.gz` e o `geo.json.gz` diretamente no commit (o `git push`
> normal aceita; o upload pelo navegador tem limite de 25 MB por arquivo).

## Teste local

```bash
python -m http.server 8000
```

Depois abra `http://localhost:8000`.

## Números (2025)

- 5.573 municípios e 9.779.062.518 pixels.
- Área total: 850.936.086 ha (8,51 milhões de km²).
- Estoque de COS (0–30 cm): 39,56 Gt (média ponderada ~48 t/ha).

## Observações

- Requer navegador moderno com `DecompressionStream` (Chrome/Edge, Firefox 113+, Safari 16.4+).
- Primeiro carregamento: ~38 MB de download e ~126 MB de JSON
  descomprimido/parseado; os carregamentos seguintes usam o cache do navegador.
- Uso e cobertura: MapBiomas Coleção 11 (30 m).
- COS 0–30 cm: MapBiomas Solo Coleção 4 (t/ha).
- Malhas: IBGE 2025; biomas do MapBiomas.
- Valores brutos, sem reclassificação ou filtro de anomalias.
