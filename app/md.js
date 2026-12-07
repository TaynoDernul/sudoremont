// Мини-рендер markdown эталонных ответов: абзацы, списки, таблицы, **жирный**, *курсив*,
// блоки ```latex``` (формулы переводятся в HTML без внешних библиотек — работает офлайн).

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const TEX_CMDS = { Delta: 'Δ', sigma: 'σ', omega: 'ω', tau: 'τ', varepsilon: 'ε', alpha: 'α', sum: 'Σ', cdot: '·', dots: '…', quad: '&emsp;', qquad: '&emsp;&emsp;' };

export function tex(src) {
  let s = esc(src)
    .replace(/\\,/g, '&thinsp;')
    .replace(/\\([a-zA-Z]+)/g, (m, name) => (name === 'frac' ? m : TEX_CMDS[name] ?? name));
  // индексы и степени: _{...}, _x, ^{...}, ^x
  for (let i = 0; i < 5; i++) {
    s = s
      .replace(/_\{([^{}]*)\}/g, '<sub>$1</sub>')
      .replace(/\^\{([^{}]*)\}/g, '<sup>$1</sup>')
      .replace(/_([^\s{}<\\&])/g, '<sub>$1</sub>')
      .replace(/\^([^\s{}<\\&])/g, '<sup>$1</sup>');
  }
  // дроби — изнутри наружу
  for (let i = 0; i < 6 && s.includes('\\frac'); i++) {
    s = s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '<span class="frac"><span>$1</span><span>$2</span></span>');
  }
  return s.replace(/[{}]/g, '');
}

function inline(text) {
  return esc(text.replace(/\\([_~,%[\]*])/g, '$1'))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function md(src) {
  const lines = String(src || '').split('\n');
  const out = [];
  let para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^```/.test(line)) {
      flush();
      const lang = line.slice(3).trim();
      const body = [];
      while (++i < lines.length && !/^```/.test(lines[i])) body.push(lines[i]);
      out.push(lang === 'latex' ? `<div class="formula">${tex(body.join(' '))}</div>` : `<pre>${esc(body.join('\n'))}</pre>`);
    } else if (/^\|/.test(line)) {
      flush();
      const rows = [];
      for (; i < lines.length && /^\|/.test(lines[i]); i++) rows.push(lines[i]);
      i--;
      const [head, , ...body] = rows;
      out.push(
        '<div class="table"><table><thead><tr>' + cells(head).map((c) => `<th>${inline(c)}</th>`).join('') +
          '</tr></thead><tbody>' + body.map((r) => '<tr>' + cells(r).map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table></div>',
      );
    } else if (/^(\d+\.|-) /.test(line)) {
      flush();
      const ordered = /^\d/.test(line);
      const items = [];
      for (; i < lines.length && (ordered ? /^\d+\. / : /^- /).test(lines[i]); i++) items.push(lines[i].replace(/^(\d+\.|-) /, ''));
      i--;
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((it) => `<li>${inline(it)}</li>`).join('')}</${tag}>`);
    } else if (!line.trim()) flush();
    else para.push(line.trim());
  }
  flush();
  return out.join('\n');
}
