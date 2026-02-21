import { useState, useEffect, useRef, useCallback } from "react";
import {
  Connection, clusterApiUrl, PublicKey,
  SystemProgram, Transaction, LAMPORTS_PER_SOL
} from "@solana/web3.js";
import "./index.css";

// ─────────────────────────────────────────────────────────────
// SOLANA RUNTIME (auto-injected by Studio — never user-facing)
// ─────────────────────────────────────────────────────────────
const SOLANA_RUNTIME_SCRIPT = `(function(){
  var SEL='.chonkly-solana-action,.chonkly-solana-pay';
  document.addEventListener('click',function(e){
    var btn=e.target.closest(SEL);if(!btn||btn.disabled)return;
    btn.disabled=true;btn.dataset.orig=btn.textContent;btn.textContent='Processing\u2026';
    window.parent.postMessage({type:'CHONKLY_SOL_REQUEST',amount:btn.dataset.amount||'0.1',
      recipient:btn.dataset.recipient||'',target:btn.dataset.target||'',
      action:btn.dataset.action||'unlock',payload:btn.dataset.payload||''},'*');
  });
  window.addEventListener('message',function(e){
    var d=e.data||{};
    if(d.type==='CHONKLY_SET_WALLET')document.querySelectorAll(SEL).forEach(function(b){if(!b.dataset.recipient)b.dataset.recipient=d.address;});
    if(d.type==='CHONKLY_SOL_SUCCESS'){
      var a=d.action||'unlock';
      if(a==='unlock'&&d.target){var el=document.querySelector(d.target);if(el)el.style.display='';}
      if(a==='apply-theme'&&d.payload)document.body.classList.add(d.payload);
      if(a==='trigger-animation'&&d.target){var t=document.querySelector(d.target);if(t)t.classList.add('chonk-activated');}
      document.querySelectorAll(SEL).forEach(function(b){if(b.dataset.action===a||(!b.dataset.action&&a==='unlock')){
        b.disabled=true;b.style.background='#14F195';b.style.color='#0a0a0a';
        b.textContent='\u2713 '+(a==='apply-theme'?'Theme Applied':a==='trigger-animation'?'Activated':a==='download'?'Downloading\u2026':'Enhanced');
      }});
    }
    if(d.type==='CHONKLY_SOL_ERROR')document.querySelectorAll(SEL).forEach(function(b){b.disabled=false;b.textContent=b.dataset.orig||b.textContent;});
  });
})();`;

// ─────────────────────────────────────────────────────────────
// MOCK DATA
// ─────────────────────────────────────────────────────────────
const MOCK_NFTS = [
  { id: 1, title: "Chromatic Surge #1",  creator: "0x7a3b…f2c1", eth: "0.45", tag: "Generative",    hasModules: true,  moduleIds: [1,2], palette: ["#9945FF","#14F195"] },
  { id: 2, title: "Void Geometry #7",    creator: "0x3d9a…bc44", eth: "0.80", tag: "Minimalist",    hasModules: false, moduleIds: [],    palette: ["#1a1a2e","#0f3460"] },
  { id: 3, title: "Neon Echo #3",        creator: "0x9f12…7e89", eth: "0.35", tag: "Interactive",   hasModules: true,  moduleIds: [3],   palette: ["#ff2d78","#9945FF"] },
  { id: 4, title: "Flux Pattern #12",    creator: "0x2b8c…aa31", eth: "1.20", tag: "Generative",    hasModules: false, moduleIds: [],    palette: ["#14F195","#0066cc"] },
  { id: 5, title: "Signal Drift #5",     creator: "0x6e47…d099", eth: "0.60", tag: "Audio-Reactive",hasModules: true,  moduleIds: [1,4], palette: ["#ff7c00","#9945FF"] },
  { id: 6, title: "Entropy Field #2",    creator: "0x1c55…8f70", eth: "0.90", tag: "Abstract",      hasModules: false, moduleIds: [],    palette: ["#0D0D0F","#222233"] },
];

const MODULE_TYPES = { theme:"Theme", effect:"Effect", download:"Download", audio:"Audio", custom:"Custom" };

const INIT_MODULES = [
  { id: 1, name: "Neon Theme",      type: "theme",    price: "0.05", creator: "0x7a3b…f2c1", desc: "Applies a neon color palette to the art runtime layer.", payload: "neon-theme",   forCreator: false },
  { id: 2, name: "Particle Burst",  type: "effect",   price: "0.08", creator: "0x3d9a…bc44", desc: "Overlays an animated particle burst on trigger.",         payload: "",            forCreator: false },
  { id: 3, name: "HD Export",       type: "download",  price: "0.03", creator: "0x9f12…7e89", desc: "Downloads a high-resolution export of the Chonk art.",   payload: "",            forCreator: false },
  { id: 4, name: "Ambient Loop",    type: "audio",    price: "0.04", creator: "0x6e47…d099", desc: "Activates a generative audio loop synced to the art.",     payload: "",            forCreator: false },
  { id: 5, name: "Syntax Palette",  type: "theme",    price: "0.06", creator: "0x2b8c…aa31", desc: "Creator tool: adds pre-built palette injection templates.", payload: "syntax-pal",  forCreator: true  },
  { id: 6, name: "Glitch Overlay",  type: "effect",   price: "0.07", creator: "0x1c55…8f70", desc: "Studio effect layer for glitch-style art generation.",     payload: "",            forCreator: true  },
];

// ─────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────
const DEFAULT_HTML = `<style>
  body { font-family: sans-serif; background:#111; color:#fff; padding:2rem; margin:0; }
  h2 { margin-bottom:.4rem; }
  p  { color:#888; margin-bottom:1.5rem; font-size:.95rem; }
  #premium-layer {
    display:none; margin-top:1rem; padding:1.2rem;
    background:rgba(20,241,149,.07); border:1px solid #14F195;
    border-radius:10px; color:#14F195; font-weight:600;
  }
  /* Action buttons get their style from the Solana runtime — no extra CSS needed */
</style>

<h2>My Premium Chonk</h2>
<p>Free artwork — visible to all collectors.</p>

<!-- Hidden until a collector pays — set data-target="#premium-layer" in the action button -->
<div id="premium-layer">🎞️ Premium layer activated!</div>

<!-- Use the Commerce Builder → Insert Action to add your Solana button here -->`;

function buildSrcdoc(html, solanaEnabled) {
  const runtime = solanaEnabled ? `\n<script>${SOLANA_RUNTIME_SCRIPT}<\/script>` : "";
  if (/^\s*<!DOCTYPE\s+html|^\s*<html/i.test(html)) {
    if (!solanaEnabled) return html;
    return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${runtime}\n</body>`) : html + runtime;
  }
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*,*::before,*::after{box-sizing:border-box}html,body{margin:0;padding:0;min-height:100vh}.chonkly-solana-action,.chonkly-solana-pay{background:linear-gradient(90deg,#9945FF,#14F195);color:#000;border:none;padding:.7em 1.6em;border-radius:10px;font-size:.95rem;font-weight:700;cursor:pointer;transition:opacity .2s}.chonkly-solana-action:hover,.chonkly-solana-pay:hover{opacity:.88}.chonkly-solana-action:disabled,.chonkly-solana-pay:disabled{opacity:.65;cursor:not-allowed}</style></head><body>${html}${runtime}</body></html>`;
}

function now() {
  return new Date().toLocaleTimeString("en", { hour12:false, hour:"2-digit", minute:"2-digit", second:"2-digit" });
}

// ─────────────────────────────────────────────────────────────
// ICONS
// ─────────────────────────────────────────────────────────────
function LogoIcon() {
  return <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
    <defs><linearGradient id="lg" x1="0" y1="0" x2="20" y2="20" gradientUnits="userSpaceOnUse"><stop stopColor="#9945FF"/><stop offset="1" stopColor="#14F195"/></linearGradient></defs>
    <path d="M10 1.5L18 6v8l-8 4.5-8-4.5V6z" stroke="url(#lg)" strokeWidth="1.6" fill="none" strokeLinejoin="round"/>
    <circle cx="10" cy="10" r="2.5" fill="url(#lg)" opacity=".8"/>
  </svg>;
}
function EthIcon({ size = 14 }) {
  return <svg width={size} height={size} viewBox="0 0 14 14" fill="none"><path d="M7 1L12.5 7 7 9.5 1.5 7z" fill="#7a7aaa" opacity=".85"/><path d="M7 10L12.5 7.5 7 13 1.5 7.5z" fill="#7a7aaa" opacity=".5"/></svg>;
}
function SolIcon() {
  return <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
    <defs><linearGradient id="sg" x1="0" y1="0" x2="13" y2="13"><stop stopColor="#9945FF"/><stop offset="1" stopColor="#14F195"/></linearGradient></defs>
    <path d="M2 9.5h7.5l1.5-1.5H3.5zM2 5h7.5l1.5-1.5H3.5zM3.5 7.25h7.5l-1.5-1.5H2z" fill="url(#sg)"/>
  </svg>;
}
function PhantomIcon() {
  return <svg width="15" height="15" viewBox="0 0 128 128" fill="none"><rect width="128" height="128" rx="30" fill="#AB9FF2"/><path d="M86 55H79C79 43 70 34 59 34 47 34 38 44 38 56 38 68 48 77 60 77h2c11 0 26-8 30-20 0 0-1-2-6-2z" fill="white"/><circle cx="68" cy="54" r="4" fill="#AB9FF2"/><circle cx="82" cy="54" r="4" fill="#AB9FF2"/></svg>;
}

// ─────────────────────────────────────────────────────────────
// TOP NAV
// ─────────────────────────────────────────────────────────────
const VIEWS = [
  { id: "studio",      label: "Studio" },
  { id: "marketplace", label: "NFT Marketplace" },
  { id: "modules",     label: "Module Market" },
  { id: "collector",   label: "Collector View" },
];

function TopNav({ view, setView, walletAddress, network, setNetwork, solanaEnabled, setSolanaEnabled, onConnect, onSave }) {
  return (
    <nav className="nav">
      <div className="nav-left">
        <div className="nav-logo"><LogoIcon /><span>Chonk Studio</span></div>
        <div className="nav-eth-badge"><EthIcon /><span>Ethereum Ownership Layer</span></div>
      </div>
      <div className="nav-center">
        {VIEWS.map(v => (
          <button key={v.id} className={`nav-tab ${view === v.id ? "active" : ""}`} onClick={() => setView(v.id)}>{v.label}</button>
        ))}
      </div>
      <div className="nav-right">
        <div className="net-toggle">
          <button className={`net-btn ${network==="devnet"?"active":""}`} onClick={() => setNetwork("devnet")}>Devnet</button>
          <button className={`net-btn ${network==="mainnet-beta"?"active":""}`} onClick={() => setNetwork("mainnet-beta")}>Mainnet</button>
        </div>
        <label className={`sol-toggle ${solanaEnabled?"is-on":""}`}>
          <input type="checkbox" checked={solanaEnabled} onChange={e => setSolanaEnabled(e.target.checked)}/>
          <span className="sol-toggle-track"><span className="sol-toggle-thumb"/></span>
          <span className="sol-toggle-label"><span>⚡</span> Solana Commerce</span>
        </label>
        {walletAddress
          ? <div className="wallet-pill connected"><span className="wallet-pip"/><span>{walletAddress.slice(0,4)}…{walletAddress.slice(-4)}</span></div>
          : <button className="wallet-pill btn-connect" onClick={onConnect}><PhantomIcon/> Connect</button>
        }
        <button className="btn-save" onClick={onSave}>Save</button>
      </div>
    </nav>
  );
}

// ─────────────────────────────────────────────────────────────
// SHARED: CONSOLE PANEL
// ─────────────────────────────────────────────────────────────
function ConsolePanel({ logs, compact }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [logs]);
  return (
    <div className={`console-section ${compact?"compact":""}`}>
      <div className="console-bar">
        <span className="console-pip"/><span>Activity Console</span>
        <span className="console-count-badge">{logs.length}</span>
      </div>
      <div ref={ref} className="console-box">
        {logs.map((l,i) => (
          <div key={i} className={`console-line ${l.type}`} style={{animationDelay:`${Math.min(i*.05,.4)}s`}}>
            <span className="c-time">{l.time}</span>
            <span className="c-sep">›</span>
            <span>{l.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// STUDIO: CODE EDITOR
// ─────────────────────────────────────────────────────────────
function CodeEditor({ html, setHtml, solanaEnabled, editorRef }) {
  const lnRef = useRef(null);
  const lines = html.split("\n");
  const syncScroll = e => { if (lnRef.current) lnRef.current.scrollTop = e.target.scrollTop; };
  const handleKeyDown = e => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const ta=e.target, s=ta.selectionStart, end=ta.selectionEnd;
    setHtml(ta.value.slice(0,s)+"  "+ta.value.slice(end));
    requestAnimationFrame(() => { ta.selectionStart = ta.selectionEnd = s+2; });
  };
  return (
    <div className="editor-panel">
      <div className="panel-topbar">
        <div className="panel-tab active"><span className="panel-tab-dot html"/>chonk.html</div>
        <div className="panel-topbar-meta">
          {solanaEnabled && <span className="injected-pill">runtime injected</span>}
          <span className="meta-count">{lines.length} lines</span>
        </div>
      </div>
      <div className="editor-body">
        <div ref={lnRef} className="line-numbers" aria-hidden="true">
          {lines.map((_,i) => <div key={i} className="line-num">{i+1}</div>)}
        </div>
        <textarea ref={editorRef} className="code-textarea" value={html}
          onChange={e => setHtml(e.target.value)} onScroll={syncScroll} onKeyDown={handleKeyDown}
          spellCheck={false} autoComplete="off" autoCorrect="off" autoCapitalize="off"
          placeholder={"Paste your Chonk HTML here…\n\nSupports full HTML documents or fragments.\nPreview updates instantly on the right."}
        />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// STUDIO: PREVIEW
// ─────────────────────────────────────────────────────────────
function PreviewPanel({ iframeRef, srcdoc, solanaEnabled, network, fullscreen, onToggleFullscreen, onLoad }) {
  return (
    <div className="preview-panel">
      <div className="panel-topbar">
        <div className="preview-topbar-left">
          <div className="window-dots"><span/><span/><span/></div>
          <span className="panel-title">Live Preview</span>
        </div>
        <div className="preview-status"><span className="status-pip"/><span className="status-label">Live</span></div>
        <div className="preview-badges">
          {solanaEnabled && <span className="sol-runtime-badge">⚡ Runtime Injected</span>}
          <span className={`net-badge ${network==="mainnet-beta"?"mainnet":""}`}>{network==="devnet"?"Devnet":"Mainnet"}</span>
          <button className={`preview-expand-btn ${fullscreen?"active":""}`} onClick={onToggleFullscreen} title={fullscreen?"Exit":"Expand"}>
            {fullscreen?"⊠ Exit":"⊡ Expand"}
          </button>
        </div>
      </div>
      <iframe ref={iframeRef} srcdoc={srcdoc} title="Chonk Preview" className="studio-iframe"
        sandbox="allow-scripts allow-same-origin allow-popups allow-downloads allow-pointer-lock allow-modals"
        onLoad={onLoad}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// STUDIO: COMMERCE BUILDER SIDEBAR
// ─────────────────────────────────────────────────────────────
const ACTION_TYPES = [
  {value:"trigger-animation",label:"Trigger Animation"},
  {value:"apply-theme",label:"Apply Theme"},
  {value:"download",label:"Download Asset"},
  {value:"unlock",label:"Unlock Content"},
  {value:"custom",label:"Custom"},
];

function CommerceBuilder({ editorRef, setHtml, logs, onCreateModule }) {
  const [tab, setTab]   = useState("insert");
  const [mod, setMod]   = useState({ name:"", desc:"", price:"0.05", recipient:"", type:"effect", payload:"" });
  const [btn, setBtn]   = useState({ label:"Unlock Premium", amount:"0.05", recipient:"", action:"trigger-animation", target:"#premium-layer", payload:"" });

  const setM = (k,v) => setMod(f => ({...f,[k]:v}));
  const setB = (k,v) => setBtn(f => ({...f,[k]:v}));

  const handleInsert = () => {
    const snippet = `\n<button class="chonkly-solana-action"\n  data-action="${btn.action}"\n  data-amount="${btn.amount}"\n  data-recipient="${btn.recipient}"\n  data-target="${btn.target}"${btn.payload?`\n  data-payload="${btn.payload}"`:""}>\n  ${btn.label} (${btn.amount} SOL)\n</button>`;
    const ta = editorRef.current; if (!ta) return;
    const s=ta.selectionStart, e=ta.selectionEnd;
    setHtml(p => p.slice(0,s)+snippet+p.slice(e));
    requestAnimationFrame(() => { ta.selectionStart = ta.selectionEnd = s+snippet.length; ta.focus(); });
  };

  const handleCreate = () => {
    if (!mod.name.trim()) return;
    onCreateModule({ ...mod, id: Date.now(), forCreator: false });
    setMod({ name:"", desc:"", price:"0.05", recipient:"", type:"effect", payload:"" });
  };

  return (
    <div className="solana-sidebar">
      <div className="sidebar-header">
        <span className="sidebar-title">Chonk Commerce Builder</span>
        <span className="sidebar-badge">⚡ Active</span>
      </div>
      <div className="sidebar-tabs">
        <button className={`s-tab ${tab==="insert"?"active":""}`} onClick={() => setTab("insert")}>Insert Action</button>
        <button className={`s-tab ${tab==="create"?"active":""}`} onClick={() => setTab("create")}>Create Module</button>
      </div>
      <div className="sidebar-body">
        {tab === "insert" ? (
          <div className="sb-section">
            <p className="sb-hint">Insert a Solana action button at cursor position.</p>
            {[["label","Button Text","Enhance"],["amount","Amount (SOL)","0.05"],["target","Target Selector","#element"],["recipient","Recipient Wallet","leave blank → connected wallet"]].map(([k,lbl,ph]) => (
              <div key={k} className="sb-field"><label>{lbl}</label><input value={btn[k]} onChange={e=>setB(k,e.target.value)} placeholder={ph}/></div>
            ))}
            <div className="sb-field">
              <label>Action Type</label>
              <select value={btn.action} onChange={e=>setB("action",e.target.value)}>
                {ACTION_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            {["apply-theme","download","custom"].includes(btn.action) && (
              <div className="sb-field"><label>Payload</label><input value={btn.payload} onChange={e=>setB("payload",e.target.value)} placeholder={btn.action==="apply-theme"?"CSS class":btn.action==="download"?"File URL":"Custom data"}/></div>
            )}
            <button className="sb-insert-btn" onClick={handleInsert}>Insert Into HTML</button>
          </div>
        ) : (
          <div className="sb-section">
            <p className="sb-hint">Define and register a new commerce module.</p>
            {[["name","Module Name","Neon Theme Pack"],["desc","Description","What this module does…"],["price","Price (SOL)","0.05"],["recipient","Recipient Wallet","Your devnet wallet"],["payload","Payload / Class Name","optional"]].map(([k,lbl,ph]) => (
              <div key={k} className="sb-field"><label>{lbl}</label><input value={mod[k]} onChange={e=>setM(k,e.target.value)} placeholder={ph}/></div>
            ))}
            <div className="sb-field">
              <label>Module Type</label>
              <select value={mod.type} onChange={e=>setM("type",e.target.value)}>
                {Object.entries(MODULE_TYPES).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <button className="sb-insert-btn" onClick={handleCreate}>Create Module</button>
          </div>
        )}
        <ConsolePanel logs={logs} compact />
        <div className="eth-note">
          <EthIcon /><p>Ethereum NFT ownership remains unchanged. Solana modules are optional enhancements.</p>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// ETH MARKETPLACE
// ─────────────────────────────────────────────────────────────
function NFTCard({ nft, onSelect }) {
  return (
    <div className="nft-card" onClick={() => onSelect(nft)}>
      <div className="nft-art" style={{ background:`linear-gradient(135deg,${nft.palette[0]},${nft.palette[1]})` }}>
        <div className="nft-art-inner"/>
        {nft.hasModules && <span className="nft-modules-badge">⚡ Modules</span>}
      </div>
      <div className="nft-info">
        <div className="nft-tag">{nft.tag}</div>
        <h3 className="nft-title">{nft.title}</h3>
        <p className="nft-creator">{nft.creator}</p>
        <div className="nft-footer">
          <div className="nft-price"><EthIcon size={12}/><span>{nft.eth} ETH</span></div>
          <button className="nft-buy-btn" onClick={e => { e.stopPropagation(); }}>Buy</button>
        </div>
      </div>
    </div>
  );
}

function ETHMarketplace({ onSelectNFT }) {
  return (
    <div className="page-body">
      <div className="page-header">
        <h2>NFT Marketplace</h2>
        <p>Ethereum-based HTML art NFTs. Ownership, transfers, and royalties on-chain.</p>
      </div>
      <div className="nft-grid">
        {MOCK_NFTS.map(nft => <NFTCard key={nft.id} nft={nft} onSelect={onSelectNFT}/>)}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MODULE MARKETPLACE
// ─────────────────────────────────────────────────────────────
const MODULE_TYPE_COLORS = { theme:"#9945FF", effect:"#14F195", download:"#0099ff", audio:"#ff7c00", custom:"#aaa" };

function ModuleCard({ mod, owned, onBuy }) {
  return (
    <div className="module-card">
      <div className="module-preview" style={{ background:`linear-gradient(135deg,${MODULE_TYPE_COLORS[mod.type]}22,${MODULE_TYPE_COLORS[mod.type]}08)`, borderColor:`${MODULE_TYPE_COLORS[mod.type]}30` }}>
        <span className="module-type-icon" style={{ color:MODULE_TYPE_COLORS[mod.type] }}>
          {mod.type==="theme"?"🎨":mod.type==="effect"?"✨":mod.type==="download"?"⬇️":mod.type==="audio"?"🎵":"⚙️"}
        </span>
      </div>
      <div className="module-info">
        <div className="module-header-row">
          <h3 className="module-name">{mod.name}</h3>
          <span className="module-type-badge" style={{ color:MODULE_TYPE_COLORS[mod.type], background:`${MODULE_TYPE_COLORS[mod.type]}18`, borderColor:`${MODULE_TYPE_COLORS[mod.type]}30` }}>
            {MODULE_TYPES[mod.type]}
          </span>
        </div>
        <p className="module-desc">{mod.desc}</p>
        <p className="module-creator">by {mod.creator}</p>
        <div className="module-footer">
          <div className="module-price"><SolIcon/><span>{mod.price} SOL</span></div>
          {owned
            ? <span className="module-owned">✓ Owned</span>
            : <button className="module-buy-btn" onClick={() => onBuy(mod)}><PhantomIcon/> Buy</button>
          }
        </div>
        <p className="module-split">Creator 85% · Platform 15%</p>
      </div>
    </div>
  );
}

function ModuleMarketplace({ modules, ownedModules, onBuyModule }) {
  const [tab, setTab] = useState("collector");
  const filtered = modules.filter(m => tab==="collector" ? !m.forCreator : m.forCreator);
  return (
    <div className="page-body">
      <div className="page-header">
        <h2>Module Marketplace</h2>
        <p>Optional Solana-powered modules for runtime enhancements and creator tools.</p>
      </div>
      <div className="market-tabs">
        <button className={`market-tab ${tab==="collector"?"active":""}`} onClick={() => setTab("collector")}>Runtime Enhancements</button>
        <button className={`market-tab ${tab==="creator"?"active":""}`} onClick={() => setTab("creator")}>Studio Modules</button>
      </div>
      <div className="module-grid">
        {filtered.map(m => <ModuleCard key={m.id} mod={m} owned={ownedModules.has(m.id)} onBuy={onBuyModule}/>)}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// COLLECTOR VIEW
// ─────────────────────────────────────────────────────────────
function EnhancementsPanel({ nft, modules, ownedModules, walletAddress, onConnect, onBuyModule, onApplyModule, logs }) {
  const [devMode, setDevMode] = useState(false);
  const nftModules = nft ? modules.filter(m => nft.moduleIds.includes(m.id)) : [];

  return (
    <div className="enhancements-panel">
      <div className="ep-header">
        <h3>Interactive Enhancements</h3>
        {nft && nft.hasModules
          ? <p>This Chonk has optional Solana-powered enhancements. Base art is always free.</p>
          : <p>This Chonk has no runtime modules configured.</p>
        }
      </div>

      {nft && nft.hasModules && nftModules.length > 0 && (
        <div className="ep-modules">
          {nftModules.map(m => {
            const owned = ownedModules.has(m.id);
            return (
              <div key={m.id} className={`ep-module-row ${owned?"owned":""}`}>
                <div className="ep-mod-info">
                  <span className="ep-mod-icon" style={{ color:MODULE_TYPE_COLORS[m.type] }}>
                    {m.type==="theme"?"🎨":m.type==="effect"?"✨":m.type==="download"?"⬇️":m.type==="audio"?"🎵":"⚙️"}
                  </span>
                  <div>
                    <p className="ep-mod-name">{m.name}</p>
                    <p className="ep-mod-desc">{m.desc}</p>
                  </div>
                </div>
                <div className="ep-mod-action">
                  {owned
                    ? <button className="ep-apply-btn" onClick={() => onApplyModule(m)}>Apply</button>
                    : <>
                        <span className="ep-price"><SolIcon/>{m.price} SOL</span>
                        {walletAddress
                          ? <button className="ep-buy-btn" onClick={() => onBuyModule(m)}>Purchase</button>
                          : <button className="ep-connect-btn" onClick={onConnect}><PhantomIcon/> Connect</button>
                        }
                      </>
                  }
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!walletAddress && nft?.hasModules && (
        <button className="collector-connect-btn" onClick={onConnect}>
          <PhantomIcon/> Connect Phantom to Enhance
        </button>
      )}
      {walletAddress && <div className="collector-wallet-connected"><span className="wallet-pip"/><span>Wallet connected</span></div>}

      <button className="devmode-toggle" onClick={() => setDevMode(d=>!d)}>
        {devMode?"▾":"▸"} Developer Mode
      </button>
      {devMode && <ConsolePanel logs={logs} compact={false}/>}

      <div className="collector-eth-note"><EthIcon size={11}/><span>NFT owned on Ethereum · Optional Solana runtime · Interactive features only in live runtime</span></div>
    </div>
  );
}

function CollectorView({ nft, previewHtml, modules, ownedModules, walletAddress, iframeRef, logs, onConnect, onBuyModule, onApplyModule, onIframeLoad, network, solanaEnabled }) {
  return (
    <div className="collector-view">
      <div className="collector-main">
        <div className="collector-art-frame">
          <div className="panel-topbar">
            <div className="preview-topbar-left">
              <div className="window-dots"><span/><span/><span/></div>
              {nft && <span className="panel-title">{nft.title}</span>}
            </div>
            <div className="preview-status"><span className="status-pip"/><span className="status-label">Interactive Runtime</span></div>
            <div className="preview-badges">
              {nft?.hasModules && solanaEnabled && <span className="sol-runtime-badge">⚡ Solana Modules Available</span>}
              <span className={`net-badge ${network==="mainnet-beta"?"mainnet":""}`}>{network==="devnet"?"Devnet":"Mainnet"}</span>
            </div>
          </div>
          <iframe ref={iframeRef} srcdoc={previewHtml} title="Chonk" className="collector-iframe"
            sandbox="allow-scripts allow-same-origin allow-popups allow-downloads allow-pointer-lock allow-modals"
            onLoad={onIframeLoad}
          />
        </div>
        <EnhancementsPanel nft={nft} modules={modules} ownedModules={ownedModules} walletAddress={walletAddress}
          onConnect={onConnect} onBuyModule={onBuyModule} onApplyModule={onApplyModule} logs={logs}
        />
      </div>
      <ArchitectureDiagram/>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// ARCHITECTURE DIAGRAM + DATA MODEL
// ─────────────────────────────────────────────────────────────
const FLOW_NODES = [
  { label:"Collector Wallet",  sub:"Phantom connected",   layer:"eth" },
  { arrow:true, label:"ETH" },
  { label:"Ethereum Network",  sub:"NFT Ownership",       layer:"eth" },
  { arrow:true, label:"own" },
  { label:"NFT Verified",      sub:"On-chain record",     layer:"eth" },
];
const FLOW_NODES_SOL = [
  { label:"Collector Wallet",  sub:"Phantom connected",   layer:"sol" },
  { arrow:true, label:"SOL" },
  { label:"Solana Network",    sub:"Module purchase",     layer:"sol" },
  { arrow:true, label:"verify" },
  { label:"Backend Check",     sub:"Tx confirmed",        layer:"sol" },
  { arrow:true, label:"inject" },
  { label:"Runtime Injection", sub:"Module applied",      layer:"sol" },
];

function ArchitectureDiagram() {
  return (
    <div className="arch-section">
      <div className="arch-header">
        <h3>Runtime Architecture</h3>
        <p>How Ethereum ownership and Solana commerce layers interact without coupling.</p>
      </div>
      <div className="arch-body">
        <div className="arch-col">
          <div className="arch-layer-title eth-title"><EthIcon size={13}/> Ethereum Layer — NFT Ownership</div>
          <div className="arch-flow">
            {FLOW_NODES.map((n,i) => n.arrow
              ? <div key={i} className="arch-arrow eth-arrow"><span className="arch-arrow-label">{n.label}</span><span>→</span></div>
              : <div key={i} className={`arch-node ${n.layer}`}><span className="arch-node-label">{n.label}</span><span className="arch-node-sub">{n.sub}</span></div>
            )}
          </div>
        </div>
        <div className="arch-divider"/>
        <div className="arch-col">
          <div className="arch-layer-title sol-title"><SolIcon/> Solana Layer — Commerce Runtime</div>
          <div className="arch-flow">
            {FLOW_NODES_SOL.map((n,i) => n.arrow
              ? <div key={i} className="arch-arrow sol-arrow"><span className="arch-arrow-label">{n.label}</span><span>→</span></div>
              : <div key={i} className={`arch-node ${n.layer}`}><span className="arch-node-label">{n.label}</span><span className="arch-node-sub">{n.sub}</span></div>
            )}
          </div>
        </div>
        <div className="arch-divider"/>
        <div className="arch-col arch-data-col">
          <div className="arch-layer-title">Data Model</div>
          <div className="data-model-box">
            <div className="dm-block">
              <div className="dm-title">Module</div>
              <pre className="dm-code">{`{\n  id:        "mod_001"\n  type:      "effect"\n  price:     0.05 SOL\n  creator:   "wallet"\n  payload:   "string"\n}`}</pre>
            </div>
            <div className="dm-block">
              <div className="dm-title">Ownership Record</div>
              <pre className="dm-code">{`{\n  wallet:    "pubkey"\n  moduleId:  "mod_001"\n  txSig:     "sig…"\n  timestamp: 1709…\n}`}</pre>
            </div>
          </div>
        </div>
      </div>
      <div className="arch-security-note">
        <span className="arch-sec-item"><EthIcon size={11}/> NFT ownership verified via Ethereum wallet</span>
        <span className="arch-sec-item"><SolIcon/> Module purchase verified via Solana transaction</span>
        <span className="arch-sec-item">◈ Ownership records persist per wallet</span>
        <span className="arch-sec-item">◈ Modules injected securely at runtime</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// ROOT APP
// ─────────────────────────────────────────────────────────────
function App() {
  const iframeRef  = useRef(null);
  const editorRef  = useRef(null);
  const networkRef = useRef("devnet");

  const [view,          setView]          = useState("studio");
  const [html,          setHtml]          = useState(DEFAULT_HTML);
  const [previewHtml,   setPreviewHtml]   = useState(() => buildSrcdoc(DEFAULT_HTML, false));
  const [solanaEnabled, setSolanaEnabled] = useState(false);
  const [network,       setNetwork]       = useState("devnet");
  const [walletAddress, setWalletAddress] = useState(null);
  const [previewFull,   setPreviewFull]   = useState(false);
  const [selectedNFT,   setSelectedNFT]   = useState(null);
  const [modules,       setModules]       = useState(INIT_MODULES);
  const [ownedModules,  setOwnedModules]  = useState(new Set());
  const [logs,          setLogs]          = useState([{ type:"info", text:"Platform ready — Ethereum + Solana bridge initialised", time:now() }]);

  useEffect(() => { networkRef.current = network; }, [network]);
  useEffect(() => {
    const t = setTimeout(() => setPreviewHtml(buildSrcdoc(html, solanaEnabled)), 150);
    return () => clearTimeout(t);
  }, [html, solanaEnabled]);

  function log(text, type = "info") { setLogs(p => [...p, { text, type, time:now() }]); }

  const handleIframeLoad = useCallback(() => {
    if (walletAddress) iframeRef.current?.contentWindow?.postMessage({ type:"CHONKLY_SET_WALLET", address:walletAddress }, "*");
  }, [walletAddress]);

  const handleConnect = async () => {
    const provider = window.solana;
    if (!provider) { alert("Phantom not found — install from phantom.app"); return; }
    try {
      await provider.connect();
      const addr = provider.publicKey.toBase58();
      setWalletAddress(addr);
      log(`Wallet connected: ${addr.slice(0,8)}…`, "success");
      iframeRef.current?.contentWindow?.postMessage({ type:"CHONKLY_SET_WALLET", address:addr }, "*");
    } catch { log("Wallet connection rejected", "error"); }
  };

  const handleSave = async () => {
    try { await navigator.clipboard.writeText(buildSrcdoc(html, solanaEnabled)); log("Copied to clipboard ✓", "success"); }
    catch { log("Clipboard copy failed", "error"); }
  };

  const handleSelectNFT = (nft) => {
    setSelectedNFT(nft);
    setView("collector");
    // Build collector preview from default art
    setPreviewHtml(buildSrcdoc(html, solanaEnabled));
  };

  const handleCreateModule = (mod) => {
    setModules(ms => [...ms, mod]);
    log(`Module created: "${mod.name}" (${mod.type} · ${mod.price} SOL)`, "success");
  };

  // Solana transaction runner (used for both module purchases and iframe requests)
  const runSolanaTransaction = useCallback(async ({ amount, recipient, onSuccess, label }) => {
    const provider = window.solana;
    if (!provider?.publicKey) { log("No wallet connected", "error"); return; }
    let recipientKey;
    try { recipientKey = new PublicKey(recipient); }
    catch { recipientKey = provider.publicKey; log("Self-transfer (demo mode)", "info"); }
    try {
      log(`Building transaction — ${label}…`, "info");
      const conn = new Connection(clusterApiUrl(networkRef.current));
      const tx = new Transaction().add(SystemProgram.transfer({
        fromPubkey: provider.publicKey, toPubkey: recipientKey,
        lamports: Math.round(Number(amount) * LAMPORTS_PER_SOL),
      }));
      tx.feePayer = provider.publicKey;
      tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
      log("Requesting Phantom signature…", "info");
      const signed = await provider.signTransaction(tx);
      log("Signed ✓", "success");
      await conn.sendRawTransaction(signed.serialize());
      log(`Broadcasted to ${networkRef.current} ✓`, "success");
      onSuccess();
    } catch (err) { log(`Transaction failed: ${err.message}`, "error"); }
  }, []);

  // Buy a module (from module marketplace or collector view)
  const handleBuyModule = (mod) => {
    runSolanaTransaction({
      amount: mod.price,
      recipient: mod.creator,
      label: mod.name,
      onSuccess: () => {
        setOwnedModules(s => new Set([...s, mod.id]));
        log(`Module "${mod.name}" purchased ✓`, "success");
      }
    });
  };

  // Apply an owned module to the live iframe
  const handleApplyModule = (mod) => {
    iframeRef.current?.contentWindow?.postMessage(
      { type:"CHONKLY_SOL_SUCCESS", action: mod.type==="theme"?"apply-theme":"trigger-animation", payload:mod.payload, target:"#premium-layer" }, "*"
    );
    log(`Module "${mod.name}" applied to runtime ✓`, "success");
  };

  // Listen for iframe payment requests (for studio testing)
  useEffect(() => {
    const handler = async (event) => {
      if (event.data?.type !== "CHONKLY_SOL_REQUEST") return;
      const { amount, recipient, target, action, payload } = event.data;
      log(`CHONKLY_SOL_REQUEST — ${action} — ${amount} SOL`, "log");
      const provider = window.solana;
      if (!provider?.publicKey) { log("Connect Phantom wallet first (top-right) to test payments", "error"); iframeRef.current?.contentWindow?.postMessage({ type:"CHONKLY_SOL_ERROR" }, "*"); return; }
      let recipientKey;
      try { recipientKey = new PublicKey(recipient); }
      catch { recipientKey = provider.publicKey; log("Self-transfer (demo)", "info"); }
      try {
        log("Building transaction…", "info");
        const conn = new Connection(clusterApiUrl(networkRef.current));
        const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey:provider.publicKey, toPubkey:recipientKey, lamports:Math.round(Number(amount)*LAMPORTS_PER_SOL) }));
        tx.feePayer = provider.publicKey;
        tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
        log("Requesting signature…", "info");
        const signed = await provider.signTransaction(tx);
        log("Signed ✓", "success");
        await conn.sendRawTransaction(signed.serialize());
        log(`Broadcasted ✓ — action: ${action}`, "success");
        iframeRef.current?.contentWindow?.postMessage({ type:"CHONKLY_SOL_SUCCESS", action, target, payload }, "*");
      } catch (err) {
        log(`Failed: ${err.message}`, "error");
        iframeRef.current?.contentWindow?.postMessage({ type:"CHONKLY_SOL_ERROR" }, "*");
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  return (
    <div className="studio-app">
      <TopNav view={view} setView={setView} walletAddress={walletAddress} network={network} setNetwork={setNetwork}
        solanaEnabled={solanaEnabled} setSolanaEnabled={setSolanaEnabled} onConnect={handleConnect} onSave={handleSave}
      />

      {view === "studio" && (
        <div className="studio-body">
          {!previewFull && <CodeEditor html={html} setHtml={setHtml} solanaEnabled={solanaEnabled} editorRef={editorRef}/>}
          <div className="preview-col">
            <PreviewPanel iframeRef={iframeRef} srcdoc={previewHtml} solanaEnabled={solanaEnabled} network={network}
              fullscreen={previewFull} onToggleFullscreen={() => setPreviewFull(f=>!f)} onLoad={handleIframeLoad}
            />
            {!solanaEnabled && <ConsolePanel logs={logs} compact={false}/>}
          </div>
          {solanaEnabled && !previewFull && <CommerceBuilder editorRef={editorRef} setHtml={setHtml} logs={logs} onCreateModule={handleCreateModule}/>}
        </div>
      )}

      {view === "marketplace" && <ETHMarketplace onSelectNFT={handleSelectNFT}/>}

      {view === "modules" && <ModuleMarketplace modules={modules} ownedModules={ownedModules} onBuyModule={handleBuyModule}/>}

      {view === "collector" && (
        <CollectorView nft={selectedNFT} previewHtml={previewHtml} modules={modules} ownedModules={ownedModules}
          walletAddress={walletAddress} iframeRef={iframeRef} logs={logs}
          onConnect={handleConnect} onBuyModule={handleBuyModule} onApplyModule={handleApplyModule}
          onIframeLoad={handleIframeLoad} network={network} solanaEnabled={solanaEnabled}
        />
      )}

      <footer className="app-footer">
        <div className="footer-rule"/>
        <p>Chonk enables Ethereum-based NFT ownership with an optional Solana-powered programmable commerce layer for runtime enhancements and creator tools.</p>
        <div className="footer-tags">
          {["Ethereum · NFT Ownership","Solana · Commerce Runtime","postMessage Bridge","Phantom Wallet","React + Vite"].map(t => <span key={t}>{t}</span>)}
        </div>
      </footer>
    </div>
  );
}

export default App;
