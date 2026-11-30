import { notFound } from "next/navigation";

/** Любой неизвестный адрес внутри языка — страница 404 со своей шапкой и переводами. */
export default function CatchAll() {
  notFound();
}
