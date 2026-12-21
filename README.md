# Norma

Editor de texto acadêmico em que o padrão já é a ABNT. Feito com Tauri 2, React e Rust.

## O que já faz

- **Formatação ABNT fixa** (NBR 14724): A4, margens 3/2 cm, espaçamento 1,5, recuo de parágrafo, texto justificado.
- **Fontes e tamanhos**: Times New Roman ou Arial; texto em 12 ou 11 pt; citações longas e paginação em 10 ou 11 pt.
- **Seções numeradas** (NBR 6024): da primária à quinária, cada nível com a tipografia certa. As primárias começam em página nova.
- **Sumário automático** (NBR 6027), com os números das páginas.
- **Numeração de páginas**: a contagem começa na folha de rosto e o número só aparece a partir da introdução, no canto superior direito.
- **Elementos pré-textuais** montados a partir dos dados do trabalho: capa, folha de rosto, folha de aprovação, dedicatória, agradecimentos, epígrafe, resumo e abstract.
- **Referências** (NBR 6023) para livro, capítulo, artigo, trabalho acadêmico e página da internet, ou em texto livre, em ordem alfabética.
- **Citações** (NBR 10520:2023 ou 2002) ligadas às referências: se a referência muda, a citação muda junto. Citação longa com recuo de 4 cm.
- **Notas de rodapé** com numeração automática, em fonte menor e espaço simples.
- **Ilustrações e tabelas** (figura, gráfico, fotografia, mapa, esquema, fluxograma, quadro e tabela), cada tipo com numeração própria, identificação acima e fonte abaixo. Tabelas seguem o padrão do IBGE, sem bordas laterais, e quadros têm todas as bordas.
- **Listas de ilustrações e de tabelas**, uma para cada tipo usado no texto, antes do sumário.
- **Apêndices e anexos** (APÊNDICE A – …, ANEXO A – …), depois das referências e no sumário.
- **Modelos**: TCC, monografia, dissertação, tese, trabalho de disciplina e artigo científico (NBR 6022: título, título em língua estrangeira, autoria com nota, resumos e texto na mesma sequência).
- **Abrir .docx**: um arquivo do Word vira um documento do Norma. O texto começa na introdução e os títulos perdem a numeração manual. Resumo e abstract vão para os dados do trabalho, as referências entram como texto livre, e figuras, tabelas (com legenda e fonte) e notas de rodapé são reconhecidas.
- **Exportação**: PDF (diagramado pelo Typst, igual à prévia) e DOCX (estilos de título, sumário e listas como campos do Word, legendas com SEQ, notas de rodapé nativas).
- Tema claro e escuro, menu lateral recolhível (Ctrl+\\) com os documentos recentes e salvamento automático.

## Desenvolvimento

```sh
npm install
npm run tauri dev
```

`npm run dev` abre só a interface no navegador. Ali os documentos ficam no localStorage, e a prévia e o PDF não funcionam.

Teste da diagramação, que grava as páginas em PNG:

```sh
cd src-tauri
NORMA_PREVIEW_DIR=/algum/diretorio cargo test --lib
```

## Arquitetura

- `src/` (React + TipTap): editor, painéis e exportação DOCX (`src/export/docx.ts`).
- `src/export/model.ts`: converte o documento num modelo neutro que serve ao PDF e ao DOCX.
- `src-tauri/src/abnt.typ`: o modelo ABNT em Typst. Ele lê o documento como JSON, então nenhum texto do usuário é lido como marcação.
- `src-tauri/src/typeset.rs`: compila com Typst e gera o PDF e as páginas em SVG da prévia.
- Os documentos ficam em JSON na pasta de dados do app (`documents/<id>.json`).
