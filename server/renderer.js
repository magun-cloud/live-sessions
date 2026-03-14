'use strict';

// ── Terminal UI ───────────────────────────────────────────────────────────────

function renderTerminal() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
<title>shell — magun</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/xterm@5.3.0/css/xterm.css"/>
<script src="https://cdn.jsdelivr.net/npm/xterm@5.3.0/lib/xterm.js"></script>
<script src="https://cdn.jsdelivr.net/npm/xterm-addon-fit@0.8.0/lib/xterm-addon-fit.js"></script>
<script src="https://cdn.jsdelivr.net/npm/xterm-addon-web-links@0.9.0/lib/xterm-addon-web-links.js"></script>
<style>
*{box-sizing:border-box;margin:0;padding:0}
:root{
  --ink:    #0C0C0C;
  --ink2:   #111111;
  --ink3:   #181818;
  --wire:   #202020;
  --wire2:  #2A2A2A;
  --ash:    #5A5A5A;
  --fog:    #888880;
  --paper:  #D4D0C8;
  --copper: #BF8040;
  --signal: #5A9E6A;
  --fault:  #9E4A4A;
}

html,body{
  height:100%;overflow:hidden;
  background:var(--ink);color:var(--paper);
  font-family:'IBM Plex Mono',monospace;
}

/* ── Layout ─────────────────────────────────────────────── */
.layout{display:flex;flex-direction:column;height:100vh}

/* ── Reconnect banner ───────────────────────────────────── */
.banner{
  background:#120D05;border-bottom:1px solid #3A2A10;
  padding:5px 14px;font-size:11px;color:#A07030;
  display:flex;align-items:center;justify-content:space-between;
  flex-shrink:0;letter-spacing:.03em;
}
.banner.hidden{display:none}
.banner-retry{
  background:none;border:1px solid #3A2A10;color:#A07030;
  padding:2px 10px;cursor:pointer;font-family:inherit;font-size:11px;
}
.banner-retry:hover{border-color:#A07030}

/* ── Header ─────────────────────────────────────────────── */
.header{
  display:flex;align-items:center;
  padding:0 14px;height:36px;
  background:var(--ink2);
  border-bottom:1px solid var(--wire);
  flex-shrink:0;user-select:none;gap:0;
}
.brand{
  font-size:11px;font-weight:500;color:var(--ash);
  letter-spacing:.12em;text-transform:uppercase;
  padding-right:14px;border-right:1px solid var(--wire2);
  white-space:nowrap;flex-shrink:0;
}
.status-pill{
  display:flex;align-items:center;gap:7px;
  padding:0 14px;border-right:1px solid var(--wire2);
  flex-shrink:0;height:100%;
}
.sig{
  font-size:15px;line-height:1;color:var(--ash);
  transition:color .3s;
}
.sig.online{color:var(--signal)}
.sig.connecting{color:var(--copper);animation:blink .9s step-end infinite}
.sig.offline{color:var(--fault)}
.cwd{
  flex:1;min-width:0;
  font-size:11px;color:var(--fog);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  padding:0 14px;
  letter-spacing:.01em;
}
.nav{display:flex;align-items:center;gap:1px;flex-shrink:0}
.nbtn{
  background:none;border:none;
  color:var(--ash);padding:0 10px;height:36px;
  cursor:pointer;font-family:inherit;font-size:11px;
  letter-spacing:.06em;text-transform:uppercase;
  text-decoration:none;display:flex;align-items:center;
  border-left:1px solid var(--wire2);
  transition:color .15s,background .15s;
}
.nbtn:hover{color:var(--paper);background:var(--ink3)}
.nbtn.active{color:var(--copper)}

/* ── Main ───────────────────────────────────────────────── */
.main{display:flex;flex:1;overflow:hidden}

/* ── Sidebar ────────────────────────────────────────────── */
.sidebar{
  width:210px;background:var(--ink2);
  border-right:1px solid var(--wire);
  display:flex;flex-direction:column;flex-shrink:0;
  overflow:hidden;transition:width .18s ease;
}
.sidebar.hidden{width:0;border-right:none}
.sb-head{
  display:flex;align-items:center;justify-content:space-between;
  padding:0 10px;height:30px;
  border-bottom:1px solid var(--wire);flex-shrink:0;
}
.sb-label{font-size:10px;color:var(--ash);letter-spacing:.1em;text-transform:uppercase}
.sb-refresh{
  background:none;border:none;color:var(--ash);
  cursor:pointer;font-size:13px;padding:2px 4px;
  line-height:1;font-family:inherit;
}
.sb-refresh:hover{color:var(--paper)}
.file-tree{
  flex:1;overflow-y:auto;overflow-x:hidden;
  padding:3px 0;font-size:12px;
}
.file-tree::-webkit-scrollbar{width:3px}
.file-tree::-webkit-scrollbar-thumb{background:var(--wire2)}

.tree-node{
  display:flex;align-items:center;gap:6px;
  padding:3px 10px 3px calc(10px + var(--depth,0)*13px);
  cursor:pointer;color:var(--fog);
  white-space:nowrap;overflow:hidden;min-width:0;
  border-left:2px solid transparent;
}
.tree-node:hover{background:var(--ink3);color:var(--paper)}
.tree-node.selected{
  background:var(--ink3);color:var(--paper);
  border-left-color:var(--copper);
}
.tree-node .glyph{flex-shrink:0;width:10px;font-size:10px;color:var(--ash)}
.tree-node .name{overflow:hidden;text-overflow:ellipsis;font-size:12px}

/* ── Terminal area ──────────────────────────────────────── */
.term-wrap{flex:1;display:flex;flex-direction:column;overflow:hidden;background:var(--ink)}
#terminal{flex:1;padding:4px 6px;overflow:hidden}
#terminal .xterm{height:100%}
#terminal .xterm-viewport{overflow-y:hidden !important}

/* ── Mobile keybar ──────────────────────────────────────── */
.keybar{
  display:flex;align-items:center;gap:3px;
  padding:5px 6px;overflow-x:auto;flex-shrink:0;
  background:var(--ink2);border-top:1px solid var(--wire);
}
.keybar::-webkit-scrollbar{height:0}
.kbtn{
  background:var(--ink3);
  border:1px solid var(--wire2);
  border-bottom:2px solid var(--wire2);
  color:var(--fog);
  padding:6px 11px;
  cursor:pointer;font-size:11px;
  white-space:nowrap;flex-shrink:0;
  font-family:inherit;
  letter-spacing:.03em;
  -webkit-tap-highlight-color:transparent;
  transition:color .1s;
}
.kbtn:hover{color:var(--paper);border-color:#3A3A3A;border-bottom-color:#3A3A3A}
.kbtn:active{
  background:#1E1E1E;
  border-bottom-width:1px;
  transform:translateY(1px);
  color:var(--paper);
}

/* ── File viewer modal ──────────────────────────────────── */
.modal{
  position:fixed;inset:0;
  background:rgba(0,0,0,.82);
  display:flex;align-items:center;justify-content:center;
  z-index:200;
}
.modal.hidden{display:none}
.modal-inner{
  background:var(--ink2);border:1px solid var(--wire2);
  width:min(92vw,900px);height:min(85vh,700px);
  display:flex;flex-direction:column;overflow:hidden;
}
.modal-header{
  display:flex;align-items:center;justify-content:space-between;
  padding:0 14px;height:34px;
  border-bottom:1px solid var(--wire);flex-shrink:0;
}
.modal-title{font-size:11px;color:var(--fog);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.modal-close{
  background:none;border:none;color:var(--ash);
  cursor:pointer;font-size:16px;padding:0 2px;line-height:1;
  margin-left:8px;font-family:inherit;
}
.modal-close:hover{color:var(--paper)}
.modal-body{flex:1;overflow:auto}
.modal-body::-webkit-scrollbar{width:4px}
.modal-body::-webkit-scrollbar-thumb{background:var(--wire2)}
.modal-body pre{
  padding:16px;font-size:12px;line-height:1.65;
  color:var(--paper);tab-size:2;white-space:pre;
  font-family:inherit;
}

/* ── Toast ──────────────────────────────────────────────── */
.toast{
  position:fixed;bottom:72px;left:50%;transform:translateX(-50%);
  background:var(--ink3);border:1px solid var(--wire2);
  color:var(--fog);padding:7px 14px;font-size:11px;
  opacity:0;transition:opacity .25s;pointer-events:none;z-index:300;
  letter-spacing:.03em;
}
.toast.show{opacity:1}

/* ── Animations ─────────────────────────────────────────── */
@keyframes blink{0%,100%{opacity:1}50%{opacity:0}}

/* ── Mobile ─────────────────────────────────────────────── */
@media(max-width:640px){
  .sidebar{display:none}
  .sidebar.mobile-show{
    display:flex;position:fixed;left:0;top:0;bottom:0;z-index:100;
    width:78vw;max-width:270px;
    border-right:1px solid var(--wire2);
    box-shadow:8px 0 32px rgba(0,0,0,.8);
  }
  .brand{display:none}
  .status-pill{padding:0 10px}
  .nbtn{padding:0 8px;font-size:10px}
}
</style>
</head>
<body>
<div class="layout">
  <div class="banner hidden" id="banner">
    <span id="banner-msg">connection lost — retrying</span>
    <button class="banner-retry" onclick="reconnect()">retry</button>
  </div>

  <div class="header">
    <span class="brand">shell</span>
    <div class="status-pill">
      <span class="sig connecting" id="dot">█</span>
    </div>
    <span class="cwd" id="cwd">connecting...</span>
    <nav class="nav">
      <button class="nbtn" id="files-btn" onclick="toggleSidebar()">files</button>
      <button class="nbtn" onclick="newSession()">new</button>
      <a href="/_deploy" class="nbtn">deploy</a>
    </nav>
  </div>

  <div class="main">
    <div class="sidebar hidden" id="sidebar">
      <div class="sb-head">
        <span class="sb-label">explorer</span>
        <button class="sb-refresh" onclick="refreshTree()" title="refresh">↻</button>
      </div>
      <div class="file-tree" id="file-tree">
        <div style="padding:12px 10px;color:var(--ash);font-size:11px">loading...</div>
      </div>
    </div>

    <div class="term-wrap">
      <div id="terminal"></div>
    </div>
  </div>

  <div class="keybar">
    <button class="kbtn" onclick="sendKey('\\x03')">^C</button>
    <button class="kbtn" onclick="sendKey('\\x04')">^D</button>
    <button class="kbtn" onclick="sendKey('\\x1a')">^Z</button>
    <button class="kbtn" onclick="sendKey('\\t')">tab</button>
    <button class="kbtn" onclick="sendKey('\\x1b')">esc</button>
    <button class="kbtn" onclick="sendKey('\\x1b[A')">↑</button>
    <button class="kbtn" onclick="sendKey('\\x1b[B')">↓</button>
    <button class="kbtn" onclick="sendKey('\\x1b[C')">→</button>
    <button class="kbtn" onclick="sendKey('\\x1b[D')">←</button>
    <button class="kbtn" onclick="sendKey('\\x1b[H')">home</button>
    <button class="kbtn" onclick="sendKey('\\x1b[F')">end</button>
    <button class="kbtn" onclick="sendKey('\\x7f')">del</button>
    <button class="kbtn" onclick="sendKey('\\x0c')">^L</button>
    <button class="kbtn" onclick="sendKey('\\x15')">^U</button>
  </div>
</div>

<div class="modal hidden" id="modal">
  <div class="modal-inner">
    <div class="modal-header">
      <span class="modal-title" id="modal-title"></span>
      <button class="modal-close" onclick="closeModal()">✕</button>
    </div>
    <div class="modal-body"><pre id="modal-content"></pre></div>
  </div>
</div>

<div class="toast" id="toast"></div>

<script>
(function() {
  const TOKEN = new URLSearchParams(location.search).get('token') || '';
  const WS_URL = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/_term/ws' + (TOKEN ? '?token=' + TOKEN : '');

  let ws = null;
  let term = null;
  let fitAddon = null;
  let sessionId = null;
  let sidebarOpen = false;
  let fileEventSource = null;

  // ── Terminal setup ────────────────────────────────────────────────────────

  function initTerminal() {
    term = new Terminal({
      theme: {
        background:    '#0C0C0C',
        foreground:    '#D4D0C8',
        cursor:        '#BF8040',
        cursorAccent:  '#0C0C0C',
        selectionBackground: 'rgba(191,128,64,0.25)',
        black:         '#2A2A2A',
        red:           '#B05858',
        green:         '#5A9060',
        yellow:        '#B09050',
        blue:          '#5878A8',
        magenta:       '#906878',
        cyan:          '#508090',
        white:         '#B8B4AC',
        brightBlack:   '#484848',
        brightRed:     '#C87070',
        brightGreen:   '#78AA80',
        brightYellow:  '#C8AA68',
        brightBlue:    '#7098C8',
        brightMagenta: '#B08898',
        brightCyan:    '#70AAB8',
        brightWhite:   '#D4D0C8',
      },
      fontFamily: "'IBM Plex Mono', 'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
      fontSize: 13,
      lineHeight: 1.35,
      letterSpacing: 0,
      cursorBlink: true,
      cursorStyle: 'block',
      scrollback: 5000,
      allowTransparency: false,
    });

    fitAddon = new FitAddon.FitAddon();
    const linksAddon = new WebLinksAddon.WebLinksAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(linksAddon);
    term.open(document.getElementById('terminal'));
    fitAddon.fit();

    term.onData(data => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        // Send raw binary for performance
        const buf = new TextEncoder().encode(data);
        ws.send(buf);
      }
    });

    term.onResize(({ cols, rows }) => {
      if (ws && ws.readyState === WebSocket.OPEN && sessionId) {
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
      }
    });
  }

  // ── WebSocket connection ──────────────────────────────────────────────────

  function connect() {
    setStatus('connecting');
    ws = new WebSocket(WS_URL);
    ws.binaryType = 'arraybuffer';

    ws.onopen = () => {
      const cols = term ? term.cols : 80;
      const rows = term ? term.rows : 24;
      ws.send(JSON.stringify({ type: 'create', cols, rows }));
    };

    ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) {
        // Binary = terminal output
        term && term.write(new Uint8Array(e.data));
        return;
      }
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'created' || msg.type === 'attached') {
          sessionId = msg.id;
          setStatus('online');
          document.getElementById('cwd').textContent = msg.cwd || '';
          hideBanner();
          if (msg.type === 'created') fitAddon && fitAddon.fit();
        } else if (msg.type === 'exit') {
          term && term.writeln('\\r\\n\\x1b[33m[session ended]\\x1b[0m');
          sessionId = null;
          setStatus('offline');
        } else if (msg.type === 'error') {
          showToast('Error: ' + msg.message, 3000);
        }
      } catch {}
    };

    ws.onclose = () => {
      setStatus('offline');
      sessionId = null;
      showBanner('Disconnected. Reconnecting in 3s...');
      setTimeout(reconnect, 3000);
    };

    ws.onerror = () => {
      setStatus('offline');
    };
  }

  function reconnect() {
    if (ws) { try { ws.close(); } catch {} ws = null; }
    connect();
  }

  // ── Status helpers ────────────────────────────────────────────────────────

  function setStatus(s) {
    const sig = document.getElementById('dot');
    sig.className = 'sig ' + s;
  }

  function showBanner(msg) {
    const b = document.getElementById('banner');
    document.getElementById('banner-msg').textContent = msg;
    b.classList.remove('hidden');
  }

  function hideBanner() { document.getElementById('banner').classList.add('hidden'); }

  function showToast(msg, ms = 2000) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), ms);
  }

  // ── Sidebar / file browser ────────────────────────────────────────────────

  window.toggleSidebar = function() {
    sidebarOpen = !sidebarOpen;
    const sb = document.getElementById('sidebar');
    const btn = document.getElementById('files-btn');
    if (sidebarOpen) {
      sb.classList.remove('hidden');
      sb.classList.add('mobile-show');
      btn.classList.add('active');
      refreshTree();
      subscribeToChanges();
    } else {
      sb.classList.add('hidden');
      sb.classList.remove('mobile-show');
      btn.classList.remove('active');
      if (fileEventSource) { fileEventSource.close(); fileEventSource = null; }
    }
    setTimeout(() => fitAddon && fitAddon.fit(), 250);
  };

  function subscribeToChanges() {
    if (fileEventSource) fileEventSource.close();
    const q = TOKEN ? '?token=' + TOKEN : '';
    fileEventSource = new EventSource('/_files/stream' + q);
    fileEventSource.addEventListener('change', () => refreshTree());
  }

  window.refreshTree = function() {
    const q = new URLSearchParams({ ...(TOKEN ? { token: TOKEN } : {}) });
    fetch('/_files/tree?' + q)
      .then(r => r.json())
      .then(data => {
        const container = document.getElementById('file-tree');
        container.innerHTML = '';
        buildTree(data.tree, container);
      });
  };

  // Use nested wrapper divs — avoids cloneNode (which strips event listeners)
  function buildTree(nodes, container, depth = 0) {
    for (const node of nodes) {
      const wrapper = document.createElement('div');

      const row = document.createElement('div');
      row.className = 'tree-node';
      row.style.setProperty('--depth', depth);
      row.title = node.path;

      const icon = document.createElement('span');
      icon.className = 'icon';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = node.name;
      row.appendChild(icon);
      row.appendChild(name);
      wrapper.appendChild(row);

      if (node.type === 'dir') {
        icon.textContent = '▸';
        const childrenDiv = document.createElement('div');
        childrenDiv.style.display = 'none';
        if (node.children && node.children.length) buildTree(node.children, childrenDiv, depth + 1);
        wrapper.appendChild(childrenDiv);
        row.onclick = () => {
          const open = childrenDiv.style.display !== 'none';
          childrenDiv.style.display = open ? 'none' : '';
          icon.textContent = open ? '▸' : '▾';
        };
      } else {
        icon.textContent = getFileIcon(node.ext);
        row.onclick = () => openFile(node.path, node.name);
      }

      container.appendChild(wrapper);
    }
  }

  function getFileIcon(ext) {
    const icons = {
      js:'·',ts:'·',jsx:'·',tsx:'·',mjs:'·',cjs:'·',
      py:'·',rs:'·',go:'·',rb:'·',java:'·',c:'·',cpp:'·',
      html:'·',css:'·',scss:'·',sass:'·',
      json:'·',yaml:'·',yml:'·',toml:'·',
      md:'·',txt:'·',sh:'·',bash:'·',zsh:'·',
      env:'·',lock:'·',gitignore:'·',
      png:'·',jpg:'·',jpeg:'·',svg:'·',ico:'·',
      default:'·'
    };
    return icons[ext] || icons.default;
  }

  async function openFile(filePath, name) {
    // Mark selected
    document.querySelectorAll('.tree-node.selected').forEach(n => n.classList.remove('selected'));
    event.currentTarget && event.currentTarget.classList.add('selected');

    const q = new URLSearchParams({ path: filePath, ...(TOKEN ? { token: TOKEN } : {}) });
    try {
      const r = await fetch('/_files/content?' + q);
      const data = await r.json();
      if (data.error) { showToast(data.error); return; }
      document.getElementById('modal-title').textContent = name + (data.truncated ? ' (truncated)' : '');
      document.getElementById('modal-content').textContent = data.content;
      document.getElementById('modal').classList.remove('hidden');
    } catch (e) {
      showToast('Failed to load file');
    }
  }

  window.closeModal = function() {
    document.getElementById('modal').classList.add('hidden');
  };

  // Close modal on backdrop click
  document.getElementById('modal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });

  // ── Key helpers ───────────────────────────────────────────────────────────

  window.sendKey = function(seq) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const buf = new TextEncoder().encode(seq.replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\t/, '\\t').replace(/\\u001b/g, String.fromCharCode(27)));
      ws.send(buf);
    }
    term && term.focus();
  };

  window.newSession = function() {
    if (ws) { try { ws.close(); } catch {} ws = null; }
    sessionId = null;
    connect();
  };

  // ── Resize handling ───────────────────────────────────────────────────────

  const ro = new ResizeObserver(() => fitAddon && fitAddon.fit());
  ro.observe(document.getElementById('terminal'));

  window.addEventListener('resize', () => fitAddon && fitAddon.fit());

  // ── Init ──────────────────────────────────────────────────────────────────

  initTerminal();
  connect();
  term.focus();
})();
</script>
</body>
</html>`;
}

// ── File Browser UI ───────────────────────────────────────────────────────────

function renderFileBrowser() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>magun-files</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/styles/github-dark.min.css">
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/core.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/javascript.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/typescript.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/python.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/go.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/rust.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/bash.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/json.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/css.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/xml.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/highlight.js@11.9.0/lib/languages/markdown.min.js"></script>
<style>
*{box-sizing:border-box;margin:0;padding:0}
:root{--bg:#0d1117;--bg2:#161b22;--bg3:#21262d;--border:#30363d;--text:#c9d1d9;--muted:#8b949e;--accent:#7c3aed;--green:#3fb950}
html,body{height:100%;overflow:hidden;background:var(--bg);color:var(--text);font-family:'SF Mono','Fira Code',Consolas,monospace;font-size:13px}
.layout{display:flex;flex-direction:column;height:100vh}
.header{display:flex;align-items:center;gap:10px;padding:0 16px;height:42px;background:var(--bg2);border-bottom:1px solid var(--border);flex-shrink:0}
.logo{color:var(--accent);font-weight:700;font-size:14px}
.breadcrumb{flex:1;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px}
.hbtn{background:none;border:1px solid var(--border);color:var(--muted);padding:4px 10px;border-radius:5px;cursor:pointer;font-size:11px;font-family:inherit;white-space:nowrap}
.hbtn:hover{border-color:#555;color:var(--text)}
.main{display:flex;flex:1;overflow:hidden}
/* Sidebar */
.sidebar{width:260px;background:var(--bg2);border-right:1px solid var(--border);display:flex;flex-direction:column;flex-shrink:0}
.sidebar-header{padding:8px 12px;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center}
.live-dot{width:6px;height:6px;border-radius:50%;background:#555;transition:background .3s}
.live-dot.active{background:var(--green);animation:pulse 2s infinite}
.file-tree{flex:1;overflow-y:auto;padding:4px 0}
.file-tree::-webkit-scrollbar{width:4px}
.file-tree::-webkit-scrollbar-thumb{background:var(--border);border-radius:2px}
.tree-node{display:flex;align-items:center;gap:5px;padding:3px 8px 3px calc(8px + var(--depth,0)*14px);cursor:pointer;color:#bbb;white-space:nowrap;overflow:hidden}
.tree-node:hover{background:var(--bg3);color:var(--text)}
.tree-node.active{background:#1f3357;color:#79c0ff}
.tree-node .icon{flex-shrink:0;width:14px;text-align:center}
.tree-node .name{overflow:hidden;text-overflow:ellipsis}
/* Editor */
.editor{flex:1;display:flex;flex-direction:column;overflow:hidden}
.editor-header{padding:8px 16px;border-bottom:1px solid var(--border);background:var(--bg2);display:flex;align-items:center;gap:12px;font-size:11px;color:var(--muted);flex-shrink:0}
.editor-path{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.changed-badge{background:#2d1b00;color:var(--yellow);padding:2px 8px;border-radius:10px;font-size:10px}
.editor-body{flex:1;overflow:auto}
.editor-body::-webkit-scrollbar{width:6px}
.editor-body::-webkit-scrollbar-thumb{background:var(--border);border-radius:3px}
.editor-body pre{margin:0}
.editor-body code.hljs{background:transparent;padding:16px;font-size:12.5px;line-height:1.6;font-family:inherit;white-space:pre;tab-size:2}
.empty-state{display:flex;align-items:center;justify-content:center;height:100%;color:var(--muted);flex-direction:column;gap:12px}
.empty-state .big{font-size:40px;opacity:.3}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
@media(max-width:640px){.sidebar{width:100%;border-right:none;border-bottom:1px solid var(--border);height:40vh}.main{flex-direction:column}}
</style>
</head>
<body>
<div class="layout">
  <div class="header">
    <span class="logo">■ magun-files</span>
    <span class="breadcrumb" id="breadcrumb">Loading...</span>
    <button class="hbtn" onclick="refreshTree()">↻ Refresh</button>
    <a href="/_term" class="hbtn" style="text-decoration:none">Terminal</a>
  </div>
  <div class="main">
    <div class="sidebar">
      <div class="sidebar-header">
        <span>Files</span>
        <span class="live-dot" id="live-dot" title="Live updates"></span>
      </div>
      <div class="file-tree" id="file-tree">
        <div style="padding:12px;color:var(--muted)">Loading...</div>
      </div>
    </div>
    <div class="editor">
      <div class="editor-header" id="editor-header" style="display:none">
        <span class="editor-path" id="editor-path"></span>
        <span class="changed-badge hidden" id="changed-badge">● modified</span>
      </div>
      <div class="editor-body" id="editor-body">
        <div class="empty-state">
          <div class="big">◈</div>
          <div>Select a file to view</div>
        </div>
      </div>
    </div>
  </div>
</div>
<script>
(function(){
  const TOKEN = new URLSearchParams(location.search).get('token') || '';
  const q = (p) => new URLSearchParams({...p,...(TOKEN?{token:TOKEN}:{})}).toString();
  let currentPath = null;
  let changedFiles = new Set();

  async function refreshTree() {
    const r = await fetch('/_files/tree?' + q({}));
    const data = await r.json();
    document.getElementById('breadcrumb').textContent = data.root;
    renderTree(data.tree, document.getElementById('file-tree'));
    subscribeChanges(data.root);
  }

  function renderTree(nodes, container, depth=0) {
    if (depth === 0) container.innerHTML = '';
    for (const node of nodes) {
      const el = document.createElement('div');
      el.className = 'tree-node' + (node.path === currentPath ? ' active' : '');
      el.style.setProperty('--depth', depth);
      el.innerHTML = '<span class="icon">' + (node.type==='dir'?'▸':'·') + '</span><span class="name">' + node.name + (changedFiles.has(node.path)?'<span style="color:#d29922"> ●</span>':'') + '</span>';
      el.title = node.path;
      if (node.type === 'file') {
        el.onclick = () => openFile(node.path);
      } else {
        let expanded = false;
        el.onclick = () => {
          expanded = !expanded;
          el.querySelector('.icon').textContent = expanded ? '▾' : '▸';
          if (expanded && node.children) {
            const sub = document.createElement('div');
            sub.dataset.sub = node.path;
            renderTree(node.children, sub, depth + 1);
            el.after(sub);
          } else {
            const sub = container.querySelector('[data-sub="' + node.path + '"]');
            if (sub) sub.remove();
          }
        };
      }
      container.appendChild(el);
    }
  }

  async function openFile(path) {
    currentPath = path;
    document.querySelectorAll('.tree-node.active').forEach(n=>n.classList.remove('active'));
    document.querySelectorAll('.tree-node').forEach(n=>{ if(n.title===path) n.classList.add('active'); });
    changedFiles.delete(path);

    const r = await fetch('/_files/content?' + q({path}));
    const data = await r.json();
    if (data.error) return;

    const ext = path.split('.').pop();
    const langMap = {js:'javascript',ts:'typescript',jsx:'javascript',tsx:'typescript',py:'python',go:'go',rs:'rust',sh:'bash',json:'json',css:'css',html:'xml',md:'markdown'};
    const lang = langMap[ext] || null;

    let code = data.content;
    let html = '';
    if (lang && hljs.getLanguage(lang)) {
      html = hljs.highlight(code, {language:lang}).value;
    } else {
      html = code.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    }

    document.getElementById('editor-header').style.display = 'flex';
    document.getElementById('editor-path').textContent = path + (data.truncated?' (truncated)':'');
    document.getElementById('editor-body').innerHTML = '<pre><code class="hljs">' + html + '</code></pre>';
  }

  function subscribeChanges(watchPath) {
    const es = new EventSource('/_files/stream?' + q({path:watchPath}));
    es.addEventListener('change', e => {
      const data = JSON.parse(e.data);
      changedFiles.add(data.path);
      if (data.path === currentPath) {
        openFile(currentPath); // Auto-reload if open
        document.getElementById('changed-badge') && document.getElementById('changed-badge').classList.remove('hidden');
      }
      refreshTree();
      document.getElementById('live-dot').classList.add('active');
      setTimeout(()=>document.getElementById('live-dot').classList.remove('active'), 2000);
    });
  }

  refreshTree();
})();
</script>
</body>
</html>`;
}

module.exports = { renderTerminal, renderFileBrowser };
