"use client";

import parse, { domToReact, Element, type DOMNode, type HTMLReactParserOptions } from "html-react-parser";
import katex from "katex";
import { Bookmark, Lightbulb, ListChecks, NotebookPen, Target } from "lucide-react";
import { CodeTabs } from "@/components/lesson/CodeTabs";
import { TermTooltip } from "@/components/lesson/TermTooltip";
import { CircuitView } from "@/components/quantum/CircuitView";
import type { CircuitDef } from "@/lib/demo";

const LOOK = {
  goals: { line: "border-ink", bg: "", Icon: Target },
  analogy: { line: "border-quantum", bg: "bg-surface", Icon: Lightbulb },
  note: { line: "border-muted", bg: "", Icon: NotebookPen },
  try: { line: "border-ink", bg: "bg-surface", Icon: ListChecks },
  remember: { line: "border-ink", bg: "", Icon: Bookmark },
} as const;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const textOf = (nodes: DOMNode[]): string =>
  nodes.map((n) => ("data" in n && typeof n.data === "string" ? n.data : "children" in n ? textOf(n.children as DOMNode[]) : "")).join("");
const hasClass = (el: Element, cls: string) => (el.attribs.class ?? "").split(/\s+/).includes(cls);

/**
 * Предпросмотр занятия в редакторе (ТЗ фронтенда, 5.7): тот же HTML и те же компоненты,
 * что видит пользователь. Отличие одно — код без подсветки Shiki (она делается на сервере);
 * с API предпросмотр придёт готовым из GET /admin/lessons/{id}/preview.
 */
export function LessonPreview({
  html,
  terms,
  calloutLabels,
  circuits,
}: {
  html: string;
  terms: Record<string, { term: string; definition: string }>;
  circuits: Record<string, { title: string; definition: CircuitDef }>;
  /** Подписи выносок на языке содержимого, а не интерфейса */
  calloutLabels: Record<string, string>;
}) {

  const options: HTMLReactParserOptions = {
    replace(node) {
      if (!(node instanceof Element)) return undefined;
      const children = () => domToReact(node.children as DOMNode[], options);
      if (node.name === "h2" || node.name === "h3") {
        const H = node.name;
        return <H id={`preview-${node.attribs.id}`} className={H === "h2" ? "mt-12 text-h3" : "mt-6 text-h4"}>{children()}</H>;
      }
      if (node.name === "div" && hasClass(node, "callout")) {
        const kind = (node.attribs["data-kind"] ?? "note") as keyof typeof LOOK;
        const { line, bg, Icon } = LOOK[kind] ?? LOOK.note;
        return (
          <aside className={`my-6 border-l-2 ${line} ${bg} px-6 py-4`}>
            <p className="mb-2 flex items-center gap-2 text-label font-medium uppercase text-ink">
              <Icon aria-hidden="true" size={16} strokeWidth={1.5} /> {calloutLabels[kind]}
            </p>
            <div className="callout-body">{children()}</div>
          </aside>
        );
      }
      if (node.name === "span" && hasClass(node, "term")) {
        const slug = node.attribs["data-term"] ?? "";
        const term = terms[slug];
        return term ? (
          <TermTooltip slug={slug} title={term.term} definition={term.definition}>{children()}</TermTooltip>
        ) : (
          <span className="text-danger underline decoration-wavy">{children()}</span>
        );
      }
      if (hasClass(node, "math")) {
        const display = hasClass(node, "display");
        const html = katex.renderToString(textOf(node.children as DOMNode[]), { displayMode: display, output: "htmlAndMathml", throwOnError: false });
        return display ? <div className="my-6 overflow-x-auto py-2 text-center" dangerouslySetInnerHTML={{ __html: html }} /> : <span dangerouslySetInnerHTML={{ __html: html }} />;
      }
      if (node.name === "div" && hasClass(node, "code-tabs")) {
        const panes = node.children
          .filter((c): c is Element => c instanceof Element && c.name === "pre")
          .map((pre) => {
            const code = textOf(pre.children as DOMNode[]);
            return {
              lib: (["python", "pennylane"].includes(pre.attribs["data-lib"] ?? "") ? pre.attribs["data-lib"] : "qiskit") as "python" | "qiskit" | "pennylane",
              code,
              html: `<pre><code>${code.split("\n").map((l) => `<span class="line">${esc(l)}</span>`).join("\n")}</code></pre>`,
            };
          });
        return panes.length ? <CodeTabs panes={panes} /> : null;
      }
      if (node.name === "div" && hasClass(node, "circuit")) {
        const c = circuits[node.attribs["data-circuit-id"] ?? ""];
        return c ? (
          <figure className="my-6 flex flex-col gap-4 rounded border border-line p-6">
            <div className="overflow-x-auto"><CircuitView circuit={c.definition} title={c.title} /></div>
            <figcaption className="border-t border-line pt-4 font-mono text-label text-muted">{c.title}</figcaption>
          </figure>
        ) : null;
      }
      if (node.name === "figure") {
        const img = node.children.find((c): c is Element => c instanceof Element && c.name === "img");
        const cap = node.children.find((c): c is Element => c instanceof Element && c.name === "figcaption");
        return (
          <figure className="my-6 flex flex-col items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {img?.attribs.src && <img src={img.attribs.src} alt={img.attribs.alt ?? ""} className="max-w-full rounded border border-line" />}
            {cap && <figcaption className="text-code text-muted">{domToReact(cap.children as DOMNode[], options)}</figcaption>}
          </figure>
        );
      }
      if (node.name === "a") {
        return <a href={node.attribs.href} target="_blank" rel="noopener" className="text-primary underline underline-offset-2">{children()}</a>;
      }
      return undefined;
    },
  };

  return <div className="lesson-prose text-lesson">{parse(html, options)}</div>;
}
