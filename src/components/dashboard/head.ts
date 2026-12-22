const BRAND = "كرتي اونلاين";

/** Shared head() metadata so every page carries its own title and description. */
export function pageHead(title: string, description: string) {
  const full = `${title} | ${BRAND}`;
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}
