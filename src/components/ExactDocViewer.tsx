import type { RichDoc } from '../types';

interface ExactDocViewerProps {
  doc: RichDoc | null;
}

export function ExactDocViewer({ doc }: ExactDocViewerProps) {
  if (!doc?.blocks?.length) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        No Word or Excel document uploaded yet. Upload a <code className="font-mono text-xs">.docx</code>,{' '}
        <code className="font-mono text-xs">.doc</code>, <code className="font-mono text-xs">.xlsx</code>, or{' '}
        <code className="font-mono text-xs">.xls</code> file to inspect its exact tables verbatim.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {doc.blocks.map((blk, bIdx) => {
        if (blk.kind === 'para') {
          return (
            <p
              key={bIdx}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
            >
              {blk.text}
            </p>
          );
        }

        return (
          <div key={bIdx}>
            <div className="mb-1.5 text-xs font-semibold text-teal-800">{blk.title}</div>
            <div className="overflow-x-auto rounded-lg border border-slate-300">
              <table className="w-full border-collapse text-xs text-slate-900 bg-white">
                <tbody>
                  {blk.rows.map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-50 font-semibold' : undefined}>
                      {row.map((cell, cIdx) => {
                        const isVert = cell.rowspan >= 4 && /break|lunch|nap|mentor/i.test(cell.text);
                        return (
                          <td
                            key={cIdx}
                            colSpan={cell.colspan || 1}
                            rowSpan={cell.rowspan || 1}
                            className="border border-slate-300 px-2 py-1.5 text-center align-middle"
                          >
                            {isVert ? (
                              <span className="vertical-label inline-block text-[10px] font-bold tracking-wide">
                                {cell.text}
                              </span>
                            ) : (
                              <span className="whitespace-pre-line">{cell.text}</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
