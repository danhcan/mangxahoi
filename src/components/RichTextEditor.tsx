import React, { useRef, useState, useCallback, useEffect } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Link as LinkIcon,
  Hash,
  Smile,
  Eraser,
  Undo2,
  Redo2,
  CornerDownLeft,
} from 'lucide-react';

/* ---------- Helpers: plain text <-> HTML ---------- */

export function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split('\n')
    .map((line) => (line.trim() === '' ? '<p><br></p>' : `<p>${line}</p>`))
    .join('');
}

export function htmlToText(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html;
  return (div.innerText || '').replace(/ /g, ' ');
}

/* ---------- Emoji quick-insert palette ---------- */

const EMOJIS = [
  '😍', '❤️', '🔥', '😂', '👍', '👏', '🙏', '😱', '🥰', '😎', '💯', '🎉',
  '🚀', '✨', '💥', '👀', '🔔', '📣', '💪', '🤩', '😜', '🤔', '💡', '🎯',
  '💰', '💸', '🛍️', '📦', '🏆', '🌟', '💎', '☕', '🤝', '✅', '⭐', '👌',
];

/* ---------- Toolbar bits ---------- */

interface ToolbarButtonProps {
  onClick: () => void;
  active?: boolean;
  title: string;
  children: React.ReactNode;
}

const ToolbarButton: React.FC<ToolbarButtonProps> = ({ onClick, active = false, title, children }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    aria-label={title}
    aria-pressed={active}
    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
      active
        ? 'bg-blue-500/20 text-blue-300 ring-1 ring-blue-500/40'
        : 'text-slate-300 hover:bg-slate-700/70 hover:text-slate-100'
    }`}
  >
    {children}
  </button>
);

const ToolbarDivider = () => <span className="w-px self-stretch bg-slate-700 mx-1" />;

/* ---------- Editor ---------- */

interface RichTextEditorProps {
  /** HTML rich content (external state) */
  valueHtml: string;
  /** Called on every edit with both representations */
  onChange: (html: string, text: string) => void;
  placeholder?: string;
  minHeight?: number;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  valueHtml,
  onChange,
  placeholder = 'Nội dung bài viết sẽ nằm tại đây...',
  minHeight = 240,
}) => {
  const editableRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const [emojisOpen, setEmojisOpen] = useState(false);
  const [hashOpen, setHashOpen] = useState(false);
  const [hashWord, setHashWord] = useState('');
  const [activeCmds, setActiveCmds] = useState<{ [cmd: string]: boolean }>({});
  const [chars, setChars] = useState(0);
  const [words, setWords] = useState(0);

  /* Sync external HTML into the editable when the user is not typing inside it */
  useEffect(() => {
    const el = editableRef.current;
    if (!el) return;
    if (document.activeElement === el) return;
    if (el.innerHTML !== valueHtml) el.innerHTML = valueHtml;
  }, [valueHtml]);

  /* Refresh active-state of toggle buttons while editing */
  const refreshActiveState = useCallback(() => {
    const next: { [cmd: string]: boolean } = {};
    for (const cmd of ['bold', 'italic', 'underline', 'insertUnorderedList', 'insertOrderedList']) {
      try {
        next[cmd] = document.queryCommandState(cmd);
      } catch {
        next[cmd] = false;
      }
    }
    setActiveCmds(next);
  }, []);

  /* Emit both representations + live counters */
  const emitChange = useCallback(() => {
    const el = editableRef.current;
    if (!el) return;
    const html = el.innerHTML;
    const text = (el.innerText || '')
      .replace(/ /g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    setChars(text.length);
    setWords(text ? text.split(/\s+/).filter(Boolean).length : 0);
    onChange(html, text);
  }, [onChange]);

  /* Preserve the caret across toolbar clicks (button blur otherwise collapses it) */
  const exec = useCallback(
    (cmd: string, val?: string) => {
      const el = editableRef.current;
      if (!el) return;
      const sel = window.getSelection();
      const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;

      el.focus();
      if (range && sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
      document.execCommand(cmd, false, val);
      refreshActiveState();
      emitChange();
    },
    [refreshActiveState, emitChange]
  );

  /* Close popovers on outside mousedown */
  useEffect(() => {
    if (!emojisOpen && !hashOpen) return;
    const onDocMouseDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (toolbarRef.current && !toolbarRef.current.contains(t) && !editableRef.current?.contains(t)) {
        setEmojisOpen(false);
        setHashOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [emojisOpen, hashOpen]);

  /* Refresh active states on key/mouse interactions */
  useEffect(() => {
    const el = editableRef.current;
    if (!el) return;
    const update = () => {
      if (document.activeElement === el) refreshActiveState();
    };
    el.addEventListener('keyup', update);
    el.addEventListener('mouseup', update);
    return () => {
      el.removeEventListener('keyup', update);
      el.removeEventListener('mouseup', update);
    };
  }, [refreshActiveState]);

  /* Paste as plain text only, keep layout clean */
  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    if (text) exec('insertText', text);
  };

  const insertLink = () => {
    const sel = window.getSelection();
    const selected = sel ? sel.toString() : '';
    const url = window.prompt('Nhập đường dẫn liên kết (URL):', 'https://');
    if (!url || !url.trim()) return;
    const anchorText = (selected.trim() ? selected : window.prompt('Văn bản hiển thị của liên kết:', url.trim())) || url.trim();
    exec('insertHTML', `<a href="${url.trim()}" target="_blank" rel="noopener noreferrer">${anchorText}</a>`);
  };

  const insertHashtag = () => {
    const word = hashWord.replace(/^#/, '').trim().replace(/\s+/g, '_');
    if (!word) return;
    exec('insertText', `#${word} `);
    setHashWord('');
    setHashOpen(false);
  };

  return (
    <div className="border border-slate-700 rounded-xl bg-slate-800/40 overflow-hidden focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 transition-all">
      {/* Toolbar */}
      <div
        ref={toolbarRef}
        role="application"
        aria-label="Thanh công cụ soạn thảo"
        className="flex flex-wrap items-center gap-0.5 px-2 py-1.5 border-b border-slate-700 bg-slate-900/60"
      >
        <ToolbarButton title="In đậm (Ctrl+B)" active={activeCmds['bold']} onClick={() => exec('bold')}>
          <Bold className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton title="In nghiêng (Ctrl+I)" active={activeCmds['italic']} onClick={() => exec('italic')}>
          <Italic className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton title="Gạch chân (Ctrl+U)" active={activeCmds['underline']} onClick={() => exec('underline')}>
          <Underline className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton title="Gạch ngang" onClick={() => exec('strikeThrough')}>
          <Strikethrough className="w-3.5 h-3.5" />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton title="Tiêu đề 2 (H2)" onClick={() => exec('formatBlock', 'h2')}>
          <Heading2 className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton title="Tiêu đề 3 (H3)" onClick={() => exec('formatBlock', 'h3')}>
          <Heading3 className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton title="Đoạn văn thường" onClick={() => exec('formatBlock', 'p')}>
          <CornerDownLeft className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton title="Trích dẫn" onClick={() => exec('formatBlock', 'blockquote')}>
          <Quote className="w-3.5 h-3.5" />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton title="Danh sách gạch đầu dòng" active={activeCmds['insertUnorderedList']} onClick={() => exec('insertUnorderedList')}>
          <List className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton title="Danh sách đánh số" active={activeCmds['insertOrderedList']} onClick={() => exec('insertOrderedList')}>
          <ListOrdered className="w-3.5 h-3.5" />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton title="Chèn liên kết" onClick={insertLink}>
          <LinkIcon className="w-3.5 h-3.5" />
        </ToolbarButton>

        {/* Emoji popover */}
        <div className="relative">
          <ToolbarButton title="Chèn emoji" active={emojisOpen} onClick={() => { setEmojisOpen((o) => !o); setHashOpen(false); }}>
            <Smile className="w-3.5 h-3.5" />
          </ToolbarButton>
          {emojisOpen && (
            <div className="absolute top-full left-0 z-30 mt-1 w-56 p-2 rounded-xl bg-slate-800 border border-slate-600/70 shadow-2xl grid grid-cols-6 gap-0.5">
              {EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => { exec('insertText', emoji); setEmojisOpen(false); }}
                  className="p-1 rounded-md text-lg leading-none hover:bg-slate-700 transition-colors cursor-pointer"
                  title={`Chèn ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Hashtag popover */}
        <div className="relative">
          <ToolbarButton title="Chèn hashtag" active={hashOpen} onClick={() => { setHashOpen((o) => !o); setEmojisOpen(false); }}>
            <Hash className="w-3.5 h-3.5" />
          </ToolbarButton>
          {hashOpen && (
            <div className="absolute top-full left-0 z-30 mt-1 p-2 rounded-xl bg-slate-800 border border-slate-600/70 shadow-2xl flex items-center gap-1.5">
              <span className="text-xs font-bold text-blue-400">#</span>
              <input
                autoFocus
                type="text"
                value={hashWord}
                onChange={(e) => setHashWord(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    insertHashtag();
                  }
                }}
                placeholder="từ_khóa"
                className="w-28 bg-slate-900 border border-slate-600 rounded-md px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={insertHashtag}
                disabled={!hashWord.trim()}
                className="btn-primary text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-md disabled:opacity-40 cursor-pointer"
              >
                Chèn
              </button>
            </div>
          )}
        </div>

        <div className="ml-auto flex items-center gap-0.5">
          <ToolbarButton title="Hoàn tác (Ctrl+Z)" onClick={() => exec('undo')}>
            <Undo2 className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton title="Làm lại (Ctrl+Y)" onClick={() => exec('redo')}>
            <Redo2 className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton title="Xóa định dạng" onClick={() => exec('removeFormat')}>
            <Eraser className="w-3.5 h-3.5" />
          </ToolbarButton>
        </div>
      </div>

      {/* Editable area */}
      <div
        ref={editableRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        data-placeholder={placeholder}
        className="rte-content"
        style={{ minHeight }}
        onInput={emitChange}
        onPaste={handlePaste}
      />

      {/* Live counters */}
      <div className="flex items-center justify-end gap-3 px-3 py-1.5 border-t border-slate-700 bg-slate-900/40 text-[10px] font-mono text-slate-500">
        <span>{words} từ</span>
        <span>{chars} ký tự</span>
      </div>
    </div>
  );
};
