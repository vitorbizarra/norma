import { ImagePlus, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useRef } from "react";
import { buildNature, isArticle, templateById } from "../abnt/templates";
import { IMAGE_ACCEPT, readImage, type PickedImage } from "../images";
import type { Abbreviation, Meta, NormaDoc, Sections, Settings } from "../types";

interface Props {
  doc: NormaDoc;
  onChange: (doc: NormaDoc) => void;
  onError: (message: string) => void;
}

export function DataPanel({ doc, onChange, onError }: Props) {
  const m = doc.meta;
  const setMeta = (patch: Partial<Meta>) => {
    const meta = { ...m, ...patch };
    // A natureza acompanha curso, instituição e título até ser editada à mão.
    if (!meta.natureEdited && !("nature" in patch)) meta.nature = buildNature(doc.template, meta);
    onChange({ ...doc, meta });
  };
  const setSections = (patch: Partial<Sections>) => onChange({ ...doc, sections: { ...doc.sections, ...patch } });
  const setSettings = (patch: Partial<Settings>) => onChange({ ...doc, settings: { ...doc.settings, ...patch } });

  const field = (key: keyof Meta, label: string, opts: { placeholder?: string; hint?: string } = {}) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        value={m[key] as string}
        placeholder={opts.placeholder}
        onChange={(e) => setMeta({ [key]: e.target.value } as Partial<Meta>)}
      />
      {opts.hint && <span className="field-hint">{opts.hint}</span>}
    </label>
  );
  const area = (key: keyof Meta, label: string, rows = 4, placeholder?: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <textarea
        rows={rows}
        value={m[key] as string}
        placeholder={placeholder}
        onChange={(e) => setMeta({ [key]: e.target.value } as Partial<Meta>)}
      />
    </label>
  );
  const toggle = (key: keyof Sections, label: string, hint: string, required = false) => (
    <label className="toggle-row">
      <input type="checkbox" checked={doc.sections[key]} onChange={(e) => setSections({ [key]: e.target.checked })} />
      <span>
        <span className="toggle-label">
          {label}
          {required && <span className="req">obrigatório</span>}
        </span>
        <span className="field-hint">{hint}</span>
      </span>
    </label>
  );
  function segmented<T extends string | number>(value: T, options: [T, string][], onPick: (v: T) => void) {
    return (
      <div className="segmented" role="radiogroup">
        {options.map(([v, label]) => (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={value === v}
            className={value === v ? "is-active" : ""}
            onClick={() => onPick(v)}
          >
            {label}
          </button>
        ))}
      </div>
    );
  }

  const formatting = (
    <section className="group">
      <h2>Formatação</h2>
      <p className="group-hint">
        Margens (3 cm superior e esquerda, 2 cm inferior e direita), espaçamento 1,5 e papel A4 seguem a NBR 14724 e
        não mudam.
      </p>
      <div className="setting-row">
        <span>Fonte</span>
        {segmented(doc.settings.font, [["times", "Times New Roman"], ["arial", "Arial"]], (font) => setSettings({ font }))}
      </div>
      <div className="setting-row">
        <span>Tamanho do texto</span>
        {segmented(doc.settings.size, [[12, "12 pt"], [11, "11 pt"]], (size) => setSettings({ size }))}
      </div>
      <div className="setting-row">
        <span>Citações longas e paginação</span>
        {segmented(doc.settings.small, [[10, "10 pt"], [11, "11 pt"]], (small) => setSettings({ small }))}
      </div>
      <div className="setting-row">
        <span>Recuo do parágrafo</span>
        {segmented(doc.settings.indent, [[1.25, "1,25 cm"], [1.5, "1,5 cm"], [2, "2 cm"]], (indent) =>
          setSettings({ indent }),
        )}
      </div>
      <div className="setting-row">
        <span>Autor nas citações</span>
        {segmented(
          doc.settings.citationStyle,
          [["2023", "(Silva, 2020) — NBR 10520:2023"], ["2002", "(SILVA, 2020) — 2002"]],
          (citationStyle) => setSettings({ citationStyle }),
        )}
      </div>
    </section>
  );

  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  const article = isArticle(doc);
  const abstracts = (
    <>
      {toggle("abstractPt", "Resumo", article ? "Na língua do texto, de 100 a 250 palavras, seguido das palavras-chave." : "Em português, de 150 a 500 palavras, seguido das palavras-chave.", true)}
      {doc.sections.abstractPt && (
        <div className="nested">
          {area("abstractPt", `Resumo (${words(m.abstractPt)} palavras)`, 7)}
          {field("keywordsPt", "Palavras-chave", { placeholder: "Separadas por ponto e vírgula; termine com ponto." })}
        </div>
      )}
      {toggle("abstractEn", "Abstract", "Resumo em língua estrangeira, com as keywords.", true)}
      {doc.sections.abstractEn && (
        <div className="nested">
          {area("abstractEn", `Abstract (${words(m.abstractEn)} words)`, 7)}
          {field("keywordsEn", "Keywords")}
        </div>
      )}
    </>
  );

  if (article)
    return (
      <div className="panel-scroll">
        <div className="panel">
          <header className="panel-head">
            <h1>Dados do artigo</h1>
            <p>NBR 6022: título, autoria e resumos abrem a primeira página, seguidos do texto, sem capa nem sumário.</p>
          </header>
          <section className="group">
            <h2>Identificação</h2>
            {field("title", "Título")}
            {field("subtitle", "Subtítulo", { hint: "Opcional. Aparece após dois-pontos, sem negrito." })}
            {field("titleEn", "Título em língua estrangeira", { placeholder: "Opcional", hint: "Vai em itálico, logo abaixo do título." })}
            {field("author", "Autor(a)", { placeholder: "Nome completo; vários autores separados por ponto e vírgula" })}
            {area("authorNote", "Nota sobre a autoria", 2, "Breve currículo e contato, ex.: Graduanda em Direito pela Universidade X. E-mail: …")}
          </section>
          <section className="group">
            <h2>Resumos</h2>
            {abstracts}
          </section>
          {formatting}
        </div>
      </div>
    );

  return (
    <div className="panel-scroll">
      <div className="panel">
        <header className="panel-head">
          <h1>Dados do trabalho</h1>
          <p>{templateById(doc.template).name}. Estes dados formam a capa, a folha de rosto e os elementos pré-textuais.</p>
        </header>

        <section className="group">
          <h2>Identificação</h2>
          <div className="grid-2">
            {field("institution", "Instituição", { placeholder: "Universidade Federal de …" })}
            {field("course", "Curso ou programa", { placeholder: "Curso de Ciência da Computação" })}
          </div>
          {field("author", "Autor(a)", { placeholder: "Nome completo" })}
          {field("title", "Título")}
          {field("subtitle", "Subtítulo", { hint: "Opcional. Aparece após dois-pontos, sem negrito." })}
          <div className="grid-2">
            {field("city", "Cidade")}
            {field("year", "Ano de entrega")}
          </div>
        </section>

        <section className="group">
          <h2>Orientação e natureza</h2>
          <div className="grid-2">
            {field("advisor", "Orientador(a)", { placeholder: "Prof. Dr. …" })}
            {field("coadvisor", "Coorientador(a)", { placeholder: "Opcional" })}
          </div>
          {field("degree", "Título pretendido", { placeholder: templateById(doc.template).degreeHint })}
          <label className="field">
            <span className="field-label">
              Natureza do trabalho
              {m.natureEdited && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onChange({ ...doc, meta: { ...m, natureEdited: false, nature: buildNature(doc.template, m) } })}
                >
                  <RotateCcw size={12} /> restaurar texto do modelo
                </button>
              )}
            </span>
            <textarea
              rows={3}
              value={m.nature}
              onChange={(e) => onChange({ ...doc, meta: { ...m, nature: e.target.value, natureEdited: true } })}
            />
            <span className="field-hint">Vai na folha de rosto, recuada a partir do meio da página, em espaço simples.</span>
          </label>
        </section>

        <section className="group">
          <h2>Elementos pré-textuais</h2>
          {toggle("cover", "Capa", "Instituição, autor, título, cidade e ano.", true)}
          <div className="toggle-row is-static">
            <input type="checkbox" checked disabled aria-label="Folha de rosto" />
            <span>
              <span className="toggle-label">
                Folha de rosto<span className="req">obrigatório</span>
              </span>
              <span className="field-hint">Montada com os dados acima. A contagem das páginas começa aqui.</span>
            </span>
          </div>
          {toggle("catalogCard", "Ficha catalográfica", "Feita pela biblioteca. Vai logo após a folha de rosto e não entra na contagem das páginas.")}
          {doc.sections.catalogCard && (
            <div className="nested">
              <CatalogCard card={m.catalogCard} onChange={(catalogCard) => setMeta({ catalogCard })} onError={onError} />
            </div>
          )}
          {toggle("approval", "Folha de aprovação", "Data de aprovação e banca examinadora.")}
          {doc.sections.approval && (
            <div className="nested">
              {field("approvalDate", "Data de aprovação", { placeholder: "Em branco para preencher à mão" })}
              {m.examiners.map((e, i) => (
                <div className="grid-2" key={i}>
                  <label className="field">
                    <span className="field-label">Examinador(a) {i + 1}</span>
                    <input
                      value={e.name}
                      placeholder={i === 0 ? "Prof. Dr. … (Orientador)" : "Prof. Dr. …"}
                      onChange={(ev) =>
                        setMeta({ examiners: m.examiners.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)) })
                      }
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Instituição</span>
                    <input
                      value={e.institution}
                      onChange={(ev) =>
                        setMeta({
                          examiners: m.examiners.map((x, j) => (j === i ? { ...x, institution: ev.target.value } : x)),
                        })
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
          )}
          {toggle("dedication", "Dedicatória", "Texto curto no pé da página, à direita.")}
          {doc.sections.dedication && <div className="nested">{area("dedication", "Dedicatória", 3)}</div>}
          {toggle("acknowledgments", "Agradecimentos", "Uma página com título centralizado.")}
          {doc.sections.acknowledgments && (
            <div className="nested">{area("acknowledgments", "Agradecimentos", 6, "Um parágrafo por linha.")}</div>
          )}
          {toggle("epigraph", "Epígrafe", "Citação seguida da autoria, no pé da página.")}
          {doc.sections.epigraph && (
            <div className="nested">
              {area("epigraph", "Epígrafe", 3)}
              {field("epigraphAuthor", "Autoria da epígrafe")}
            </div>
          )}
          {abstracts}
          {toggle("lists", "Listas de ilustrações e de tabelas", "Uma lista para cada tipo usado no texto (figuras, gráficos, quadros, tabelas…), antes do sumário.")}
          {toggle("abbreviations", "Lista de siglas", "Siglas e seus significados, antes do sumário. A ordem alfabética é automática.")}
          {doc.sections.abbreviations && (
            <div className="nested">
              <Abbreviations list={m.abbreviations} onChange={(abbreviations) => setMeta({ abbreviations })} />
            </div>
          )}
          {toggle("toc", "Sumário", "Gerado a partir dos títulos das seções, com as páginas.", true)}
        </section>

        {formatting}
      </div>
    </div>
  );
}

function CatalogCard({ card, onChange, onError }: { card: PickedImage | null; onChange: (card: PickedImage | null) => void; onError: (message: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLButtonElement>(null);
  // A leitura leva um instante: grava com a função atual, para não desfazer o que foi digitado nesse meio-tempo.
  const change = useRef(onChange);
  change.current = onChange;
  return (
    <div className="card-field">
      {card && <img src={card.src} alt="Ficha catalográfica anexada" />}
      <div className="card-actions">
        <button ref={pick} type="button" className="btn" onClick={() => input.current?.click()}>
          <ImagePlus size={15} strokeWidth={1.6} /> {card ? "Trocar imagem" : "Anexar imagem"}
        </button>
        {card && (
          <button type="button" className="btn" onClick={() => (onChange(null), pick.current?.focus())}>
            <Trash2 size={15} strokeWidth={1.6} /> Remover
          </button>
        )}
      </div>
      <span className="field-hint">
        PNG, JPG, GIF, SVG ou WebP. Se a biblioteca enviou um PDF, salve a ficha como imagem. Sem imagem, a página não aparece.
      </span>
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        aria-label="Imagem da ficha catalográfica"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const image = await readImage(file);
            // Se o documento foi trocado nesse meio-tempo, a imagem não vai para lugar nenhum.
            if (input.current) change.current(image);
          } catch (err) {
            onError(err instanceof Error ? err.message : String(err));
          }
        }}
      />
    </div>
  );
}

function Abbreviations({ list, onChange }: { list: Abbreviation[]; onChange: (list: Abbreviation[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // Sempre há uma linha para digitar, que só é guardada quando preenchida.
  const rows = list.length ? list : [{ term: "", meaning: "" }];
  const set = (i: number, patch: Partial<Abbreviation>) => onChange(rows.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const focusRow = (i: number) => requestAnimationFrame(() => box.current?.querySelectorAll<HTMLInputElement>(".abbr-term")[i]?.focus());
  const add = (at: number) => {
    onChange([...rows.slice(0, at), { term: "", meaning: "" }, ...rows.slice(at)]);
    focusRow(at);
  };
  const remove = (i: number) => {
    onChange(rows.filter((_, j) => j !== i));
    focusRow(Math.max(0, i - 1));
  };

  return (
    <div className="abbr" ref={box}>
      <div className="abbr-row" aria-hidden="true">
        <span className="field-label">Sigla</span>
        <span className="field-label">Significado</span>
      </div>
      {rows.map((a, i) => (
        <div
          className="abbr-row"
          key={i}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
            e.preventDefault();
            add(i + 1);
          }}
        >
          <input className="abbr-term" aria-label={`Sigla ${i + 1}`} value={a.term} placeholder={i === 0 ? "ABNT" : undefined} onChange={(e) => set(i, { term: e.target.value })} />
          <input
            aria-label={`Significado da sigla ${i + 1}`}
            value={a.meaning}
            placeholder={i === 0 ? "Associação Brasileira de Normas Técnicas" : undefined}
            onChange={(e) => set(i, { meaning: e.target.value })}
          />
          <button type="button" className="icon-btn" title="Remover sigla" aria-label={`Remover ${a.term || `sigla ${i + 1}`}`} onClick={() => remove(i)}>
            <X size={14} />
          </button>
        </div>
      ))}
      <button type="button" className="link-btn" onClick={() => add(rows.length)}>
        <Plus size={12} /> adicionar sigla
      </button>
    </div>
  );
}
