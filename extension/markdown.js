// Tiny, dependency-free Markdown renderer. Escapes all HTML first, so model output
// can never inject markup or scripts into the overlay.
(function () {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function inline(s) {
    const codes = [];
    s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return "\u0000" + (codes.length - 1) + "\u0000"; });
    s = s
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => "<code>" + codes[+i] + "</code>");
  }

  function render(src) {
    const lines = esc(src || "").split("\n");
    let out = "", i = 0;
    while (i < lines.length) {
      let l = lines[i];
      const fence = l.match(/^\s*```(\S*)/);
      if (fence) {
        const buf = []; i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out += '<pre><button class="copy">copy</button><code>' + buf.join("\n") + "</code></pre>";
        continue;
      }
      if (/^\s*$/.test(l)) { i++; continue; }
      const h = l.match(/^(#{1,6})\s+(.*)/);
      if (h) { out += "<h" + h[1].length + ">" + inline(h[2]) + "</h" + h[1].length + ">"; i++; continue; }
      if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(l)) { out += "<hr>"; i++; continue; }
      if (/^&gt;\s?/.test(l)) {
        const buf = [];
        while (i < lines.length && /^&gt;\s?/.test(lines[i])) buf.push(lines[i++].replace(/^&gt;\s?/, ""));
        out += "<blockquote>" + inline(buf.join("<br>")) + "</blockquote>"; continue;
      }
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
        out += "<table><tr>" + cells(l).map((c) => "<th>" + c + "</th>").join("") + "</tr>";
        i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) out += "<tr>" + cells(lines[i++]).map((c) => "<td>" + c + "</td>").join("") + "</tr>";
        out += "</table>"; continue;
      }
      const ul = /^\s*[-*+]\s+/, ol = /^\s*\d+[.)]\s+/;
      if (ul.test(l) || ol.test(l)) {
        const tag = ul.test(l) ? "ul" : "ol", re = tag === "ul" ? ul : ol;
        out += "<" + tag + ">";
        while (i < lines.length && re.test(lines[i])) out += "<li>" + inline(lines[i++].replace(re, "")) + "</li>";
        out += "</" + tag + ">"; continue;
      }
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^\s*```|^#{1,6}\s|^\s*[-*+]\s+|^\s*\d+[.)]\s+|^&gt;/.test(lines[i])) buf.push(lines[i++]);
      if (!buf.length) buf.push(lines[i++]);
      out += "<p>" + inline(buf.join("<br>")) + "</p>";
    }
    return out;
  }
  window.renderMarkdown = render;
})();
