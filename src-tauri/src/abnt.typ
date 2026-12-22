// Modelo ABNT: trabalhos acadêmicos (NBR 14724) e artigos (NBR 6022), com
// seções (6024), sumário (6027), referências (6023) e citações (10520).
// O documento chega como dados em /doc.json e as imagens em /img/<nome>:
// nenhum texto do usuário é interpretado como marcação Typst.

#let data = json("/doc.json")
#let S = data.settings
#let M = data.meta
#let P = data.pre
#let article = data.layout == "article"

#let fonts = if S.font == "arial" {
  ("Arial", "Liberation Sans", "Arimo", "Helvetica", "Libertinus Serif")
} else {
  ("Times New Roman", "Liberation Serif", "Tinos", "Times", "Libertinus Serif")
}
#let body-size = S.size * 1pt
#let small-size = S.small * 1pt

// Times New Roman e Arial têm linha simples de 1,15 em no Word. As bordas são
// fixadas aqui (e não pelas métricas da fonte, que o Typst lê de outra tabela):
// a linha mede 1,15 em, e a entrelinha 1,5 soma metade disso.
#let line-top = 0.9em
#let line-bottom = -0.25em
#let lead1 = 0em
#let lead15 = 0.575em
// Uma linha em branco de espaçamento 1,5 entre dois blocos.
#let blank15 = 2.3em

// O topo do número fica a 2 cm da borda superior (NBR 14724).
#let number-ascent = 1cm - 1.15 * small-size
#let page-number = context align(right, text(size: small-size, counter(page).display()))

#set document(title: M.title, author: M.author)
#set page(
  paper: "a4",
  margin: (top: 3cm, left: 3cm, right: 2cm, bottom: 2cm),
  header: none,
  footer: none,
)
// No artigo, a numeração aparece desde a primeira página.
#set page(header: page-number, header-ascent: number-ascent) if article
#set text(
  font: fonts,
  size: body-size,
  lang: "pt",
  region: "BR",
  top-edge: line-top,
  bottom-edge: line-bottom,
  hyphenate: false,
  overhang: false,
)
#set par(
  justify: true,
  leading: lead15,
  spacing: lead15,
  first-line-indent: (amount: S.indent * 1cm, all: true),
)

// Notas de rodapé: fonte menor, espaço simples, filete de 5 cm.
#set footnote.entry(
  separator: line(length: 5cm, stroke: 0.5pt),
  clearance: 0.9em,
  gap: 0.35em,
  indent: 0pt,
)
#show footnote.entry: set text(size: small-size)
#show footnote.entry: set par(leading: lead1, spacing: lead1, first-line-indent: 0pt, justify: true)

// Ilustrações e tabelas: identificação acima ("Figura 1 – Título"), fonte abaixo.
#set figure.caption(position: top, separator: [ – ])
#show figure.caption: set text(size: small-size)
#show figure.caption: set par(leading: lead1, first-line-indent: 0pt, justify: false)
// Só tabelas longas quebram de página; o resto fica inteiro, com a legenda junto.
#show figure: set block(above: blank15, below: blank15, breakable: false)
#show figure: set par(first-line-indent: 0pt)

// Trechos de texto com negrito, itálico, sublinhado, sobrescrito, subscrito e notas.
// `links: false` deixa as referências cruzadas sem o link, para o sumário, que já é um.
#let run(r, links: true) = {
  if r.at("br", default: false) {
    linebreak()
  } else if r.at("fn", default: none) != none {
    footnote(r.fn)
  } else {
    let c = text(r.s)
    if r.at("b", default: false) { c = strong(c) }
    if r.at("i", default: false) { c = emph(c) }
    if r.at("u", default: false) { c = underline(c) }
    if r.at("sup", default: false) { c = super(c) }
    if r.at("sub", default: false) { c = sub(c) }
    let ref = r.at("ref", default: none)
    if ref != none and links { c = link(label(ref), c) }
    c
  }
}
#let runs(rs) = rs.map(run).join()
// Sem as notas de rodapé: no sumário elas sairiam repetidas.
#let runs-plain(rs) = [#rs.filter(r => r.at("fn", default: none) == none).map(run.with(links: false)).join()]
// Identificação da ilustração; sem título, fica só "Figura 1".
#let caption-of(rs) = if rs.len() == 0 { figure.caption(separator: none, []) } else { figure.caption(runs(rs)) }
#let lines(s) = s.split("\n").map(x => [#x]).join(linebreak())

// NBR 6024: primária em negrito maiúsculo, secundária maiúscula,
// terciária em negrito, quaternária normal, quinária em itálico.
#let heading-style(level, body) = {
  if level == 1 { strong(body) } else if level == 3 { strong(body) } else if level == 5 { emph(body) } else { body }
}

#let num-width = {
  let depth = data.body.filter(b => b.t == "h").map(b => b.level).fold(1, calc.max)
  depth * 0.24cm + (depth - 1) * 0.12cm + 0.45cm
}

#set heading(numbering: "1.1")
#show heading: it => {
  if it.level == 1 and not article { pagebreak(weak: true) }
  set par(first-line-indent: 0pt, justify: false)
  set text(size: body-size, weight: "regular", style: "normal")
  if it.numbering == none and it.level == 1 {
    // Referências, apêndices e anexos: sem indicativo, centralizados.
    block(width: 100%, above: blank15, below: blank15, sticky: true, align(center, strong(it.body)))
  } else if it.numbering == none {
    block(width: 100%, above: blank15, below: blank15, sticky: true, heading-style(it.level, it.body))
  } else {
    block(width: 100%, above: blank15, below: blank15, sticky: true, heading-style(
      it.level,
      grid(
        columns: (auto, 1fr),
        column-gutter: 0.5em,
        context counter(heading).display(it.numbering),
        it.body,
      ),
    ))
  }
}

#let dots = box(width: 1fr, inset: (x: 0.25em), repeat(gap: 0.2em)[.])

// Sumário (NBR 6027) e listas de ilustrações: indicativo à esquerda,
// títulos alinhados entre si, pontilhado até a página.
#show outline.entry: it => {
  let el = it.element
  set par(first-line-indent: 0pt, justify: false, leading: lead15, spacing: lead15)
  if el.func() == figure {
    link(el.location(), block(par(hanging-indent: 1.2cm)[#it.prefix()#if el.caption.body != [] [ – #el.caption.body]#dots#it.page()]))
  } else {
    let style = b => if el.numbering == none { strong(b) } else { heading-style(el.level, b) }
    link(el.location(), grid(
      columns: (num-width, 1fr),
      style(if it.prefix() != none { it.prefix() } else { [] }),
      [#style(el.supplement)#dots#it.page()],
    ))
  }
}

// Títulos sem indicativo dos elementos pré-textuais: centralizados, negrito.
#let ptitle(t) = block(width: 100%, below: blank15, align(center, strong(upper(t))))

#let work-title = {
  strong(upper(M.title))
  if M.subtitle != "" [: #M.subtitle]
}

#let city-year = [#upper(M.city) \ #M.year]

#let nature-block = pad(left: 8cm, {
  set par(leading: lead1, spacing: lead1, first-line-indent: 0pt, justify: true)
  M.nature
  if M.advisor != "" {
    v(1.2em)
    [Orientador(a): #M.advisor]
  }
  if M.coadvisor != "" {
    if M.advisor != "" { linebreak() } else { v(1.2em) }
    [Coorientador(a): #M.coadvisor]
  }
})

#let centered(body) = {
  set par(first-line-indent: 0pt, justify: false)
  set align(center)
  body
}

// ------------------------------------------------- Blocos do texto
/// Marca o bloco citado por uma referência cruzada, para o link chegar até ele.
#let anchored(b, body) = {
  let anchor = b.at("anchor", default: none)
  if anchor == none { body } else [#body#label(anchor)]
}

#let render-block(b) = {
  if b.t == "h" {
    let numbered = b.at("post", default: none) == none
    anchored(b, heading(
      level: b.level,
      numbering: if numbered { "1.1" } else { none },
      outlined: numbered or b.level == 1,
      supplement: runs-plain(b.runs),
      runs(b.runs),
    ))
  } else if b.t == "p" {
    if b.runs.len() == 0 { par[~] } else { par(runs(b.runs)) }
  } else if b.t == "quote" {
    // Citação com mais de três linhas: recuo de 4 cm, fonte menor, espaço simples.
    block(above: blank15, below: blank15, pad(left: 4cm, {
      set text(size: small-size)
      set par(leading: lead1, spacing: lead1, first-line-indent: 0pt, justify: true)
      for p in b.paras { par(runs(p)) }
    }))
  } else if b.t == "list" {
    set par(first-line-indent: 0pt)
    for it in b.items {
      block(above: lead15, below: lead15, pad(left: (S.indent + it.level * 0.75) * 1cm, grid(
        columns: (0.75cm, 1fr),
        it.marker,
        runs(it.runs),
      )))
    }
  } else if b.t == "figure" {
    anchored(b, figure(
      kind: b.kind,
      supplement: b.label,
      caption: caption-of(b.caption),
      block(width: b.width * 1%, {
        image("/img/" + b.img, width: 100%)
        if b.source.len() > 0 {
          set par(leading: lead1, first-line-indent: 0pt, justify: false)
          v(0.4em, weak: true)
          align(center, text(size: small-size)[Fonte: #runs(b.source)])
        }
      }),
    ))
  } else if b.t == "table" {
    let cols = b.rows.map(r => r.map(c => c.cols).sum(default: 0)).fold(1, calc.max)
    let cell(c) = table.cell(colspan: c.cols, rowspan: c.rows, runs(c.runs))
    // O cabeçalho se repete quando a tabela continua em outra página.
    let has-header = b.header and b.rows.len() > 1 and b.rows.first().all(c => c.rows == 1)
    let cells = b.rows.enumerate().map(((i, r)) => {
      if i == 0 and has-header { (table.header(..r.map(cell)),) } else { r.map(cell) }
    }).flatten()
    let rules = if b.kind == "quadro" {
      ()
    } else {
      // Tabela (IBGE): só traços horizontais, sem as laterais.
      let hs = (table.hline(y: 0), table.hline(y: b.rows.len()))
      if b.header and b.rows.len() > 1 { hs.push(table.hline(y: 1)) }
      hs
    }
    let fig = figure(
      kind: b.kind,
      supplement: b.label,
      caption: caption-of(b.caption),
      {
        set text(size: small-size)
        set par(leading: lead1, spacing: lead1, first-line-indent: 0pt, justify: false)
        table(
          columns: (1fr,) * cols,
          stroke: if b.kind == "quadro" { 0.5pt } else { none },
          inset: (x: 5pt, y: 4pt),
          align: left,
          ..rules,
          ..cells,
        )
        if b.source.len() > 0 {
          v(0.4em, weak: true)
          align(left, [Fonte: #runs(b.source)])
        }
      },
    )
    // Tabela alta demais para ficar inteira continua na página seguinte.
    context {
      let tall = measure(fig, width: 16cm).height > 15cm
      show figure: set block(breakable: tall)
      anchored(b, fig)
    }
  } else if b.t == "break" {
    pagebreak(weak: true)
  }
}

#let references = {
  if data.references.len() > 0 {
    heading(level: 1, numbering: none, outlined: true, supplement: [REFERÊNCIAS])[REFERÊNCIAS]
    set par(justify: false, first-line-indent: 0pt, leading: lead1, spacing: 1.2em)
    for r in data.references { par(runs(r)) }
  }
}

// ====================================================== Artigo (NBR 6022)
#if article {
  {
    set par(first-line-indent: 0pt)
    block(width: 100%, below: blank15, align(center, work-title))
    if M.titleEn != "" { block(width: 100%, below: blank15, align(center, emph(M.titleEn))) }
    block(width: 100%, below: blank15, align(right, {
      // Vários autores, separados por ponto e vírgula: um por linha.
      M.author.split(";").map(a => a.trim()).filter(a => a != "").map(a => [#a]).join(linebreak())
      if M.authorNote != "" { footnote(numbering: "*", M.authorNote) }
    }))
    counter(footnote).update(0)
    for a in P.abstracts {
      block(width: 100%, below: lead15, align(center, strong(upper(a.title))))
      {
        set par(leading: lead1, spacing: lead1)
        for p in a.paras { par(runs(p)) }
        v(1.2em)
        par[#strong[#a.keywordsLabel:] #a.keywords]
      }
      v(blank15 - lead15)
    }
  }
  for b in data.body { render-block(b) }
  references
  for b in data.post { render-block(b) }
}

// ========================================== Trabalho acadêmico (NBR 14724)
#if not article {
  // ------------------------------------------------------------ Capa
  if P.cover {
    page(centered[
      #strong(upper(M.institution))
      #if M.course != "" [\ #strong(upper(M.course))]
      #v(1fr)
      #upper(M.author)
      #v(1fr)
      #work-title
      #v(2fr)
      #city-year
    ])
  }

  // A contagem começa na folha de rosto; o número só aparece a partir da
  // primeira folha da parte textual.
  counter(page).update(1)

  // -------------------------------------------------- Folha de rosto
  page(centered[
    #upper(M.author)
    #v(1fr)
    #work-title
    #v(1fr)
    #align(left, nature-block)
    #v(1fr)
    #city-year
  ])

  // --------------------------------------------- Ficha catalográfica
  // É o verso da folha de rosto: não entra na contagem (NBR 14724, 5.3), e a
  // página seguinte é a 2.
  if P.catalogCard != none {
    page(align(center + bottom, image(
      "/img/" + P.catalogCard.img,
      width: P.catalogCard.width * 1cm,
      height: P.catalogCard.height * 1cm,
    )))
    counter(page).update(2)
  }

  // ---------------------------------------------- Folha de aprovação
  if P.approval != none {
    page(centered[
      #upper(M.author)
      #v(blank15)
      #work-title
      #v(blank15)
      #align(left, pad(left: 8cm, {
        set par(leading: lead1, spacing: lead1, first-line-indent: 0pt, justify: true)
        M.nature
      }))
      #v(blank15)
      #align(left)[Aprovado em: #if P.approval.date != "" { P.approval.date } else [\_\_\_\_\_ de \_\_\_\_\_\_\_\_\_\_\_\_\_\_ de \_\_\_\_\_.]]
      #v(blank15)
      #strong[BANCA EXAMINADORA]
      #for e in P.approval.examiners {
        v(1.6cm)
        line(length: 10cm, stroke: 0.5pt)
        v(-0.4em)
        set par(leading: lead1)
        [#e.name]
        if e.institution != "" [\ #e.institution]
      }
    ])
  }

  // ------------------------------------------------------- Dedicatória
  if P.dedication != none {
    page[
      #v(1fr)
      #pad(left: 8cm, {
        set par(first-line-indent: 0pt, justify: true)
        lines(P.dedication)
      })
    ]
  }

  // ---------------------------------------------------- Agradecimentos
  if P.acknowledgments != none {
    page[
      #ptitle("Agradecimentos")
      #for p in P.acknowledgments { par(runs(p)) }
    ]
  }

  // ---------------------------------------------------------- Epígrafe
  if P.epigraph != none {
    page[
      #v(1fr)
      #pad(left: 8cm, {
        set par(first-line-indent: 0pt, justify: true)
        lines(P.epigraph.text)
        if P.epigraph.author != "" {
          v(0.6em)
          align(right, [(#P.epigraph.author)])
        }
      })
    ]
  }

  // ------------------------------------------------ Resumo e abstract
  for a in P.abstracts {
    page[
      #ptitle(a.title)
      #set par(first-line-indent: 0pt)
      #for p in a.paras { par(runs(p)) }
      #v(blank15 - lead15)
      #par[#strong[#a.keywordsLabel:] #a.keywords]
    ]
  }

  // ----------------------------- Listas de ilustrações e de tabelas
  for l in P.lists {
    page[
      #ptitle(l.title)
      #outline(title: none, target: figure.where(kind: l.kind))
    ]
  }

  // ---------------------------------------------------- Lista de siglas
  if P.abbreviations != none {
    page[
      #ptitle(P.abbreviations.title)
      #set par(first-line-indent: 0pt, justify: false)
      #context {
        // A coluna acompanha a maior sigla, sem espremer os significados.
        let widest = P.abbreviations.items.map(a => measure([#a.term]).width).fold(0pt, calc.max)
        grid(
          columns: (calc.min(widest, 5cm), 1fr),
          column-gutter: 0.75cm,
          row-gutter: lead15,
          ..P.abbreviations.items.map(a => ([#a.term], [#a.meaning])).flatten(),
        )
      }
    ]
  }

  // ----------------------------------------------------------- Sumário
  if P.toc {
    page[
      #ptitle("Sumário")
      #outline(title: none, depth: 5, target: heading)
    ]
  }
}

// ------------------------------------------------- Parte textual
#set page(header: page-number, header-ascent: number-ascent) if not article

#if not article {
  for b in data.body { render-block(b) }
  references
  for b in data.post { render-block(b) }
}
