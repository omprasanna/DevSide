import { useMemo, useState } from 'react';
import { Plus, Trash2, Eye, Edit3, Download } from 'lucide-react';
import { usePersistentState } from '../hooks/usePersistentState';
import { parseMarkdownBlocks, type InlineToken } from '../utils/markdown';
import { CopyButton } from '../components/CopyButton';

interface ScratchNote {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

const DEFAULT_NOTES: ScratchNote[] = [
  {
    id: 'note-welcome',
    title: 'Quick Scratchpad',
    content:
      '# Dev Notes\n\nKeep temporary **API payloads**, bug notes, or `git` commands here—auto-saved locally.\n\n- Zero cloud sync\n- Safe Markdown preview\n\n```bash\nnpm run test && npm run build\n```',
    updatedAt: Date.now(),
  },
];

function renderInline(tokens: InlineToken[]) {
  return tokens.map((tok, i) => {
    if (tok.type === 'code') {
      return (
        <code
          key={i}
          className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[11px] text-cyan-800 dark:bg-slate-800 dark:text-cyan-300"
        >
          {tok.text}
        </code>
      );
    }
    if (tok.type === 'bold') return <strong key={i}>{tok.text}</strong>;
    if (tok.type === 'italic') return <em key={i}>{tok.text}</em>;
    if (tok.type === 'link') {
      return (
        <a
          key={i}
          href={tok.href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-600 underline dark:text-cyan-400"
        >
          {tok.text}
        </a>
      );
    }
    return <span key={i}>{tok.text}</span>;
  });
}

interface ScratchpadToolProps {
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export function ScratchpadTool({ onToast }: ScratchpadToolProps) {
  const [notes, setNotes] = usePersistentState<ScratchNote[]>('devNotes', DEFAULT_NOTES, 250);
  const [activeId, setActiveId] = usePersistentState<string>('devNotesActiveId', 'note-welcome', 100);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');

  const activeNote = notes.find((n) => n.id === activeId) ?? notes[0];

  const blocks = useMemo(
    () => (activeNote ? parseMarkdownBlocks(activeNote.content) : []),
    [activeNote],
  );

  const updateCurrent = (patch: Partial<ScratchNote>) => {
    if (!activeNote) return;
    setNotes((prev) =>
      prev.map((n) => (n.id === activeNote.id ? { ...n, ...patch, updatedAt: Date.now() } : n)),
    );
  };

  const handleAddNote = () => {
    const id = `note-${Date.now()}`;
    const created: ScratchNote = {
      id,
      title: `Note ${notes.length + 1}`,
      content: '',
      updatedAt: Date.now(),
    };
    setNotes((prev) => [created, ...prev]);
    setActiveId(id);
    setMode('edit');
  };

  const handleDeleteNote = () => {
    if (!activeNote || notes.length <= 1) return;
    const remaining = notes.filter((n) => n.id !== activeNote.id);
    setNotes(remaining);
    setActiveId(remaining[0].id);
    onToast('Deleted note', 'info');
  };

  const handleExportMd = () => {
    if (!activeNote) return;
    const blob = new Blob([activeNote.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = activeNote.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'note';
    a.download = `${slug}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast(`Downloaded ${slug}.md`);
  };

  const wordCount = activeNote?.content.trim()
    ? activeNote.content.trim().split(/\s+/).length
    : 0;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Note Picker + Actions */}
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Select note"
          value={activeNote?.id ?? ''}
          onChange={(e) => setActiveId(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          {notes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.title || 'Untitled Note'}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleAddNote}
          title="New note"
          className="rounded-lg bg-cyan-600 p-1.5 text-white hover:bg-cyan-500"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleDeleteNote}
          disabled={notes.length <= 1}
          title="Delete note"
          className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:text-rose-500 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {activeNote && (
        <>
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={activeNote.title}
              onChange={(e) => updateCurrent({ title: e.target.value })}
              placeholder="Note title…"
              className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />

            <div className="inline-flex shrink-0 rounded-md border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setMode('edit')}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                  mode === 'edit'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                    : 'text-slate-500'
                }`}
              >
                <Edit3 className="h-3 w-3" /> Edit
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                  mode === 'preview'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                    : 'text-slate-500'
                }`}
              >
                <Eye className="h-3 w-3" /> Preview
              </button>
            </div>
          </div>

          {mode === 'edit' ? (
            <textarea
              value={activeNote.content}
              onChange={(e) => updateCurrent({ content: e.target.value })}
              spellCheck={false}
              rows={15}
              placeholder="Write Markdown notes, snippets, or TODOs…"
              className="dev-scroll w-full min-w-0 resize-y rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          ) : (
            <div className="dev-scroll min-h-[260px] max-h-[380px] space-y-2.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
              {blocks.length === 0 ? (
                <p className="italic text-slate-400">Empty note.</p>
              ) : (
                blocks.map((block, idx) => {
                  if (block.type === 'heading') {
                    const cls =
                      block.level === 1
                        ? 'text-base font-bold'
                        : block.level === 2
                          ? 'text-sm font-bold'
                          : 'text-xs font-bold uppercase tracking-wide text-cyan-600 dark:text-cyan-400';
                    return (
                      <div key={idx} className={cls}>
                        {renderInline(block.tokens)}
                      </div>
                    );
                  }
                  if (block.type === 'code') {
                    return (
                      <pre
                        key={idx}
                        className="dev-scroll overflow-x-auto rounded-md border border-slate-200 bg-slate-100 p-2 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-950"
                      >
                        {block.content}
                      </pre>
                    );
                  }
                  if (block.type === 'blockquote') {
                    return (
                      <blockquote
                        key={idx}
                        className="border-l-2 border-cyan-500 pl-2.5 italic text-slate-600 dark:text-slate-400"
                      >
                        {renderInline(block.tokens)}
                      </blockquote>
                    );
                  }
                  if (block.type === 'hr') {
                    return <hr key={idx} className="border-slate-200 dark:border-slate-800" />;
                  }
                  if (block.type === 'list') {
                    const Tag = block.ordered ? 'ol' : 'ul';
                    return (
                      <Tag
                        key={idx}
                        className={`${block.ordered ? 'list-decimal' : 'list-disc'} space-y-1 pl-4`}
                      >
                        {block.items.map((item, ii) => (
                          <li key={ii}>{renderInline(item)}</li>
                        ))}
                      </Tag>
                    );
                  }
                  return <p key={idx}>{renderInline(block.tokens)}</p>;
                })
              )}
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {wordCount} words · {activeNote.content.length} chars
            </span>
            <div className="flex items-center gap-1.5">
              <CopyButton text={activeNote.content} compact onCopied={onToast} />
              <button
                type="button"
                onClick={handleExportMd}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Download className="h-3 w-3" /> .md
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
