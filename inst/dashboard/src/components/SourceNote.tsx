import { SOURCE_TEXT, type Definition } from "../data/measures";

/**
 * Where a definition comes from, as a line of text. A "guidance" definition
 * also links to the NHS England page it follows, in a new tab.
 */
export function SourceNote({ def }: { def: Definition }) {
  return (
    <span className="src">
      {SOURCE_TEXT[def.source]}
      {def.url && (
        <>
          {" "}
          <a href={def.url} target="_blank" rel="noopener">
            View the guidance on NHS England's website
          </a>
          .
        </>
      )}
    </span>
  );
}
