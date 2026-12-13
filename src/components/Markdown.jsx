// Minimal markdown renderer for the legal docs (headings, lists, bold, paragraphs).
const inline = (text) => {
  const parts = [];
  const re = /(\*\*[^*]+\*\*)/g;
  let last = 0; let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(<strong key={m.index} className="font-bold text-slate-100">{m[0].slice(2, -2)}</strong>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
};

export default function Markdown({ source, className = '' }) {
  const lines = String(source || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      const Tag = level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3';
      blocks.push(<Tag key={i} className={level === 1 ? 'text-xl font-black text-white' : level === 2 ? 'text-lg font-black text-white' : 'text-base font-bold text-white'}>{inline(h[2])}</Tag>);
      i += 1; continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) { items.push(lines[i].replace(/^[-*]\s+/, '')); i += 1; }
      blocks.push(
        <ul key={i} className="list-disc space-y-1.5 pl-5 text-[15px] leading-6 text-slate-300">
          {items.map((item, k) => <li key={k}>{inline(item)}</li>)}
        </ul>,
      );
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|[-*]\s)/.test(lines[i])) { para.push(lines[i]); i += 1; }
    blocks.push(<p key={i} className="text-[15px] leading-6 text-slate-300">{para.map((l, k) => <span key={k}>{inline(l)}{k < para.length - 1 ? <br /> : null}</span>)}</p>);
  }
  return <div className={`space-y-4 ${className}`}>{blocks}</div>;
}
