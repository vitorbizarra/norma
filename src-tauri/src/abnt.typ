// Modelo ABNT (NBR 14724, 6024, 6027, 6023, 10520).
// O documento chega como dados em /doc.json: nenhum texto do usuário é
// interpretado como marcação Typst, então não há nada a escapar.

#let data = json("/doc.json")
#let S = data.settings
#let M = data.meta
#let P = data.pre

#let fonts = if S.font == "arial" {
  ("Arial", "Liberation Sans", "Arimo", "Helvetica", "Libertinus Serif")
} else {
  ("Times New Roman", "Liberation Serif", "Tinos", "Times", "Libertinus Serif")
}
#let body-size = S.size * 1pt
#let small-size = S.small * 1pt

// Com as bordas da linha em ascendente/descendente, estas entrelinhas
// reproduzem o espaçamento 1,5 e o simples do Word nas fontes Times e Arial.
#let lead15 = 0.62em
#let lead1 = 0.05em
// Uma linha em branco de espaçamento 1,5 entre dois blocos.
#let blank15 = 2.34em

#set document(title: M.title, author: M.author)
#set page(
  paper: "a4",
  margin: (top: 3cm, left: 3cm, right: 2cm, bottom: 2cm),
  header: none,
  footer: none,
)
#set text(
  font: fonts,
  size: body-size,
  lang: "pt",
  region: "BR",
  top-edge: "ascender",
  bottom-edge: "descender",
  hyphenate: false,
)
#set par(
  justify: true,
  leading: lead15,
  spacing: lead15,
  first-line-indent: (amount: S.indent * 1cm, all: true),
)

// Trechos de texto com negrito, itálico, sublinhado, sobrescrito e subscrito.
#let run(r) = {
  if r.at("br", default: false) {
    linebreak()
  } else {
    let c = text(r.s)
    if r.at("b", default: false) { c = strong(c) }
    if r.at("i", default: false) { c = emph(c) }
    if r.at("u", default: false) { c = underline(c) }
    if r.at("sup", default: false) { c = super(c) }
    if r.at("sub", default: false) { c = sub(c) }
    c
  }
}
#let runs(rs) = rs.map(run).join()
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
  if it.level == 1 { pagebreak(weak: true) }
  set par(first-line-indent: 0pt, justify: false)
  set text(size: body-size, weight: "regular", style: "normal")
  if it.numbering == none {
    block(width: 100%, above: blank15, below: blank15, sticky: true, align(center, strong(it.body)))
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

// Sumário (NBR 6027): indicativos à esquerda, títulos alinhados entre si,
// mesma tipografia das seções no texto, pontilhado até a página.
#show outline.entry: it => {
  let el = it.element
  let style = b => if el.numbering == none { strong(b) } else { heading-style(el.level, b) }
  set par(first-line-indent: 0pt, justify: false, leading: lead15, spacing: lead15)
  link(el.location(), grid(
    columns: (num-width, 1fr),
    style(if it.prefix() != none { it.prefix() } else { [] }),
    [#style(el.body)#box(width: 1fr, inset: (x: 0.25em), repeat(gap: 0.2em)[.])#it.page()],
  ))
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
    linebreak()
    [Coorientador(a): #M.coadvisor]
  }
})

#let centered(body) = {
  set par(first-line-indent: 0pt, justify: false)
  set align(center)
  body
}

// ---------------------------------------------------------------- Capa
#if P.cover {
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
#counter(page).update(1)

// ---------------------------------------------------- Folha de rosto
#page(centered[
  #upper(M.author)
  #v(1fr)
  #work-title
  #v(1fr)
  #align(left, nature-block)
  #v(1fr)
  #city-year
])

// ------------------------------------------------ Folha de aprovação
#if P.approval != none {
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

// --------------------------------------------------------- Dedicatória
#if P.dedication != none {
  page[
    #v(1fr)
    #pad(left: 8cm, {
      set par(first-line-indent: 0pt, justify: true)
      lines(P.dedication)
    })
  ]
}

// ------------------------------------------------------ Agradecimentos
#if P.acknowledgments != none {
  page[
    #ptitle("Agradecimentos")
    #for p in P.acknowledgments { par(runs(p)) }
  ]
}

// ------------------------------------------------------------ Epígrafe
#if P.epigraph != none {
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

// -------------------------------------------------- Resumo e abstract
#for a in P.abstracts {
  page[
    #ptitle(a.title)
    #set par(first-line-indent: 0pt)
    #for p in a.paras { par(runs(p)) }
    #v(blank15 - lead15)
    #par[#strong[#a.keywordsLabel:] #a.keywords]
  ]
}

// ------------------------------------------------------------- Sumário
#if P.toc {
  page[
    #ptitle("Sumário")
    #outline(title: none, depth: 5)
  ]
}

// ----------------------------------------------------- Parte textual
#set page(
  header: context align(right, text(size: small-size, counter(page).display())),
  header-ascent: 1cm,
)

#for b in data.body {
  if b.t == "h" {
    heading(level: b.level, numbering: "1.1", runs(b.runs))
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
    let items = b.items.map(runs)
    if b.ordered {
      enum(indent: S.indent * 1cm, spacing: lead15, ..items)
    } else {
      list(indent: S.indent * 1cm, spacing: lead15, ..items)
    }
  } else if b.t == "break" {
    pagebreak(weak: true)
  }
}

// ---------------------------------------------------------- Referências
#if data.references.len() > 0 {
  heading(level: 1, numbering: none, outlined: true)[REFERÊNCIAS]
  set par(justify: false, first-line-indent: 0pt, leading: lead1, spacing: 1.2em)
  for r in data.references { par(runs(r)) }
}
