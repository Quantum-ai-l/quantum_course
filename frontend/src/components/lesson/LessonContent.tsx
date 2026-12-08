import parse, { domToReact, Element, type DOMNode, type HTMLReactParserOptions } from "html-react-parser";
import type { CircuitDef } from "@/lib/demo";
import { highlightPython } from "@/lib/lesson/highlight";
import { renderMath } from "@/lib/lesson/math";
import { Callout, type CalloutKind } from "./Callout";
import { CircuitEmbed } from "./CircuitEmbed";
import { CodeTabs } from "./CodeTabs";
import { TermTooltip } from "./TermTooltip";

/** Текст узла целиком (сущности уже раскодированы парсером). */
function textOf(nodes: DOMNode[]): string {
  return nodes
    .map((n) => ("data" in n && typeof n.data === "string" ? n.data : "children" in n ? textOf(n.children as DOMNode[]) : ""))
    .join("");
}

const hasClass = (el: Element, cls: string) => (el.attribs.class ?? "").split(/\s+/).includes(cls);

/** Код подсвечивается на сервере (ТЗ фронтенда, 9): в браузер Shiki не попадает. */
async function HighlightedCode({ panes, colabUrl }: { panes: { lib: "python" | "qiskit" | "pennylane"; code: string }[]; colabUrl?: string }) {
  const ready = await Promise.all(panes.map(async (p) => ({ ...p, html: await highlightPython(p.code) })));
  return <CodeTabs panes={ready} colabUrl={colabUrl} />;
}

/**
 * Отрисовка HTML занятия по контракту ТЗ бэкенда, 7.2: каждый элемент контракта
 * превращается в свой компонент, остальная разметка остаётся обычным текстом.
 * HTML уже очищен сервером (nh3), поэтому здесь не фильтруется повторно.
 */
export async function LessonContent({
  html,
  terms,
  circuits,
  colabUrl,
}: {
  html: string;
  terms: Record<string, { term: string; definition: string }>;
  circuits: Record<string, { title: string; definition: CircuitDef }>;
  colabUrl?: string;
}) {

  const options: HTMLReactParserOptions = {
    replace(node) {
      if (!(node instanceof Element)) return undefined;
      const children = () => domToReact(node.children as DOMNode[], options);

      // Заголовки разделов: якорь для оглавления и «Продолжить»
      if (node.name === "h2" || node.name === "h3") {
        const H = node.name;
        return (
          <H id={node.attribs.id} className={`scroll-mt-24 ${H === "h2" ? "mt-12 text-h3" : "mt-6 text-h4"}`}>
            {children()}
          </H>
        );
      }

      if (node.name === "div" && hasClass(node, "callout")) {
        return <Callout kind={(node.attribs["data-kind"] ?? "note") as CalloutKind}>{children()}</Callout>;
      }

      if (node.name === "span" && hasClass(node, "term")) {
        const slug = node.attribs["data-term"] ?? "";
        const term = terms[slug];
        if (!term) return <span>{children()}</span>;
        return (
          <TermTooltip slug={slug} title={term.term} definition={term.definition}>
            {children()}
          </TermTooltip>
        );
      }

      if (hasClass(node, "math")) {
        const display = hasClass(node, "display");
        const math = renderMath(textOf(node.children as DOMNode[]), display);
        return display ? (
          <div className="math-display my-6 overflow-x-auto py-2 text-center" dangerouslySetInnerHTML={{ __html: math }} />
        ) : (
          <span dangerouslySetInnerHTML={{ __html: math }} />
        );
      }

      if (node.name === "div" && hasClass(node, "code-tabs")) {
        const panes = node.children
          .filter((c): c is Element => c instanceof Element && c.name === "pre")
          .map((pre) => ({
            lib: (["python", "pennylane"].includes(pre.attribs["data-lib"] ?? "") ? pre.attribs["data-lib"] : "qiskit") as "python" | "qiskit" | "pennylane",
            code: textOf(pre.children as DOMNode[]),
          }));
        return <HighlightedCode panes={panes} colabUrl={colabUrl} />;
      }

      if (node.name === "div" && hasClass(node, "circuit")) {
        const id = node.attribs["data-circuit-id"] ?? "";
        return <CircuitEmbed id={id} circuit={circuits[id]} />;
      }

      if (node.name === "figure") {
        const img = node.children.find((c): c is Element => c instanceof Element && c.name === "img");
        const caption = node.children.find((c): c is Element => c instanceof Element && c.name === "figcaption");
        return (
          <figure className="my-6 flex flex-col items-center gap-2">
            {img && (
              // Файлы занятий отдаются по подписанным ссылкам хранилища; next/image подключим вместе с ним
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img.attribs.src} alt={img.attribs.alt ?? ""} loading="lazy" className="max-w-full rounded border border-line" />
            )}
            {caption && (
              <figcaption className="text-code text-muted">{domToReact(caption.children as DOMNode[], options)}</figcaption>
            )}
          </figure>
        );
      }

      if (node.name === "a") {
        const external = /^https?:/.test(node.attribs.href ?? "");
        return (
          <a
            href={node.attribs.href}
            className="text-primary underline underline-offset-2"
            {...(external ? { target: "_blank", rel: "noopener" } : {})}
          >
            {children()}
          </a>
        );
      }

      return undefined;
    },
  };

  return <div className="lesson-prose text-lesson">{parse(html.trim(), options)}</div>;
}
