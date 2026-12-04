import { useEffect } from "react";
import { Abbr } from "../components/Abbr";
import { DataTable, type Column } from "../components/DataTable";
import { dataUrl, loadParquet, useAsync, type FileEntry, type Manifest } from "../data/load";
import type { DictionaryRow, TablesRow } from "../data/schema.gen";
import { nf } from "../lib/format";
import { useAnnounce } from "../state/live";

const OGL_URL = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/";

interface TableDoc {
  table: string;
  description: string | null;
  partitioned: boolean;
  columns: DictionaryRow[];
  /** The table's files: one per season, newest first, or the single shared file. */
  files: FileEntry[];
}

/**
 * Groups the dictionary's columns by table, in the order of tables.parquet,
 * with each table's files from the manifest. A table missing from
 * tables.parquet (or a deployment without it) still gets its columns.
 */
export function tableDocs(manifest: Manifest, dictionary: readonly DictionaryRow[], tables: readonly TablesRow[]): TableDoc[] {
  const names = [...new Set([...tables.map((t) => t.table), ...dictionary.map((d) => d.table)])];
  return names.map((name) => {
    const info = tables.find((t) => t.table === name);
    const seasonal = [...manifest.seasons]
      .reverse()
      .flatMap((s) => (s.files[name] ? [s.files[name]] : []));
    const shared = manifest.tables[name];
    return {
      table: name,
      description: info?.description ?? null,
      partitioned: info?.partitioned ?? seasonal.length > 0,
      columns: dictionary.filter((d) => d.table === name),
      files: shared ? [shared] : seasonal,
    };
  });
}

/** The dictionary as CSV text, one row per column, quoting fields that need it. */
export function dictionaryCsv(dictionary: readonly DictionaryRow[]): string {
  const cell = (v: string | boolean | null) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["table", "column", "type", "key", "metric", "description"] as const;
  return [head.join(","), ...dictionary.map((d) => head.map((h) => cell(d[h])).join(","))].join("\n") + "\n";
}

const COLUMNS: Column<DictionaryRow>[] = [
  {
    key: "column",
    label: "Column",
    rowHeader: true,
    render: (d) => (
      <>
        <code>{d.column}</code>
        {d.key && <span className="tag">key</span>}
      </>
    ),
  },
  { key: "type", label: "Type", render: (d) => d.type },
  { key: "description", label: "Description", render: (d) => <Abbr text={d.description ?? ""} /> },
];

function Files({ doc }: { doc: TableDoc }) {
  if (!doc.files.length) return <p>No file for this table was published with this build.</p>;
  const link = (f: FileEntry) => (
    <>
      <a href={dataUrl(f.path)} download>
        {f.path}
      </a>{" "}
      ({nf.format(f.rows)} {f.rows === 1 ? "row" : "rows"})
    </>
  );
  if (doc.files.length === 1 && !doc.partitioned) return <p>File: {link(doc.files[0]!)}.</p>;
  return (
    <>
      <p>One file per season, each with the same columns:</p>
      <ul className="files">
        {doc.files.map((f) => (
          <li key={f.path}>{link(f)}</li>
        ))}
      </ul>
    </>
  );
}

/** The data files behind the site, and what every column holds, from the published data dictionary. */
export function Dictionary({ manifest }: { manifest: Manifest }) {
  const announce = useAnnounce();
  const dictPath = manifest.tables.dictionary?.path;
  const tablesPath = manifest.tables.tables?.path;
  const data = useAsync(
    async () => {
      const [dictionary, tables] = await Promise.all([
        dictPath ? loadParquet<DictionaryRow>(dictPath) : Promise.reject(new Error("No data dictionary was published with this build.")),
        // Builds before 0.5.0 had no tables.parquet; the page still works without it.
        tablesPath ? loadParquet<TablesRow>(tablesPath) : Promise.resolve([]),
      ]);
      return { dictionary, tables };
    },
    `${dictPath}|${tablesPath}`,
  );

  // A link such as dictionary/#table-trusts: scroll to it once the page is drawn (see About).
  const drawn = !!data.data;
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id && drawn) document.getElementById(id)?.scrollIntoView?.({ behavior: "instant" });
  }, [drawn]);

  const downloadCsv = () => {
    if (!data.data) return;
    const blob = new Blob([dictionaryCsv(data.data.dictionary)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "dictionary.csv";
    a.click();
    URL.revokeObjectURL(a.href);
    announce("Downloaded dictionary.csv.");
  };

  let body;
  if (data.error) body = <p role="alert">The data dictionary couldn't be loaded: {data.error.message}</p>;
  else if (!data.data) body = <p aria-busy="true">Loading the data dictionary…</p>;
  const docs = data.data ? tableDocs(manifest, data.data.dictionary, data.data.tables) : [];

  return (
    <>
      <div className="view-head">
        <h2>Data files and dictionary</h2>
      </div>
      <div className="about-layout dict">
        <nav className="toc" aria-labelledby="toc-title">
          <p id="toc-title">On this page</p>
          <ul>
            <li>
              <a href="#using">Using the files</a>
            </li>
            {docs.map((d) => (
              <li key={d.table}>
                <a href={`#table-${d.table}`}>{d.table}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="prose">
          <h3 id="using">Using the files</h3>
          <p>
            Every figure on this site comes from the files listed here, published with it. They are{" "}
            <a href="https://parquet.apache.org/">Parquet</a> files, a compact table format that most data tools can read,
            such as R (nanoparquet or arrow), Python (pandas or polars) and DuckDB. They contain public sector information
            licensed under the <a href={OGL_URL}>Open Government Licence v3.0</a>: credit NHS England as the source.
          </p>
          <p>
            Column types are <code>string</code>, <code>integer</code>, <code>date</code> (a calendar day, with no time) and{" "}
            <code>boolean</code>. A column marked <span className="tag">key</span> is part of what makes each row unique. A
            measure that a season doesn&apos;t publish is still a column in that season&apos;s file, with every value
            missing. <a href={dataUrl("manifest.json")}>manifest.json</a> lists every file with its row count and MD5
            checksum, and when each season was built.
          </p>
          <p>
            This page is built from the data dictionary published with the files: <code>dictionary.parquet</code> (one row
            per column) and <code>tables.parquet</code> (one row per table).
          </p>
          {data.data && (
            <p>
              <button type="button" className="btn" onClick={downloadCsv}>
                Download the dictionary as CSV
              </button>
            </p>
          )}
          {body}
          {docs.map((d) => (
            <section key={d.table} aria-labelledby={`table-${d.table}`}>
              <h3 id={`table-${d.table}`}>
                <code>{d.table}</code>
              </h3>
              {d.description && (
                <p>
                  <Abbr text={d.description} />
                </p>
              )}
              <Files doc={d} />
              <DataTable caption={`Columns of ${d.table}`} columns={COLUMNS} rows={d.columns} />
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
