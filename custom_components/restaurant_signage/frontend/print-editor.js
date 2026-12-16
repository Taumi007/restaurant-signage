// Restaurant Signage – Druckkarten-Editor (Speisekarten, Flyer, Aushänge).
// Eigenes HA-Panel ohne Seitenleisten-Eintrag, läuft in einem iframe (embed_iframe) -> eigenes Dokument:
// globale Styles, @page und window.print() betreffen nur die Karte. Daten live über restaurant_signage/subscribe.
import { loadFonts, renderToCanvas, englishItemFields, categoryFields } from "./render.js";
import { buildPdf, mediaTypeLabel, sourceLabel, SIDES_DE, COLOR_DE, stateReasons, STATE_DE } from "./print-direct.js";
import { qrSvg, qrPayload, qrLabel, qrSuggestions, QR_FIELDS } from "./qr.js";
import { priceEntryAt, formatNumber, formatPrice, PRICE_FROM } from "./prices.js";
import { tagList, tagKey, tagStyle, tagIconSvg, usedTags, tagItems } from "./tags.js";

const MEDIA_URL = "/restaurant_signage_media";
const API = "/api/restaurant_signage";
const ORIGINAL_URL = "/restaurant_signage_original";
const MM = 96 / 25.4;

const CSS = `
*{box-sizing:border-box}
html,body{margin:0;height:100%}
:root{
  --ui-bg:#111111; --ui-panel:#1c1c1c; --ui-panel2:#262626; --ui-line:#383838; --ui-ink:#e1e1e1; --ui-muted:#9e9e9e;
  --ui-accent:#03a9f4; --ui-accent-ink:#fff; --ui-warn:#ffa726; --ui-err:#ef5350; --ui-sel:color-mix(in srgb,var(--ui-accent) 22%,var(--ui-panel)); --desk:#0b0b0b;
  --ui-selb:color-mix(in srgb,var(--ui-accent) 55%,var(--ui-panel)); --ui-faint:#6b6b6b; --ui-chk1:#2c2c2c; --ui-chk2:#242424;
}
:root[data-theme="light"]{
  --ui-bg:#f5f5f5; --ui-panel:#ffffff; --ui-panel2:#f0f0f0; --ui-line:#dcdcdc; --ui-ink:#212121; --ui-muted:#6f6f6f;
  --ui-faint:#a5a5a5; --desk:#d9d9d9; --ui-chk1:#e6e6e6; --ui-chk2:#f4f4f4;
}
body{background:var(--ui-bg);color:var(--ui-ink);font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
restaurant-signage-print{display:block;height:100vh}
button,select,input,textarea{font:inherit;color:inherit}
svg.i{width:18px;height:18px;flex:none;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
svg.i.s{width:15px;height:15px}
.app{display:grid;grid-template-rows:auto 1fr;height:100vh}
.app[hidden],.home[hidden]{display:none}
.top{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:8px 16px;padding:8px 14px;background:var(--ui-panel);border-bottom:1px solid var(--ui-line)}
.top > .grp:last-child{justify-content:flex-end}
.top h1{font-size:16px;font-weight:700;margin:0;display:flex;align-items:center;gap:8px;min-width:0}
.top h1 span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.top h1 small{font-weight:400;font-size:12.5px;color:var(--ui-muted);white-space:nowrap}
/* Startseite */
.home{display:grid;grid-template-rows:auto 1fr;height:100vh}
.home .top{display:flex}
.hmain{display:grid;grid-template-columns:260px minmax(0,1fr);min-height:0;overflow:hidden}
@media (max-width:760px){.hmain{grid-template-columns:1fr}.hnav{display:none}}
.hnav{overflow:auto;background:var(--ui-panel);border-right:1px solid var(--ui-line);padding:10px 8px 30px}
.hnav .nh{font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--ui-muted);padding:6px 8px 6px;font-weight:700}
.hf{display:flex;align-items:center;gap:7px;padding:6px 8px;border-radius:8px;cursor:pointer;border:2px dashed transparent;font-size:13.5px;user-select:none}
.hf:hover{background:var(--ui-panel2)}
.hf.on{background:var(--ui-sel);color:var(--ui-ink);font-weight:600}
.hf.over,.fcard.over{border-color:var(--ui-accent);background:color-mix(in srgb,var(--ui-accent) 14%,transparent)}
.hf .fn{flex:1;min-width:0;overflow-wrap:anywhere;line-height:1.25}
.hf .cnt{font-size:11.5px;color:var(--ui-muted)}
.hf .chv{display:inline-flex;width:18px;height:18px;align-items:center;justify-content:center;border-radius:4px;transition:transform .15s;flex:none;transform:rotate(-90deg)}
.hf .chv:hover{background:var(--ui-line)}.hf .chv.open{transform:none}.hf .chv.none{visibility:hidden}
.hf .chv svg{width:14px;height:14px}
.hf svg.fo{width:17px;height:17px;flex:none;color:#e0b44c}
.hhead{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:14px}
.hhead h2{margin:0;font-size:18px;flex:1;min-width:160px;display:flex;align-items:center;gap:8px}
.crumbs{display:flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:13px;color:var(--ui-muted);width:100%;margin-bottom:-4px}
.crumbs a{cursor:pointer;color:var(--ui-muted);text-decoration:none;padding:1px 4px;border-radius:5px;border:2px dashed transparent}
.crumbs a:hover{color:var(--ui-ink);background:var(--ui-panel2)}.crumbs a.over{border-color:var(--ui-accent)}
.hhead input[type=search]{width:240px;padding:6px 10px;border-radius:9px;border:1px solid var(--ui-line);background:var(--ui-panel2)}
.fcard{border:2px dashed transparent;outline:1px solid var(--ui-line);background:var(--ui-panel);border-radius:12px;padding:12px 14px;display:flex;align-items:center;gap:10px;cursor:pointer;min-height:64px}
.fcard:hover{outline-color:var(--ui-accent)}
.fcard svg{width:30px;height:30px;color:#e0b44c;flex:none}
.fcard b{display:block;overflow-wrap:anywhere}.fcard span{font-size:12px;color:var(--ui-muted)}
.dcard[draggable=true]{cursor:grab}
.dcard .fpath{display:block;font-size:11.5px;color:var(--ui-accent);margin-top:2px}
.hbody{overflow:auto;padding:18px 18px 40px}
.dgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.dcard{border:1px solid var(--ui-line);background:var(--ui-panel);border-radius:12px;overflow:hidden;display:flex;flex-direction:column}
.dcard:hover{border-color:var(--ui-accent)}
.dcard .th{height:170px;background:var(--desk);display:flex;align-items:center;justify-content:center;cursor:pointer;border:0;width:100%;padding:12px}
.dcard .pg{background:#fff;box-shadow:0 3px 12px rgba(0,0,0,.35);display:grid;gap:6%;padding:7% 6%;max-height:100%;max-width:100%}
.dcard .pg i{display:block;background:repeating-linear-gradient(#c9c9c9 0 2px,transparent 2px 9px);opacity:.8}
.dcard .inf{padding:9px 12px 4px;cursor:pointer}
.dcard .inf b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcard .inf span{font-size:12px;color:var(--ui-muted)}
.dcard .act{display:flex;gap:2px;padding:4px 8px 8px}
.hempty{color:var(--ui-muted);padding:40px;text-align:center;grid-column:1/-1}
/* Statusleiste, Seitenleisten einklappen/Breite */
.sbar{display:flex;align-items:center;gap:12px;padding:3px 10px;min-height:34px;background:var(--ui-panel);border-top:1px solid var(--ui-line);font-size:12.5px;color:var(--ui-muted)}
.sbar .tg{display:flex;align-items:center;gap:2px}
.sbar input[type=range]{width:90px;margin:0 2px}
#deskNote{display:inline-flex;align-items:center;gap:8px;min-width:0;overflow:hidden;white-space:nowrap}
#deskNote.flash{color:var(--ui-accent)}
.side{position:relative}
.rsz{position:absolute;top:0;bottom:0;width:7px;cursor:col-resize;z-index:4}
.side.l .rsz{right:-4px}.side.r .rsz{left:-4px}
.rsz:hover,.rsz.drag{background:color-mix(in srgb,var(--ui-accent) 45%,transparent)}
.side.cl > *:not(.strip){display:none!important}
.side .strip{display:none}
.side.cl .strip{display:flex;flex-direction:column;align-items:center;gap:8px;padding:8px 0}
.strip .vt{writing-mode:vertical-rl;transform:rotate(180deg);font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--ui-muted);cursor:pointer}
.tabs .tb{margin-left:auto;align-self:center}
.dpop{min-width:250px}
/* Infos als Tooltip, einklappbare Abschnitte, Produktauswahl */
.ii{display:inline-flex;color:var(--ui-muted);cursor:help;vertical-align:-2px;margin-left:6px}
.ii:hover{color:var(--ui-accent)}
.ii svg.i{width:14px;height:14px}
.tipf > span:first-child,.tipf > label > span:first-child,.tipf.chk{text-decoration:underline dotted color-mix(in srgb,var(--ui-muted) 70%,transparent);text-underline-offset:3px}
[data-tip]{cursor:help}
[data-tip] input,[data-tip] select,[data-tip] textarea{cursor:auto}
.tip{position:fixed;z-index:120;max-width:320px;background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:8px;padding:7px 10px;font-size:12.5px;line-height:1.45;color:var(--ui-ink);box-shadow:0 8px 24px rgba(0,0,0,.45);pointer-events:none;white-space:pre-line;display:none}
details.sec{margin:14px 0 4px}
details.sec > summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:6px;margin-bottom:6px}
details.sec > summary::-webkit-details-marker{display:none}
details.sec > summary::before{content:"";width:7px;height:7px;border-right:2px solid var(--ui-muted);border-bottom:2px solid var(--ui-muted);transform:rotate(-45deg);transition:transform .15s;flex:none;margin-right:2px}
details.sec[open] > summary::before{transform:rotate(45deg)}
details.sec > summary h4{margin:0!important;display:flex;align-items:center}
.psum{display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--ui-line);border-radius:8px;padding:5px 6px 5px 10px}
.pdl .plist{max-height:min(60vh,520px)}
.dpop .dh{font-size:11.5px;color:var(--ui-muted);padding:6px 9px 2px;text-transform:uppercase;letter-spacing:.05em}
.dpop button.on{color:var(--ui-accent);font-weight:700}
.dpop .dcal{padding:6px 9px 4px}
.dpop .dcal input{width:100%}
.grp{display:flex;align-items:center;gap:7px}
.lbl{color:var(--ui-muted);font-size:12.5px}
.seg{display:inline-flex;background:var(--ui-panel2);border:1px solid var(--ui-line);border-radius:9px;padding:2px}
.seg button{border:0;background:none;padding:4px 10px;border-radius:7px;cursor:pointer;display:flex;align-items:center;gap:6px;color:var(--ui-muted)}
.seg button.on{background:var(--ui-accent);color:var(--ui-accent-ink);font-weight:700}
.btn{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--ui-line);background:var(--ui-panel2);padding:5px 11px;border-radius:9px;cursor:pointer;white-space:nowrap}
.btn:hover{border-color:var(--ui-accent)}
.btn:disabled{opacity:.4;cursor:default;border-color:var(--ui-line)}
.btn.sm{padding:3px 8px;font-size:12.5px}
.btn.primary{background:var(--ui-accent);color:var(--ui-accent-ink);border-color:var(--ui-accent);font-weight:700}
.chip{border:1px solid var(--ui-line);background:none;border-radius:99px;padding:3px 10px;cursor:pointer;font-size:12.5px;color:var(--ui-muted)}
.chip.on{border-color:var(--ui-accent);color:var(--ui-accent)}
input[type=date],input[type=number],select,input[type=text],textarea{background:var(--ui-panel2);border:1px solid var(--ui-line);border-radius:8px;padding:5px 8px;color-scheme:dark;width:100%}
input[type=number]{padding:4px 6px}
input[type=date]{width:auto}
input[type=range]{accent-color:var(--ui-accent);width:100%}
input[type=color]{height:30px;width:38px;padding:2px;background:none;border:1px solid var(--ui-line);border-radius:8px;flex:none}
.spacer{flex:1}
.zoomval{font-size:12.5px;color:var(--ui-muted);min-width:40px;text-align:right;font-variant-numeric:tabular-nums}
.status{font-size:12px;color:var(--ui-muted);display:flex;align-items:center;gap:6px;white-space:nowrap}
.status.live{color:var(--ui-accent)}
.main{display:grid;grid-template-columns:var(--wl,290px) minmax(0,1fr) var(--wr,340px);min-height:0}
.side{display:flex;flex-direction:column;background:var(--ui-panel);min-height:0}
.side.l{border-right:1px solid var(--ui-line)}
.side.r{border-left:1px solid var(--ui-line)}
.side-h{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:9px 10px 9px 12px;border-bottom:1px solid var(--ui-line)}
.side-h b{font-size:12.5px;letter-spacing:.05em;text-transform:uppercase;color:var(--ui-muted)}
.scroll{overflow:auto;flex:1;min-height:0}
.outline{padding:6px 6px 24px}
.row{display:flex;align-items:center;gap:7px;padding:5px 8px;border-radius:8px;cursor:pointer;border:1px solid transparent;user-select:none}
.row:hover{background:var(--ui-panel2)}
.row.sel{background:var(--ui-sel);border-color:var(--ui-selb)}
.row .grip{color:var(--ui-faint);cursor:grab}
.row .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row .m{color:var(--ui-muted);font-size:12px;white-space:nowrap}
.row.half{margin-left:16px}
.row.sub{margin-left:22px;padding:3px 8px;font-size:13px;color:var(--ui-muted)}
.row.sub.sel{color:var(--ui-ink)}
.row.pb{margin-top:9px;padding:3px 8px;color:var(--ui-muted);font-size:11.5px;text-transform:uppercase;letter-spacing:.05em}
.row.pb.pg{color:var(--ui-ink);font-weight:700}
.row.pb .line{flex:1;border-top:1px dashed var(--ui-line)}
.row.pb.err{color:var(--ui-err)}
.row.drop-before{box-shadow:0 -2px 0 var(--ui-accent)}
.cnt{font-size:11px;border-radius:6px;padding:0 5px;white-space:nowrap;color:var(--ui-muted);font-variant-numeric:tabular-nums;border:1px solid transparent}
.cnt.warn{background:var(--ui-warn);color:#1b1b1b;font-weight:700}
.cnt.err{background:var(--ui-err);color:#fff;font-weight:700}
.badge{font-size:11px;border-radius:6px;padding:0 6px;border:1px solid currentColor;white-space:nowrap;font-weight:400;text-transform:none;letter-spacing:0}
.badge.warn{color:var(--ui-warn)} .badge.err{color:var(--ui-err)} .badge.info{color:var(--ui-accent)}
.tabs{display:flex;gap:4px;padding:8px 10px 0;border-bottom:1px solid var(--ui-line)}
.tabs button{border:0;background:none;padding:7px 12px;border-bottom:2px solid transparent;cursor:pointer;color:var(--ui-muted)}
.tabs button.on{color:var(--ui-ink);border-color:var(--ui-accent);font-weight:700}
.insp{padding:12px 14px 30px}
.insp h3{margin:2px 0 12px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--ui-muted);display:flex;align-items:center;gap:8px}
.insp h4,.tpl-m h4{margin:18px 0 8px;font-size:12.5px;color:var(--ui-accent);font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.f{display:grid;gap:4px;margin-bottom:10px}
.f>span{font-size:12.5px;color:var(--ui-muted)}
.f2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.f3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.f4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.chk{display:flex;align-items:center;gap:8px;margin:6px 0 10px;cursor:pointer}
.chk input{accent-color:var(--ui-accent);width:16px;height:16px}
.plist{max-height:230px;overflow:auto;border:1px solid var(--ui-line);border-radius:8px;padding:4px 8px}
.plist label,.plist .pr{display:flex;gap:8px;align-items:center;padding:2px 0;font-size:13px}
.plist input{accent-color:var(--ui-accent)}
.plist small{color:var(--ui-muted);margin-left:auto;white-space:nowrap}
.plist .gap{color:var(--ui-muted);font-style:italic}
.plist .x{border:0;background:none;cursor:pointer;color:var(--ui-muted);padding:0 2px;display:flex}
.plist .x:hover{color:var(--ui-err)}
.hint{font-size:12.5px;color:var(--ui-muted);line-height:1.45;margin:6px 0 10px}
.btns{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 10px}
.imgprev{background:repeating-conic-gradient(var(--ui-chk1) 0 25%,var(--ui-chk2) 0 50%) 0 0/14px 14px;border:1px solid var(--ui-line);border-radius:8px;padding:8px;display:flex;justify-content:center;margin-bottom:8px;min-height:40px}
.imgprev img{max-width:100%;max-height:70px}
.sty{border:1px solid var(--ui-line);border-radius:9px;margin-bottom:6px;background:var(--ui-panel2)}
.sty summary{display:flex;align-items:center;gap:8px;padding:7px 10px;cursor:pointer;list-style:none}
.sty summary::-webkit-details-marker{display:none}
.sty summary .sw{width:12px;height:12px;border-radius:3px;border:1px solid #0006;flex:none}
.sty summary .v{margin-left:auto;color:var(--ui-muted);font-size:12.5px;font-variant-numeric:tabular-nums}
.sty[open] summary{border-bottom:1px solid var(--ui-line)}
.sty .in{padding:10px}
.sizerow{display:grid;grid-template-columns:1fr 70px;gap:8px;align-items:center}
.colrow{display:flex;gap:6px;align-items:center}
.menu{position:fixed;z-index:50;background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:10px;padding:5px;box-shadow:0 10px 30px #000a;min-width:260px}
.menu button{display:flex;width:100%;align-items:center;gap:9px;border:0;background:none;padding:6px 9px;border-radius:7px;cursor:pointer;text-align:left}
.menu button:hover{background:var(--ui-panel2)}
.menu.ctx{min-width:230px}
.menu button:disabled{opacity:.4;cursor:default;background:none}
.menu .msep{height:1px;background:var(--ui-line);margin:4px 6px}
.modal-back{position:fixed;inset:0;background:#000a;z-index:60;display:flex;align-items:center;justify-content:center;padding:20px}
.modal{background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:12px;width:min(820px,100%);max-height:90vh;display:flex;flex-direction:column}
.modal .mh{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--ui-line)}
.modal .mh b{flex:1}
.modal .mb{overflow:auto;padding:12px 14px}
.tpl{display:grid;grid-template-columns:var(--c1,270px) 12px var(--c2,380px) 12px minmax(0,1fr);min-height:min(620px,75vh)}
.tsp{cursor:col-resize;position:relative;touch-action:none}
.tsp::after{content:"";position:absolute;top:0;bottom:0;left:5px;width:2px;border-radius:2px;background:var(--ui-line)}
.tsp:hover::after,.tsp.drag::after{background:var(--ui-accent)}
.tpl-l{display:flex;flex-direction:column;gap:2px}
.tpl-l .row{border:0;background:none;color:var(--ui-ink);text-align:left;width:100%;font:inherit}
.tpl-l .row.on{background:var(--ui-sel)}
.tpl-m{padding:0 10px;overflow:auto;max-height:75vh;min-width:0}
.tpl-l{min-width:0;overflow:auto;max-height:75vh}
.tpl-m h3{font-size:14px}
.tpl-r{overflow:auto;max-height:75vh;min-width:0;background:var(--desk);border-radius:8px;padding:14px}
.tpl-pv{width:max-content;margin:0 auto}
.tpl-catf{max-width:360px;margin:0 auto 12px}
.tpl-pv .page{box-shadow:0 4px 18px rgba(0,0,0,.4)}
.ovr{border:1px solid var(--ui-line);border-radius:8px;padding:7px 10px;margin:6px 0}
.ovr .chk{margin:4px 0 0}
.modal .mf{display:flex;justify-content:flex-end;gap:8px;padding:10px 14px;border-top:1px solid var(--ui-line)}
.mgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}
.mgrid button{border:1px solid var(--ui-line);background:repeating-conic-gradient(var(--ui-chk1) 0 25%,var(--ui-chk2) 0 50%) 0 0/14px 14px;border-radius:9px;padding:6px;cursor:pointer;display:flex;flex-direction:column;gap:5px;align-items:center}
.mgrid button:hover{border-color:var(--ui-accent)}
.mgrid img{width:100%;height:80px;object-fit:contain}
.mgrid span{font-size:12px;color:var(--ui-ink);background:var(--ui-panel);border-radius:5px;padding:0 5px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.loading{display:flex;align-items:center;justify-content:center;height:100vh;color:var(--ui-muted)}

.center{display:flex;flex-direction:column;min-width:0;min-height:0}
.ptools{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:6px 10px;background:var(--ui-panel);border-bottom:1px solid var(--ui-line)}
.ptools .tg{display:flex;align-items:center;gap:2px}
.ptools .tg + .tg{padding-left:10px;border-left:1px solid var(--ui-line)}
.ptools .spacer + .tg,.ptools .overwarn + .tg{border-left:0;padding-left:0}
.tb[hidden]{display:none!important}
.tb.overwarn{color:#1b1b1b;background:var(--ui-warn);font-weight:700}
.tb.overwarn:hover:not(:disabled){background:var(--ui-warn);filter:brightness(1.1)}
.tb{display:inline-flex;align-items:center;gap:6px;height:30px;min-width:30px;justify-content:center;border:1px solid transparent;background:none;border-radius:7px;cursor:pointer;color:var(--ui-ink);padding:0 6px}
.tb.txt{padding:0 9px}
.tb:hover:not(:disabled){background:var(--ui-panel2);border-color:var(--ui-line)}
.tb.on{background:var(--ui-accent);color:var(--ui-accent-ink);border-color:var(--ui-accent)}
.painting #pages .blk,.painting #pages .el,.painting #outline .row{cursor:copy}
.tb:disabled{opacity:.35;cursor:default}

.legend{display:none;align-items:center;gap:3px}
.legend.on{display:inline-flex}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-left:5px}
.legend .lm,.gl .m{background:rgba(255,155,40,.38)}
.legend .lp,.gl .p{background:rgba(70,200,120,.38)}
.legend .lg,.gl .g{background:rgba(190,110,255,.32)}
.legend .lc{border:1px dashed #4aa8ff}
.gl{position:absolute;inset:0;pointer-events:none;z-index:6}
.gl div{position:absolute}
.gl .c{outline:1px dashed rgba(74,168,255,.75);outline-offset:-.5px}
.gl .c.blkc{outline:1px solid rgba(74,168,255,.9)}
.gl .c.hov{outline:2px solid #ff4fa3;outline-offset:-1px}
.ginfo{position:fixed;z-index:80;display:none;pointer-events:none;background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:8px;padding:6px 9px;font-size:12px;line-height:1.45;color:var(--ui-ink);max-width:340px;box-shadow:0 6px 20px rgba(0,0,0,.4)}
.ginfo b{color:var(--ui-accent)}
.ginfo .k{color:var(--ui-muted)}
.desk{flex:1;overflow:auto;background:var(--desk);position:relative;overscroll-behavior:contain}
.pages{display:flex;flex-direction:column;align-items:center;gap:22px;zoom:var(--z,0.75);width:max-content;min-width:100%;padding:60px 60px 80px 70px}
/* Leseansicht (Handy) */
.ro .main{grid-template-columns:minmax(0,1fr)}
.ro .side,.ro .ptools,.ro .sbar,.ro .ginfo,.ro #directBtn,.ro #exportBtn{display:none!important}
.ro .top{display:flex;flex-wrap:wrap;gap:8px;padding:8px 10px}
.ro .top > .grp:first-child{flex:1 1 100%;display:flex;align-items:center;gap:6px}
.ro .top > .grp{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#roZoom{display:flex;gap:2px;flex:none}#roZoom[hidden]{display:none}
.ro .top h1{flex:1;min-width:0}
.ro .top h1 select{flex:1;min-width:0;max-width:100%;font-size:16px;font-weight:700;padding:5px 8px;border-radius:8px;border:1px solid var(--ui-line);background:var(--ui-panel2);color:var(--ui-ink)}
.ro .seg button{padding:6px 10px}
.ro .pages{padding:14px 14px 40px;gap:14px}
.ro .page{box-shadow:0 1px 6px rgba(0,0,0,.35)}
.ro .col.over{box-shadow:none}
.ro .fold{display:none}
.ro #pages .sel,.ro #pages .hov{outline:none!important;box-shadow:none!important}
.pwrap{position:relative}
.pnum{position:absolute;left:-40px;top:0;color:var(--ui-faint);font-size:13px;width:30px;text-align:right}

.page{
  --pbg:#fff; --ink:#231f20; --green:#005028; --muted:#5a5657; --rule:#cfcfcf; --gold:#f4b223;
  background:var(--pbg);color:var(--ink);position:relative;overflow:hidden;
  line-height:1.28;display:flex;flex-direction:column;box-shadow:0 6px 30px rgba(0,0,0,.45)
}
.desk.dark .page{--pbg:#1d2220; --ink:#ebe8e1; --green:#97d6ad; --muted:#b4bbb6; --rule:#3d4743; --gold:#f2c35e}
.cols{flex:1;display:grid;min-height:0;padding:var(--mt) var(--mr) var(--mb) var(--ml);column-gap:var(--cg)}
.col{display:flex;flex-direction:column;min-height:0;min-width:0;position:relative}
.col .body{flex:1;min-height:0;overflow:hidden}
.col .foot{margin-top:auto;padding-top:3mm}
.col.over{box-shadow:0 0 0 2px var(--ui-err)}
.rules .col+.col::before{content:"";position:absolute;left:calc(var(--cg) / -2);top:0;bottom:0;border-left:.4pt solid var(--rule)}
.fold{position:absolute;top:0;bottom:0;border-left:1px dashed #ff4fa399;z-index:4;pointer-events:none}
.blk{position:relative;border-radius:1.2mm;margin:0 -1.2mm;padding:0 1.2mm;cursor:pointer}
.blk:hover{outline:1px dashed color-mix(in srgb,var(--green) 55%,transparent)}
.blk.sel{outline:1.5px solid var(--green)}
.h2{letter-spacing:.01em;line-height:1.2}
.h2 small{margin-left:2mm;text-transform:none}
.h2i{line-height:1.25}
.h3{font-weight:700;color:var(--green);margin:2mm 0 1mm}
.dish{display:grid;grid-template-columns:1fr auto;column-gap:8mm;break-inside:avoid}
.dish .p,.pt .p,.wine .p,.rec .p{text-align:right;font-variant-numeric:tabular-nums;min-width:var(--pw)}
.dish .d{grid-column:1}
.dish.flow .d{grid-column:1 / -1}
.pt{display:grid;column-gap:4mm;align-items:baseline;margin-bottom:2mm}
.pt:last-child{margin-bottom:0}
.pt .hd{text-align:right}
.pt .p{min-width:0}
.page .pf{font-size:.78em;font-weight:400}
.pt[data-vl]{position:relative}
.pt > i.vl{position:absolute;width:0;border-left:var(--vlw) var(--vls) var(--vlc);pointer-events:none;transform:translateX(-50%)}
.pt .u{text-align:right}
.pt .nm.b{font-weight:700}
.pt .ds{margin-left:1.6mm}
.pt .ds.bl{display:block;margin-left:0}
.tag{display:inline-block;font-size:.72em;color:var(--green);border:.25mm solid currentColor;border-radius:1mm;padding:0 .9mm;margin-left:1.6mm;line-height:1.35;vertical-align:.08em;text-transform:lowercase;font-weight:400;white-space:nowrap}
.tgs{float:right;margin-left:2mm}.tgs .tag:first-child{margin-left:0}
.tag .ti{width:1.1em;height:1.1em;vertical-align:-.18em;margin-right:.4mm}
.wine{display:grid;grid-template-columns:1fr auto;column-gap:8mm;break-inside:avoid}
.wine .o,.wine .l{grid-column:1}
.wine .u{min-width:12mm;text-align:right}
.wine.flow .o,.wine.flow .l{grid-column:1 / -1}
.rec{display:grid;grid-template-columns:1fr auto;column-gap:8mm}
.halves{display:grid;grid-template-columns:1fr 1fr;column-gap:8mm}
.hl{display:flex;flex-direction:column;gap:var(--hgap,0mm)}
.lay{display:grid;align-items:start}
.lay .lt{position:relative;overflow:hidden;background:#8882;break-inside:avoid}
.lay .lt img{display:block;width:100%;height:100%}
.lay .lt.wait::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,#fff3 50%,transparent 70%) 0 0/200% 100%;animation:ltw 1.2s linear infinite}
@keyframes ltw{to{background-position:-200% 0}}
.rbusy{position:fixed;inset:0;z-index:100;background:#000a;display:flex;align-items:center;justify-content:center}
.rbusy div{background:var(--ui-panel);color:var(--ui-ink);border-radius:10px;padding:18px 24px;min-width:280px;box-shadow:0 8px 30px #0008}
.rbusy progress{width:100%;margin-top:10px}
.hlr{position:relative;display:grid;grid-template-columns:var(--iw,50%) 1fr;background:var(--hbg);overflow:hidden;break-inside:avoid;color:#fff}
.hlr.r{grid-template-columns:1fr var(--iw,50%)}
.hlr .im{background:#0003 center/cover no-repeat;position:relative;min-height:100%}
.hlr.r .im{order:2}
.hlr .im::after{content:"";position:absolute;top:0;bottom:0;right:0;width:22%;background:linear-gradient(90deg,transparent,var(--hbg))}
.hlr.r .im::after{right:auto;left:0;background:linear-gradient(270deg,transparent,var(--hbg))}
.hlr.noimg{grid-template-columns:1fr}
.hlr.t{grid-template-columns:1fr;grid-template-rows:var(--iw,50%) minmax(0,1fr)}
.hlr.t .im::after{top:auto;left:0;width:auto;height:22%;background:linear-gradient(180deg,transparent,var(--hbg))}
.hlr.t .tx{padding:3mm 6mm 5mm;align-items:center;text-align:center}
.hlr.t .ln{margin-left:auto;margin-right:auto}
.hlr .tx{display:flex;flex-direction:column;justify-content:center;padding:4mm 7mm 4mm 5mm;min-width:0}
.hlr.r .tx{padding:4mm 5mm 4mm 7mm}
.hlr .c{color:var(--hac);text-transform:uppercase;letter-spacing:.15em;font-size:var(--hfc)}
.hlr .n{font-size:var(--hfs);line-height:1.08;margin:1.2mm 0 2.4mm}
.hlr .ln{width:16mm;border-top:.7mm solid var(--hac);margin-bottom:2.6mm}
.hlr .d{font-size:var(--hfd);line-height:1.35;color:#e9e2d8}
.hlr .tg{display:flex;flex-wrap:wrap;gap:1.2mm;margin:0 0 2.6mm;font-size:var(--hft)}
.hlr.t .tg{justify-content:center}
.hlr .tg span{display:inline-flex;align-items:center;gap:.25em;background:#fff;color:var(--tc,#005028);border-radius:99px;padding:.18em .7em .14em;font-weight:700;line-height:1.1;white-space:nowrap}
.hlr .tg .ti{width:1.15em;height:1.15em;flex:none}
.hlr .p{color:var(--hac);font-size:var(--hfp);font-weight:800;padding-top:3mm;font-variant-numeric:tabular-nums}
.hlr .ph{color:#fff8;font-size:9pt;display:flex;align-items:center;justify-content:center}
.desk.dark .hlr{background:color-mix(in srgb,var(--hbg) 70%,#000)}
.page .blk.im .dish,.page .blk.im .wine{padding:var(--it) 0 var(--ib)!important;margin:0!important}
.page .blk.im .dish > :last-child,.page .blk.im .wine > :last-child{margin-bottom:0!important}
.page .blk.im .dish .p{align-self:start}
.page .blk.im .dish + .dish,.page .blk.im .wine + .wine{margin-top:var(--ig)!important}
.page .blk.im .pt + .pt{margin-top:var(--ig)!important}
.page .blk.im .pt{row-gap:calc(var(--it) + var(--ib) + var(--ig))!important;padding-top:var(--it)!important;margin-bottom:calc(var(--ib) + 1mm)!important}
.empty{color:var(--muted);font-style:italic;font-size:8pt}
.free{position:absolute;top:0;bottom:0;z-index:2}
.free.sel{outline:1.5px dashed var(--green);outline-offset:-3px}
.el{position:absolute;cursor:move;touch-action:none;white-space:pre-line;line-height:1.45}
.page .note{white-space:pre-line}
.page .tent{position:relative;margin:0 auto;box-sizing:border-box;border:.2mm solid #b5b5b5;display:flex;flex-direction:column}
.page .tent.nocut{border-color:transparent}
.page .tent .tp{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.5mm;text-align:center;padding:3mm 6mm;overflow:hidden}
.page .tent .tp.r{transform:rotate(180deg)}
.page .tent .tt{line-height:1.05;display:flex;align-items:center;justify-content:center;gap:.25em;flex-wrap:wrap}
.page .tent .tt.ta{opacity:.8}
.page .tent .ts{line-height:1.15;color:var(--muted);white-space:pre-line}
.page .tent .ic{display:inline-flex;line-height:1}.page .tent svg.tic{width:1em;height:1em}
.page .tent .fm{position:absolute;top:50%;width:6mm;border-top:.25mm solid #9a9a9a}
.page .tent .fm.l{left:-8mm}.page .tent .fm.r{right:-8mm}
.page .tent .fl{position:absolute;left:0;right:0;top:50%;border-top:.2mm dashed #d0d0d0;pointer-events:none}
@media print{.page .tent .fl{display:none}}
.page .body.tents{display:flex;flex-direction:column;justify-content:space-evenly}
#insp .ow > span:first-child::after,#insp .chk.ow::after{content:"eigener Wert";margin-left:6px;font-size:11px;color:var(--ui-warn);border:1px solid currentColor;border-radius:5px;padding:0 4px}
.el img{display:block;width:100%;pointer-events:none}
.el.free-r img{height:100%;object-fit:fill}
.el .ph{border:.4mm dashed var(--muted);color:var(--muted);font-size:8pt;text-align:center;padding:4mm 1mm}
.el.sel{outline:1px solid #39a0ff;outline-offset:.6mm}
.el:not(.sel):hover{outline:1px dashed #39a0ff88;outline-offset:.6mm}
.el .rz{position:absolute;right:-2.2mm;bottom:-2.2mm;width:3.2mm;height:3.2mm;background:#39a0ff;border:.4mm solid #fff;border-radius:50%;cursor:nwse-resize;display:none}
.el.sel .rz{display:block}
.guide{position:absolute;top:0;bottom:0;width:0;border-left:1px dashed #ff4fa3;display:none;z-index:3;pointer-events:none}
.guide.h{left:0;right:0;top:auto;bottom:auto;height:0;width:auto;border-left:0;border-top:1px dashed #ff4fa3}
.head{position:relative;flex:none;background:var(--hbg)}
.desk.dark .head.light{background:color-mix(in srgb,var(--hbg) 55%,#000)}
.el img.l-dark{display:none}.desk.dark .el img.l-dark{display:block}.desk.dark .el img.l-light{display:none}

@media print{
  html,body,restaurant-signage-print{background:#fff!important;height:auto}
  .lay .lt{background:none!important}.lay .lt.wait::after{display:none}
  .top,.side,.sbar,.home,.pnum,.rbusy,.guide,.rz,.fold,.menu,.modal-back,.ptools,.gl,.ginfo{display:none!important}
  .app,.main{display:block;height:auto}
  .desk{overflow:visible;background:#fff}
  .pages{zoom:1!important;gap:0;display:block;padding:0}
  .page{--pbg:#fff!important;--ink:#231f20!important;--green:#005028!important;--muted:#5a5657!important;--rule:#cfcfcf!important;--gold:#f4b223!important;
        box-shadow:none;break-after:page;outline:none!important}
  .pwrap:last-child .page{break-after:auto}
  .head{background:var(--hbg)!important}
  .el img.l-light{display:block!important}.el img.l-dark{display:none!important}
  .el .ph{display:none}
  .blk,.el,.free,.col{outline:none!important;box-shadow:none!important}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
.rasterize .pages{zoom:1!important}
.rasterize .lay .lt{background:none!important}.rasterize .lay .lt.wait::after{display:none}
.rasterize .page{--pbg:#fff!important;--ink:#231f20!important;--green:#005028!important;--muted:#5a5657!important;--rule:#cfcfcf!important;--gold:#f4b223!important;box-shadow:none!important;outline:none!important}
.rasterize .head{background:var(--hbg)!important}
.rasterize .el img.l-light{display:block!important}.rasterize .el img.l-dark{display:none!important}
.rasterize .blk,.rasterize .el,.rasterize .free,.rasterize .col{outline:none!important;box-shadow:none!important}
.rasterize .col.over{background:none!important}
.pinfo{border:1px solid var(--ui-line);border-radius:8px;padding:8px 10px;margin:6px 0 10px;font-size:13px;line-height:1.45}
.pinfo.warn{border-color:var(--ui-warn);background:color-mix(in oklab,var(--ui-warn) 12%,transparent)}
.pinfo.err{border-color:var(--ui-err);background:color-mix(in oklab,var(--ui-err) 12%,transparent)}
.pinfo b{display:block;margin-bottom:2px}
@media (max-width:1100px){ .main{grid-template-columns:250px minmax(0,1fr) 300px} }
@media (max-width:820px){ .main{grid-template-columns:1fr;grid-template-rows:auto 1fr auto} .side{max-height:40vh} }
`;

const SYMBOLS = `<svg width="0" height="0" style="position:absolute">
  <symbol id="i-book" viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M8 7h7M8 11h7"/></symbol>
  <symbol id="i-moon" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></symbol>
  <symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></symbol>
  <symbol id="i-zoom" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6M11 8v6"/></symbol>
  <symbol id="i-fit" viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></symbol>
  <symbol id="i-print" viewBox="0 0 24 24"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></symbol>
  <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></symbol>
  <symbol id="i-back" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></symbol>
  <symbol id="i-pl" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 10l-2 2 2 2"/></symbol>
  <symbol id="i-pr" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16M9 10l2 2-2 2"/></symbol>
  <symbol id="i-cal" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></symbol>
  <symbol id="i-chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></symbol>
  <symbol id="i-edit" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/></symbol>
  <symbol id="i-open" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
  <symbol id="i-break" viewBox="0 0 24 24"><path d="M4 12h3M10 12h4M17 12h3M6 4v4h12V4M6 20v-4h12v4"/></symbol>
  <symbol id="i-colbreak" viewBox="0 0 24 24"><path d="M12 3v3M12 10v4M12 18v3M4 5h4v14H4M20 5h-4v14h4"/></symbol>
  <symbol id="i-grip" viewBox="0 0 24 24"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></symbol>
  <symbol id="i-cover" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1"/><path d="M8 8h8M9 12h6"/></symbol>
  <symbol id="i-headr" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18"/></symbol>
  <symbol id="i-dish" viewBox="0 0 24 24"><path d="M3 14h18M5 14a7 7 0 0 1 14 0M12 5v2M4 18h16"/></symbol>
  <symbol id="i-list" viewBox="0 0 24 24"><path d="M4 6h10M4 12h10M4 18h10M18 6h2M18 12h2M18 18h2"/></symbol>
  <symbol id="i-wine" viewBox="0 0 24 24"><path d="M8 3h8l-1 7a3 3 0 0 1-6 0zM12 13v7M8 21h8"/></symbol>
  <symbol id="i-half" viewBox="0 0 24 24"><rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/></symbol>
  <symbol id="i-lay" viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></symbol>
  <symbol id="i-spot" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15l5-5 4 4M13 9h5M13 12h4M13 16h5"/></symbol>
  <symbol id="i-star" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></symbol>
  <symbol id="i-tent" viewBox="0 0 24 24"><path d="M12 4L4 20M12 4l8 16M3 20h18"/><path d="M9 14h6"/></symbol>
  <symbol id="i-note" viewBox="0 0 24 24"><path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8 9h8M8 13h5"/></symbol>
  <symbol id="i-head" viewBox="0 0 24 24"><path d="M6 4v16M18 4v16M6 12h12"/></symbol>
  <symbol id="i-text" viewBox="0 0 24 24"><path d="M5 6V4h14v2M12 4v16M9 20h6"/></symbol>
  <symbol id="i-qr" viewBox="0 0 24 24"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM16 16h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z"/></symbol>
  <symbol id="i-img" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/></symbol>
  <symbol id="i-link" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></symbol>
  <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></symbol>
  <symbol id="i-folder" viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></symbol>
  <symbol id="i-fplus" viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><path d="M12 10v6M9 13h6"/></symbol>
  <symbol id="i-grid" viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/></symbol>
  <symbol id="i-copy" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></symbol>
  <symbol id="i-reset" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/></symbol>
  <symbol id="i-al" viewBox="0 0 24 24"><path d="M4 6h16M4 10h10M4 14h16M4 18h10"/></symbol>
  <symbol id="i-ac" viewBox="0 0 24 24"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></symbol>
  <symbol id="i-ar" viewBox="0 0 24 24"><path d="M4 6h16M10 10h10M4 14h16M10 18h10"/></symbol>
  <symbol id="i-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></symbol>
  <symbol id="i-sync" viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/></symbol>
  <symbol id="i-undo" viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></symbol>
  <symbol id="i-redo" viewBox="0 0 24 24"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></symbol>
  <symbol id="i-guides" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="1" stroke-dasharray="2 2"/><rect x="7" y="7" width="10" height="10"/></symbol>
  <symbol id="i-up" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></symbol>
  <symbol id="i-down" viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></symbol>
  <symbol id="i-minus" viewBox="0 0 24 24"><path d="M5 12h14"/></symbol>
  <symbol id="i-warn" viewBox="0 0 24 24"><path d="M12 3L2 20h20z"/><path d="M12 10v4M12 17v.5"/></symbol>
  <symbol id="i-download" viewBox="0 0 24 24"><path d="M12 4v12M7 11l5 5 5-5M4 20h16"/></symbol>
  <symbol id="i-brush" viewBox="0 0 24 24"><rect x="4" y="3" width="14" height="6" rx="1.5"/><path d="M18 6h2v5h-8v3"/><rect x="10.5" y="14" width="3" height="7" rx="1"/></symbol>
  <symbol id="i-tpl" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M8 8h8M8 12h8M8 16h5"/></symbol>
  <symbol id="i-upload" viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></symbol>
</svg>`;

const MARKUP = `<div class="home" id="home" hidden>
  <header class="top">
    <h1><svg class="i"><use href="#i-book"/></svg><span>Druckkarten</span></h1>
    <div class="spacer"></div>
    <button class="btn" id="hImport"><svg class="i s"><use href="#i-upload"/></svg>Importieren …</button>
    <button class="btn" id="hExport"><svg class="i s"><use href="#i-download"/></svg>Exportieren …</button>
    <button class="btn primary" id="hNew"><svg class="i s"><use href="#i-plus"/></svg>Neues Dokument</button>
  </header>
  <div class="hmain"><aside class="hnav" id="hnav"></aside><div class="hbody"><div class="hhead" id="hhead"></div><div class="dgrid" id="dgrid"></div></div></div>
</div>
<div class="app" id="app" hidden>
  <header class="top">
    <div class="grp" style="min-width:0">
      <button class="tb" id="backBtn" title="Zur Dokumentliste"><svg class="i"><use href="#i-back"/></svg></button>
      <h1 id="docTitle"></h1>
    </div>
    <div class="grp">
      <div class="seg" id="modeSeg" title="Vorschau: dunkel zum Arbeiten – gedruckt wird immer schwarz auf weiß"><button data-v="dark"><svg class="i s"><use href="#i-moon"/></svg>Dunkel</button><button data-v="light"><svg class="i s"><use href="#i-sun"/></svg>Druck</button></div>
      <div class="seg" id="langSeg"><button data-v="de">Deutsch</button><button data-v="en">English</button></div>
    </div>
    <div class="grp" id="roZoom" hidden><button class="tb" id="roOut" title="Verkleinern"><svg class="i s"><use href="#i-minus"/></svg></button><button class="tb txt" id="roFit" title="An Breite anpassen">Breite</button><button class="tb" id="roIn" title="Vergrößern"><svg class="i s"><use href="#i-plus"/></svg></button></div>
    <div class="grp">
      <button class="btn" id="directBtn" title="Ohne Dialog direkt an den Drucker – nur die Anzahl Kopien wird abgefragt" style="display:none"><svg class="i"><use href="#i-print"/></svg>Direkt-Druck</button>
      <button class="btn primary" id="exportBtn" title="Druckdialog öffnen – dort „Als PDF speichern“ wählen, Ränder: Keine"><svg class="i"><use href="#i-print"/></svg>Drucken / PDF</button>
    </div>
  </header>
  <div class="main" id="main">
    <aside class="side l" id="sideL">
      <div class="strip"><button class="tb" data-side="l" title="Gliederung einblenden"><svg class="i s"><use href="#i-pl"/></svg></button><span class="vt" data-side="l">Gliederung</span></div>
      <div class="side-h"><b>Gliederung</b>
        <div class="grp"><button class="btn sm" id="addBlock" title="Block, Seiten- oder Spaltenumbruch nach der Auswahl einfügen"><svg class="i s"><use href="#i-plus"/></svg>Einfügen</button>
        <button class="tb" data-side="l" title="Gliederung ausblenden"><svg class="i s"><use href="#i-pl"/></svg></button></div></div>
      <div class="scroll"><div class="outline" id="outline"></div></div>
      <div class="rsz" data-rsz="l" title="Breite ziehen"></div>
    </aside>
    <div class="center">
      <div class="ptools" id="ptools">
        <div class="tg"><button class="tb txt" id="dateBtn" title="Preise gültig am – geplante Preisänderungen vorab ansehen"><svg class="i s"><use href="#i-cal"/></svg><span></span><svg class="i s"><use href="#i-chev"/></svg></button></div>
        <div class="tg"><button class="tb" id="undoBtn" title="Rückgängig (Strg/Cmd + Z)"><svg class="i s"><use href="#i-undo"/></svg></button><button class="tb" id="redoBtn" title="Wiederholen (Strg/Cmd + Umschalt + Z)"><svg class="i s"><use href="#i-redo"/></svg></button></div>
        <div class="tg"><button class="tb" id="tbUp" title="Block nach oben"><svg class="i s"><use href="#i-up"/></svg></button><button class="tb" id="tbDown" title="Block nach unten"><svg class="i s"><use href="#i-down"/></svg></button><button class="tb" id="tbDup" title="Duplizieren"><svg class="i s"><use href="#i-copy"/></svg></button><button class="tb" id="tbDel" title="Entfernen (Entf)"><svg class="i s"><use href="#i-trash"/></svg></button></div>
        <div class="tg"><button class="tb txt" id="tbFmt" title="Format übertragen: Format des ausgewählten Blocks oder Textes auf einen anderen übertragen (Klick = einmal, Doppelklick = mehrmals, Esc beendet)"><svg class="i s"><use href="#i-brush"/></svg>Format</button></div>
        <div class="tg"><button class="tb txt" id="tbGuides" title="Abstände anzeigen: Außenabstand, Innenabstand und Zeilenabstand jedes Elements einfärben (wird nicht gedruckt) – Element mit der Maus zeigen für Details"><svg class="i s"><use href="#i-guides"/></svg>Abstände</button></div>
        <div class="tg"><button class="tb txt" id="tbTpl" title="Vorlagen bearbeiten: so sehen neu eingefügte Blöcke in diesem Format aus"><svg class="i s"><use href="#i-tpl"/></svg>Vorlagen</button></div>
        <div class="spacer"></div>
        <button class="tb txt overwarn" id="overWarn" hidden><svg class="i s"><use href="#i-warn"/></svg><span></span></button>
      </div>
      <section class="desk" id="desk">
        <div class="pages" id="pages"></div>
      </section>
      <div class="sbar">
        <span class="status" id="status"></span>
        <span id="deskNote"></span>
        <div class="spacer"></div>
        <div class="tg" title="Zoom: auch Strg/Cmd + Mausrad"><button class="tb" id="zoomOut" title="Verkleinern"><svg class="i s"><use href="#i-minus"/></svg></button><input type="range" id="zoom" min="0.05" max="3" step="0.05"><button class="tb" id="zoomIn" title="Vergrößern"><svg class="i s"><use href="#i-plus"/></svg></button><span class="zoomval" id="zoomVal"></span><button class="tb" id="fit" title="Breite einpassen"><svg class="i s"><use href="#i-fit"/></svg></button></div>
      </div>
    </div>
    <div class="ginfo" id="ginfo"></div>
    <aside class="side r" id="sideR">
      <div class="strip"><button class="tb" data-side="r" title="Eigenschaften einblenden"><svg class="i s"><use href="#i-pr"/></svg></button><span class="vt" data-side="r">Eigenschaften</span></div>
      <div class="tabs" id="tabs"><button data-v="sel">Auswahl</button><button data-v="doc">Dokument</button><button data-v="sty">Textstile</button><button class="tb" data-side="r" title="Eigenschaften ausblenden"><svg class="i s"><use href="#i-pr"/></svg></button></div>
      <div class="scroll"><div class="insp" id="insp"></div></div>
      <div class="rsz" data-rsz="r" title="Breite ziehen"></div>
    </aside>
  </div>
</div>
<input type="file" id="fileIn" accept="image/*" hidden>
<style id="docstyle"></style>
<style id="pagesize"></style>`;

// Leseansicht (von „Signage Handy“): /restaurant-signage-print?view=<Dokument-ID> – kein Editor, nur ansehen,
// Sprache und Hell/Dunkel wechseln. Die Adresse steht im übergeordneten Fenster (Panel läuft im iframe).
const VIEW_ID = (() => {
  for (const w of [window.parent, window]) {
    try { const q = new URLSearchParams(w.location.search); if (q.has("view")) return q.get("view") || ""; } catch (e) { /* anderes Fenster */ }
  }
  return null;
})();
const RO = VIEW_ID !== null;
const RO_KEY = "signage-print-view";

class PrintEditor extends HTMLElement {
  set hass(hass) {
    this._hass = hass;
    try {
      const dark = hass.themes ? hass.themes.darkMode !== false : true;
      if (!RO) document.documentElement.dataset.theme = dark ? "dark" : "light";
      const st = getComputedStyle(document.querySelector("home-assistant") || (window.parent !== window && window.parent.document.querySelector("home-assistant")) || document.documentElement);
      const acc = st.getPropertyValue("--primary-color").trim();
      if (acc) document.documentElement.style.setProperty("--ui-accent", acc);
    } catch (e) { /* Theme nicht lesbar – Standardfarben */ }
    if (!this._started) {
      this._started = true;
      startEditor(this, () => this._hass);
    }
  }
  set narrow(v) { this._narrow = v; }
  set panel(v) { this._panel = v; }
  set route(v) { this._route = v; }
  disconnectedCallback() { if (this._cleanup) this._cleanup(); }
}
if (!customElements.get("restaurant-signage-print")) customElements.define("restaurant-signage-print", PrintEditor);

function startEditor(host, getHass) {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
  document.title = "Druckkarten-Editor";
  host.innerHTML = `<div class="loading">Lade Daten …</div>`;
  const ws = (msg) => getHass().callWS(msg);

  /* ---------- Daten ---------- */
  const DATA = { items: [], categories: [], media: [], fonts: [], settings: {}, layouts: [] };
  let byId = {}, catById = {}, mediaById = {};
  let DOCS = {};
  const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const S = { doc: null, lang: "de", date: today(), mode: "dark", zoom: 0.75, sel: null, el: null, tab: "sel", guides: false };
  try { Object.assign(S, JSON.parse(localStorage.getItem("signage-print-ui") || "{}")); } catch (e) { /* ignore */ }
  if (RO) {
    S.guides = false; S.tab = "sel";
    try { const v = JSON.parse(localStorage.getItem(RO_KEY) || "{}"); if (v.lang) S.lang = v.lang; S.mode = v.mode || "light"; } catch (e) { S.mode = "light"; }
  }
  if (!S.keepDate) S.date = today();
  S.sel = null; S.el = null;

  function index() {
    byId = Object.fromEntries(DATA.items.map((i) => [i.id, i]));
    catById = Object.fromEntries(DATA.categories.map((c) => [c.id, c]));
    mediaById = Object.fromEntries(DATA.media.map((m) => [m.id, m]));
    buildFonts();
  }
  // „Erscheint auf: nur Fernseher“ wird nie gedruckt; Saisonprodukte nur, wenn sie ausdrücklich ausgewählt sind (z. B. Aktionsflyer)
  const active = (i) => i && i.active !== false && i.show_on !== "tv";
  const seasonal = (i) => (i.seasons || []).some((r) => r && (r.from || r.to));
  const itemsOf = (cat) => DATA.items.filter((i) => i.category === cat && active(i) && !seasonal(i)).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const tr = (o, k) => (S.lang === "en" && o && o[k + "_en"]) || (o && o[k]) || "";
  const missingEn = (o, k) => S.lang === "en" && o && o[k] && !o[k + "_en"];
  function priceAt(it) {
    if (!it) return { p: null, p2: null };
    const e = priceEntryAt(it, S.date);
    return e ? { p: e.price, p2: e.price2 } : { p: it.price, p2: it.price2 };
  }
  const changedAt = (it) => { const t = today(); return (it.price_history || []).some((e) => e.valid_from > t && e.valid_from <= S.date); };
  const fmt = (v) => formatNumber(v, DATA.settings);
  // Preis mit „ab“/„from“, wenn am Produkt „Preis ab“ gesetzt ist
  const fp = (it, v) => v == null || v === "" ? "" : (it && it.price_from ? `<span class="pf">${PRICE_FROM[S.lang] || PRICE_FROM.de}</span> ` : "") + fmt(v);
  const fmtN = (v) => String(+(+v).toFixed(2)).replace(".", ",");
  const fmtDate = (d) => d.split("-").reverse().join(".");
  // Datenfelder in Texten: {stand} = Datum „Preise gültig am“, {heute} = Tag des Drucks
  const MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dateTxt = (iso) => { const [y, m, d] = iso.split("-"); return S.lang === "en" ? `${+d} ${MON_EN[+m - 1]} ${y}` : `${d}.${m}.${y}`; };
  // Öffnungszeiten und Sondertage aus Signage → Einstellungen (wie im Layout-Editor) – ändern sich die Zeiten dort,
  // ändert sich der gedruckte Text automatisch. Englisch, wenn die Vorschau auf English steht.
  const DAYS = { de: ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"], en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] };
  const DSH = { de: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] };
  const ivsOf = (x) => ((x.intervals || []).length ? x.intervals.filter((iv) => iv.open && iv.close) : x.open && x.close ? [{ open: x.open, close: x.close }] : []);
  const joinAnd = (p, and) => (p.length < 3 ? p.join(` ${and} `) : p.slice(0, -1).join(", ") + ` ${and} ` + p.at(-1));
  function hourVars() {
    const set = DATA.settings || {}, L = S.lang === "en" ? "en" : "de", en = L === "en";
    const and = en ? "and" : "und", to = en ? "to" : "bis", closed = en ? "Closed" : "Ruhetag";
    const hours = set.opening_hours || {};
    const sig = [0, 1, 2, 3, 4, 5, 6].map((d) => (hours[d] || hours[String(d)] || []).filter((iv) => iv.open && iv.close));
    const key = (d) => JSON.stringify(sig[d].map((iv) => [iv.open, iv.close]));
    const groups = [];
    for (let d = 0; d < 7; d++) { if (groups.length && key(groups.at(-1).at(-1)) === key(d)) groups.at(-1).push(d); else groups.push([d]); }
    const name = (g, short, amp) => { const n = short ? DSH[L] : DAYS[L]; return g.length === 1 ? n[g[0]] : g.length === 2 ? `${n[g[0]]}${short ? "/" : amp ? " & " : ` ${and} `}${n[g[1]]}` : `${n[g[0]]}${short ? "–" : ` ${to} `}${n[g.at(-1)]}`; };
    const phrase = (ivs) => joinAnd(ivs.map((iv) => `${iv.open} ${to} ${iv.close}`), and);
    const dot = (t) => String(t).replace(":", ".");
    const openG = groups.filter((g) => sig[g[0]].length), shutG = groups.filter((g) => !sig[g[0]].length);
    const manual = String(set.opening_hours_text || "").trim();
    const out = {
      opening_hours: manual || groups.map((g) => `${name(g)}:\n${sig[g[0]].length ? phrase(sig[g[0]]) : closed}`).join("\n"),
      opening_hours_compact: manual || groups.map((g) => `${name(g, true)}: ${sig[g[0]].length ? sig[g[0]].map((iv) => `${iv.open}–${iv.close}`).join(", ") : closed}`).join("\n"),
      // wie auf der Karte üblich: geöffnete Tage zuerst, Ruhetage am Ende
      opening_hours_line: manual || [
        ...openG.map((g) => `${name(g, false, true)} ${joinAnd(sig[g[0]].map((iv) => `${dot(iv.open)} – ${dot(iv.close)}${en ? "" : " Uhr"}`), and)}`),
        ...shutG.map((g) => (en ? `Closed ${name(g, false, true)}` : `${name(g, false, true)} Ruhetag`)),
      ].join("\n"),
      restaurant: set.restaurant_name || "",
    };
    // Sondertage ab heute im Zeitfenster der Einstellungen (nur, wenn einer innerhalb der Vorlaufzeit liegt)
    const lead = Number(set.special_days_lead ?? 7), win = Math.max(lead, Number(set.special_days_window ?? 21));
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const day = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return new Date(y, m - 1, d); };
    const days = (set.special_days || []).map((x) => ({ x, d: day(x.date) })).filter(({ d }) => !isNaN(d) && d >= t0 && (d - t0) / 864e5 <= win).sort((a, b) => a.d - b.d);
    const show = days.some(({ d }) => (d - t0) / 864e5 <= lead);
    const lbl = (d) => `${DSH[L][(d.getDay() + 6) % 7]}, ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
    const hrs = (x) => { const ivs = x.closed ? [] : ivsOf(x); return ivs.length ? (en ? "open " : "geöffnet von ") + phrase(ivs) : en ? "closed" : "geschlossen"; };
    out.special_days = show ? days.map(({ x, d }) => `${lbl(d)} - ${hrs(x)}`).join("\n") : "";
    out.special_days_with_notes = show ? days.map(({ x, d }) => `${lbl(d)} - ${hrs(x)}${x.note ? " - " + x.note : ""}`).join("\n") : "";
    return out;
  }
  const VARS = ["stand", "heute", "opening_hours_line", "opening_hours", "opening_hours_compact", "special_days", "special_days_with_notes", "restaurant"];
  const fillVars = (t) => {
    const str = String(t || "");
    if (!str.includes("{")) return str;
    let hv = null;
    return str.replace(/\{([a-z_]+)\}/g, (m, k) => k === "stand" ? dateTxt(S.date) : k === "heute" ? dateTxt(today()) : VARS.includes(k) ? (hv = hv || hourVars())[k] : m);
  };
  const TX = (o) => fillVars(T(o));
  const VAR_OPTS = [
    ["stand", "Stand (Datum „Preise gültig am“)"], ["heute", "Heute (Tag des Drucks)"],
    ["opening_hours_line", "Öffnungszeiten (eine Zeile je Tagesgruppe)"], ["opening_hours", "Öffnungszeiten (Tage, darunter Zeiten)"],
    ["opening_hours_compact", "Öffnungszeiten (kompakt)"], ["special_days", "Sondertage (Liste)"], ["special_days_with_notes", "Sondertage mit Grund (Liste)"],
    ["restaurant", "Restaurantname"],
  ];
  const VAR_BTNS = `<label class="f"><span>Datenfeld einfügen</span><select data-insvar><option value="">+ Datenfeld einfügen …</option>${VAR_OPTS.map(([k, n]) => `<option value="${k}">${n}  {${k}}</option>`).join("")}</select></label>
    <p class="hint">Datenfelder werden beim Anzeigen und Drucken ersetzt. Öffnungszeiten und Sondertage kommen aus Signage → Einstellungen → Öffnungszeiten und ändern sich dort automatisch mit – auf English in englischer Sprache.</p>`;
  // Datenfeld ans Textende setzen; mehrzeilige Felder (Öffnungszeiten, Sondertage) in eine eigene Zeile
  function insVar(o, k) {
    const v = `{${k}}`, nl = /^(opening|special)/.test(k);
    o.text = o.text || { de: "", en: "" };
    for (const l of ["de", "en"]) if (l === "de" || o.text.en) { const cur = (o.text[l] || "").replace(/\s*$/, ""); o.text[l] = cur ? cur + (nl ? "\n" : " ") + v : v; }
  }
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const T = (o) => !o ? "" : (S.lang === "en" ? (o.en || o.de) : o.de) || "";
  const norm = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const mediaUrl = (m) => m ? `${MEDIA_URL}/${m.optimized || m.original}` : "";
  const thumbUrl = (m) => !m ? "" : m.optimized ? `${MEDIA_URL}/thumbs/${m.optimized.replace(/\.[^.]+$/, "")}.webp` : mediaUrl(m);
  const imgSrc = (id) => mediaUrl(mediaById[id]);

  /* ---------- Schriften, Farben, Textstile ---------- */
  const GENERIC = new Set(["sans-serif", "serif", "monospace", "system-ui"]);
  const ffCss = (ff) => GENERIC.has(ff) ? ff : `'${ff.replace(/'/g, "")}', sans-serif`;
  const wNum = (w) => { const v = String(w || "400").toLowerCase(); return v === "normal" ? "400" : v === "bold" ? "700" : v; };
  let FONTS = [], R = "sans-serif|400|normal", B = "sans-serif|700|normal";
  const WN = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black", 950: "ExtraBlack" };
  function buildFonts() {
    const seen = new Set();
    FONTS = [];
    for (const f of DATA.fonts) {
      const key = `${f.family}|${wNum(f.weight)}|${f.style || "normal"}`;
      if (seen.has(key)) continue;
      seen.add(key);
      FONTS.push([key, `${f.family} ${WN[wNum(f.weight)] || wNum(f.weight)}${f.style === "italic" ? " Italic" : ""}`]);
    }
    FONTS.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
    FONTS.push(["sans-serif|400|normal", "Systemschrift (serifenlos)"], ["sans-serif|700|normal", "Systemschrift fett"], ["serif|400|normal", "Systemschrift mit Serifen"]);
    const fams = new Set(DATA.fonts.map((f) => f.family));
    const base = fams.has("Frutiger LT Std") ? "Frutiger LT Std" : "sans-serif";
    R = `${base}|400|normal`; B = `${base}|700|normal`;
  }
  const ROLES = { ink: ["Text", "#231f20", "#ebe8e1"], green: ["Akzent (Grün)", "#005028", "#97d6ad"], muted: ["Grau", "#5a5657", "#b4bbb6"], gold: ["Gold", "#f4b223", "#f2c35e"], white: ["Weiß", "#ffffff", "#ffffff"] };
  const colorCss = (c, dark) => ROLES[c] ? (c === "white" ? "#fff" : `var(--${c})`) : dark ? `color-mix(in oklab, ${c} 45%, #fff)` : c;
  const colorOf = (c) => ROLES[c] ? (c === "white" ? "#fff" : `var(--${c})`) : c;
  const swatch = (c) => ROLES[c] ? ROLES[c][1] : c;
  const STY = {
    h: ["Kategorie-Überschriften", ".h2"],
    info: ["Kategorie-Infotext", ".h2i"],
    name: ["Gerichte & Weine: Namen", ".dish .n, .wine .n"],
    item: ["Preislisten: Namen", ".pt .nm"],
    desc: ["Beschreibungen", ".dish .d, .pt .ds"],
    price: ["Preise", ".dish .p, .pt .p, .wine .p, .rec .p"],
    unit: ["Größen / Spaltenköpfe", ".pt .hd, .pt .u, .wine .u, .h2 small"],
    origin: ["Wein-Herkunft", ".wine .o"],
    long: ["Wein-Langtext", ".wine .l"],
    note: ["Hinweise & Empfehlungen", ".note, .rec .rt, .h3"],
    tag: ["Tags (neben dem Namen)", ".tag"],
  };
  // Textstile für Textfelder (Titelseite, Rückseite, Kopfbereich): ein Textfeld wählt einen Stil und kann einzelne
  // Werte (Größe, Schrift, Farbe, Laufweite, Zeilenhöhe, Großbuchstaben) selbst überschreiben
  const TXS = {
    tx_title: "Titel", tx_sub: "Untertitel", tx_body: "Fließtext", tx_hours: "Öffnungszeiten", tx_small: "Kleingedrucktes",
  };
  const TX_PROPS = [["fs", "size"], ["font", "font"], ["color", "color"], ["ls", "ls"], ["lh", "lh"], ["upper", "upper"]];
  // Standardwerte wie auf der Titelseite der Speisekarte A4, für andere Formate im Verhältnis der Beschreibungsgröße
  function txStyles(f = 1) {
    const z = (v) => Math.round(v * f * 10) / 10, t = (size, color = "ink", upper = false, ls = 0) => ({ size: z(size), font: R, color, ls, lh: 1.45, upper });
    return { tx_title: t(22, "green", true, 0.04), tx_sub: t(17), tx_body: t(14), tx_hours: t(14), tx_small: t(12) };
  }
  // wirksame Werte eines Textfelds: eigene Werte vor Textstil
  function elStyle(e, d = doc()) {
    const st = e.sty && d && d.styles && d.styles[e.sty];
    const o = {};
    for (const [ek, sk] of TX_PROPS) o[ek] = e[ek] !== undefined && e[ek] !== "" ? e[ek] : st ? st[sk] : undefined;
    o.fs = o.fs || 10; o.font = o.font || R; o.color = o.color || "ink"; o.lh = +o.lh || 1.45;
    return o;
  }
  // Tags: etwas kleiner als der Name, mit Rahmen, kleingeschrieben (wie bisher fest eingestellt)
  const tagSty = (name) => ({ size: Math.round(name.size * 0.65 * 10) / 10, font: R, color: "green", before: 0, after: 0, upper: false, frame: true });
  // fehlende Textstile (z. B. „Tags“ in älteren Dokumenten) aus den Standardwerten ergänzen
  function fillStyles(d) {
    if (!d || !d.styles || d.kind === "settings") return;
    const def = stylesOf(d.preset);
    for (const k of [...Object.keys(STY), ...Object.keys(TXS)]) if (!d.styles[k]) d.styles[k] = k === "tag" ? tagSty(d.styles.name || def.name) : clone(def[k]);
  }
  const st = (size, font, color, before = 0, after = 0, upper = false) => ({ size, font, color, before, after, upper });
  function stylesFor(scale) {
    const s = (v) => Math.round(v * scale * 10) / 10;
    return withTag({
      h: st(s(12.5), B, "green", s(5.5), s(1.4), true), info: st(s(7.8), R, "green", 0, s(1.6)),
      name: st(s(8.6), B, "ink", 0, s(2.4)), item: st(s(8.6), R, "ink", 0, s(1)), desc: st(s(8.4), R, "ink"),
      price: st(s(8.6), R, "ink"), unit: st(s(7.8), R, "muted"), origin: st(s(8.4), R, "ink"), long: st(s(7.8), R, "muted"),
      note: st(s(8), R, "muted", s(3), 0),
    });
  }
  function withTag(o) { o.tag = tagSty(o.name); return o; }

  // Eingebaute Textstile für A4 (abgestimmt an der Speisekarte A4); andere Formate skaliert aus stylesFor
  const A4_STY = () => withTag({
    h: st(21.5, B, "green", 14, 4, true), info: st(11.5, R, "green"),
    name: st(14.5, B, "ink"), item: st(14, R, "ink"), desc: st(13, R, "ink", -1, 0),
    price: st(14.5, R, "ink"), unit: st(13.6, B.replace(/\|normal$/, "|italic"), "green"), origin: st(14, R, "ink"), long: st(11.5, R, "muted"),
    note: st(14, R, "ink"),
  });
  // Schaukasten A0: jede Spalte ist etwa so breit wie eine A4-Seite – daher dieselben Textstile wie A4
  const PRESET_STY = { a4p: A4_STY, a4l2: A4_STY, a0sk: A4_STY, tent: A4_STY };
  const stylesOf = (pk) => { const o = PRESET_STY[pk] ? PRESET_STY[pk]() : stylesFor(PRESETS[pk]?.scale || 1); return Object.assign(o, txStyles(o.desc.size / 13)); };

  /* ---------- Dokumente ---------- */
  const PRESETS = {
    a4p: { n: "A4 hoch", w: 210, h: 297, cols: 1, margin: { t: 17, r: 18, b: 14, l: 20 }, scale: 1 },
    a4l2: { n: "A4 quer, 2 Spalten", w: 297, h: 210, cols: 2, margin: { t: 14, r: 14, b: 12, l: 14 }, scale: .85, rules: true },
    fly3: { n: "Flyer A4 quer, 3 Spalten (Wickelfalz)", w: 297, h: 210, cols: 3, colGap: 16, margin: { t: 10, r: 8, b: 8, l: 8 }, scale: .66, folds: true },
    sk: { n: "Schaukasten A4 quer, 5 Spalten", w: 297, h: 210, cols: 5, colGap: 7, margin: { t: 5, r: 7, b: 4, l: 7 }, scale: .57, rules: true, lh: 1.16 },
    a0sk: { n: "Schaukasten A0 quer, 5 Spalten", w: 1189, h: 841, cols: 5, colGap: 28, margin: { t: 20, r: 28, b: 16, l: 28 }, scale: 1, rules: true },
    a3p: { n: "A3 hoch (Aushang)", w: 297, h: 420, cols: 2, margin: { t: 20, r: 20, b: 18, l: 20 }, scale: 1.2, rules: true },
    a5p: { n: "Tischaufsteller A5 hoch", w: 148, h: 210, cols: 1, margin: { t: 14, r: 12, b: 12, l: 12 }, scale: .85 },
    a6p: { n: "Tischaufsteller A6 hoch", w: 105, h: 148, cols: 1, margin: { t: 10, r: 9, b: 9, l: 9 }, scale: .7 },
    dl: { n: "DL hoch (99 × 210 mm)", w: 99, h: 210, cols: 1, margin: { t: 12, r: 9, b: 10, l: 9 }, scale: .75 },
    tent: { n: "Tischaufsteller-Karten 12 × 10 cm (2 je A4)", w: 210, h: 297, cols: 1, margin: { t: 10, r: 10, b: 10, l: 10 }, scale: 1 },
    own: { n: "Eigenes Format …", w: 200, h: 200, cols: 1, margin: { t: 12, r: 12, b: 12, l: 12 }, scale: .8 },
  };
  const newId = (p) => p + Math.random().toString(36).slice(2, 9);
  const PB = () => ({ t: "break", k: "page" }), CB = () => ({ t: "break", k: "col" });
  const txt = (x, y, w, de, en, o = {}) => ({ k: "text", x, y, w, text: { de, en }, fs: 9.5, font: R, color: "ink", align: "center", ...o });
  function mkDoc(name, pk, blocks) {
    const p = PRESETS[pk];
    return { id: newId("pd_"), name, preset: pk, w: p.w, h: p.h, cols: p.cols, colGap: p.colGap ?? 8, rules: !!p.rules, folds: !!p.folds, lh: p.lh || 1.28, margin: { ...p.margin }, styles: stylesOf(pk), tags: [], blocks };
  }
  // Tischaufsteller: je Seite zwei Karten, als Vorschlag die Fleisch-/Fisch-Tags (sonst Schwein und Rind)
  function tentDoc(name) {
    const st = (DATA.settings && DATA.settings.tag_styles) || {}, used = new Map(usedTags(DATA.items).map((u) => [u.key, u.t]));
    let tags = ["Schwein", "Rind", "Geflügel", "Fisch", "Meeresfrüchte"].filter((t) => used.has(tagKey(t)) || st[tagKey(t)]).map((t) => used.get(tagKey(t)) || t);
    if (!tags.length) tags = ["Schwein", "Rind"];
    const blocks = [];
    tags.forEach((t, i) => { if (i && i % 2 === 0) blocks.push(PB()); blocks.push({ t: "tent", ttag: t }); });
    const d = mkDoc(name, "tent", blocks);
    numberIds(d);
    return d;
  }
  function numberIds(d) { d.blocks.forEach((b) => { b.id = b.id || newId("b"); (b.els || []).forEach((e) => { e.id = e.id || newId("e"); }); }); }
  const r5 = (v) => Math.round(v * 2) / 2;
  const firstLogo = () => (DATA.media.find((m) => m.kind === "logo") || {}).id || "";
  // Startdokument: Titelseite + alle Kategorien (Speisen mit Beschreibung, Getränke als Preisliste)
  function defaultDoc(name = "Speisekarte", pk = "a4p") {
    if (pk === "tent") return tentDoc(name);
    const p = PRESETS[pk];
    const cats = DATA.categories.slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).filter((c) => itemsOf(c.id).length);
    const blocks = [{ t: "free", name: "Titelseite", els: [
      { k: "img", src: firstLogo(), x: r5(p.w * 0.25), y: r5(p.h * 0.1), w: r5(p.w * 0.5) },
      txt(r5(p.w * 0.1), r5(p.h * 0.4), r5(p.w * 0.8), "Speisekarte", "Menu", { fs: 16, color: "green", upper: true, font: B, ls: 0.04 }),
    ] }, PB()];
    let type = null;
    for (const c of cats) {
      if (type && c.type !== type) blocks.push(PB());
      type = c.type;
      blocks.push({ t: c.type === "drink" ? "list" : "dishes", cat: c.id });
    }
    const d = mkDoc(name, pk, blocks);
    numberIds(d);
    return d;
  }
  const doc = () => DOCS[S.doc];
  // Standardeinstellungen des Editors (Vorlagen für neue Blöcke) – als eigener Eintrag in print_docs gespeichert
  const SID = "pd__settings";
  let SET = { id: SID, kind: "settings", templates: {} };
  const TPL_TYPES = ["dishes", "list", "wine", "hl", "rec", "note", "head"];
  // Darstellungs-Optionen eines Blocks (gleich für Seitenleiste, Vorlagen und Format übertragen).
  // num = Zahl (leer = Standard), str = Auswahl/Text (leer = Standard), bool = Standard aus, on = Standard an
  const OPTS = {
    box: { "*": "num" }, im: { "*": "num" }, desc: "str", flow: "str", sub: "str", subPos: "str", bold: "bool", tagx: "list", tpos: "str", bottom: "bool", half: "str",
    dpos: "str", ds: { size: "num", indent: "num", top: "num", lh: "num", color: "str", bold: "bool", italic: "bool", upper: "bool" },
    sg: "num", sl: "num", hdB: "num", hdA: "num", hc: "str",
    vl: { on: "on", mode: "str", color: "str", w: "num", style: "str", from: "str", ot: "num", ub: "num", dx: "num" },
    mg: "on", ca: "on", cwMin: "num", cwMax: "num", cg: "num", sp: "num", dwrap: "on",
    rh: "num", bg: "str", ac: "str", side: "str", iw: "num", fs: "num", fsC: "num", fsD: "num", fsP: "num", noCat: "bool", gap: "num",
    tsty: "str", tfs: "num", tfont: "str", tcol: "str",
  };
  const TPL_KEYS = Object.keys(OPTS);
  // Beim Überschreiben (Auf Standard, Vorlage auf alle, Format übertragen) bleibt die Breite immer, wie sie ist –
  // halbe Spalten sind immer Absicht (Seitenaufteilung). Für neu eingefügte Blöcke gilt die Vorlage.
  const TPL_KEEP = ["half"], TPL_OVR = TPL_KEYS.filter((k) => !TPL_KEEP.includes(k));
  // Eingebaute Block-Vorlagen (gelten, solange keine eigene gespeichert ist; abgestimmt auf A4)
  const DEF_TPL = {
    dishes: { im: { g: 4.5 } },
    list: { im: { g: 1 }, ds: { indent: 3, size: 12, top: 0, color: "muted", italic: true }, dpos: "inline", sg: 5, vl: { w: 1 } },
    wine: { im: { g: 5 }, flow: "full" },
    hl: { gap: 8.5, iw: 58 },
    rec: { box: { mt: 5 } },
    note: { box: { mt: 5 }, bottom: true },
  };
  const optType = (path) => path.split(".").reduce((t, k) => (t && typeof t === "object" ? t[k] || t["*"] : undefined), OPTS);
  // Wert setzen; undefined = Eintrag entfernen, leere Unterobjekte (ds, vl, box, im) verschwinden mit
  function setOpt(obj, path, v) {
    const ks = path.split("."), last = ks.pop(), chain = [];
    let o = obj;
    for (const k of ks) { o[k] = { ...(o[k] || {}) }; chain.push([o, k]); o = o[k]; }
    if (v === undefined) delete o[last]; else o[last] = v;
    for (const [par, k] of chain.reverse()) if (!Object.keys(par[k]).length) delete par[k];
  }
  // Eingabefeld -> gespeicherter Wert (null = ungültige Eingabe, nichts ändern)
  function optVal(type, inp) {
    if (type === "bool") return inp.checked || undefined;
    if (type === "on") return inp.checked ? undefined : false;
    const raw = inp.value.trim();
    if (type === "num") { const r = raw.replace(",", "."); return r === "" ? undefined : isNaN(+r) ? null : +r; }
    return raw === "" ? undefined : raw;
  }
  // Liste (z. B. ausgeblendete Tags): ein Häkchen je Wert (value)
  function listVal(obj, path, inp) {
    const cur = new Set(path.split(".").reduce((o, k) => (o || {})[k], obj) || []);
    if (inp.checked) cur.add(inp.value); else cur.delete(inp.value);
    return cur.size ? [...cur] : undefined;
  }
  // Tags dieses Blocks ausblenden (nur im Dokument freigegebene)
  function tagxFields(o, sc) {
    const dt = doc().tags || [], ex = new Set((o.tagx || []).map(tagKey));
    if (!dt.length) return `<p class="hint">Tags (z. B. scharf, vegan): unter „Dokument → Tags“ freigeben.</p>`;
    return `<label class="f"><span>Position der Tags</span>${oSel(sc, "tpos", [["", "Wie im Dokument"], ["inline", "Direkt nach dem Namen"], ["right", "Rechtsbündig"]], o.tpos)}</label>
      <div class="f"><span>Tags in diesem Block ausblenden</span><div class="btns" style="margin:2px 0 4px">${dt.map((k) =>
      `<label class="chk" style="margin:0"><input type="checkbox" ${oAttr(sc, "tagx")} value="${esc(k)}"${ex.has(k) ? " checked" : ""}>${esc(k)}</label>`).join("")}</div></div>`;
  }
  // Felder mit data-o="scope:pfad" (bzw. data-ocol für die Farbwähler) an scopes[scope] binden.
  // after(neuZeichnen): neu zeichnen nach Auswahlfeldern und Farbwahl (abhängige Felder), sonst nur Vorschau
  function bindOpts(root, scopes, after) {
    root.querySelectorAll("[data-o]").forEach((inp) => {
      const [sc, path] = inp.dataset.o.split(":"), type = optType(path), re = inp.tagName === "SELECT";
      inp.addEventListener(re || inp.type === "checkbox" ? "change" : "input", () => {
        let v = type === "list" ? listVal(scopes[sc], path, inp) : optVal(type, inp);
        if (v === null) return;
        if (typeof v === "number" && inp.min !== "" && v < +inp.min) { v = +inp.min; inp.value = v; }
        if (sc === "d" && path.startsWith("box.") && v === 0) v = undefined; // Dokument-Standard 0 = kein Eintrag
        setOpt(scopes[sc], path, v);
        after(re);
      });
    });
    root.querySelectorAll("[data-ocol]").forEach((inp) => inp.addEventListener("change", () => {
      const [sc, path] = inp.dataset.ocol.split(":");
      setOpt(scopes[sc], path, inp.value);
      after(true);
    }));
  }
  const oAttr = (sc, k) => `data-o="${sc}:${k}"`;
  const oSel = (sc, k, opts, v) => `<select ${oAttr(sc, k)}>${opts.map(([o, l]) => `<option value="${o}"${(v ?? "") === o ? " selected" : ""}>${l}</option>`).join("")}</select>`;
  const oChk = (sc, k, label, on) => `<label class="chk"><input type="checkbox" ${oAttr(sc, k)}${on ? " checked" : ""}>${label}</label>`;
  const HALF = [["", "Volle Breite"], ["L", "Halbe Breite – linke Spalte"], ["R", "Halbe Breite – rechte Spalte"]];
  // Beschreibung in Preislisten (Block und Vorlage)
  function dsFields(o, sc) {
    const s = o.ds || {}, cv = s.color || "", custom = cv && !ROLES[cv], ph = doc().styles.desc;
    const nf = (k, l, st, p, mn) => `<label class="f"><span>${l}</span><input type="number" step="${st}"${mn != null ? ` min="${mn}"` : ""} ${oAttr(sc, "ds." + k)} value="${s[k] ?? ""}" placeholder="${p}"></label>`;
    return `<h4>Beschreibung</h4><label class="f"><span>Position</span>${oSel(sc, "dpos", [["", "Unter dem Produktnamen"], ["inline", "Neben dem Produktnamen"]], o.dpos)}</label>
      ${o.dpos === "inline" ? oChk(sc, "dwrap", "Passt sie nicht in die Zeile: unter den Namen setzen", o.dwrap !== false) : ""}
      <div class="f2">${nf("size", "Größe (pt)", 0.1, ph.size, 0)}${nf("indent", "Einzug links (mm)", 0.1, 0)}</div>
      <div class="f2">${nf("top", "Abstand zum Namen (mm)", 0.1, 0)}${nf("lh", "Zeilenhöhe", 0.05, "wie Dokument", 0.8)}</div>
      <div class="f"><span>Farbe</span><div class="colrow"><select ${oAttr(sc, "ds.color")}><option value="">Wie Textstil „Beschreibungen“</option>${Object.entries(ROLES).map(([r, [n]]) => `<option value="${r}"${r === cv ? " selected" : ""}>${n}</option>`).join("")}${custom ? `<option value="${esc(cv)}" selected>Eigene: ${esc(cv)}</option>` : ""}</select><input type="color" data-ocol="${sc}:ds.color" value="${swatch(cv || ph.color)}" title="Eigene Farbe wählen"></div></div>
      <div class="btns" style="margin:4px 0 8px">${[["bold", "Fett"], ["italic", "Kursiv"], ["upper", "Großbuchstaben"]].map(([k, l]) => `<label class="chk" style="margin:0"><input type="checkbox" ${oAttr(sc, "ds." + k)}${s[k] ? " checked" : ""}>${l}</label>`).join("")}</div>`;
  }
  // Block-Vorlagen je Format: A4 hoch und quer teilen sich einen Satz (SET.templates, wie bisher),
  // jedes andere Format hat einen eigenen (SET.fmtTpl[preset]). Eingebauter Standard: A4-Werte, umgerechnet.
  const fmtGroup = (pk) => !pk || pk === "a4p" || pk === "a4l2" || !PRESETS[pk] ? "a4" : pk;
  const fmtName = (g) => g === "a4" ? "A4 (hoch und quer)" : PRESETS[g].n;
  const curFmt = () => fmtGroup(doc()?.preset);
  const tplStored = (g) => (g === "a4" ? SET.templates : (SET.fmtTpl || {})[g]) || {};
  const SCALE_K = new Set(["im", "box", "size", "indent", "top", "sg", "gap", "rh"]);
  function scaleTpl(o, f, scale = false) {
    if (typeof o === "number") return scale ? Math.round(o * f * 10) / 10 : o;
    if (!o || typeof o !== "object" || Array.isArray(o)) return clone(o);
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, scaleTpl(v, f, scale || SCALE_K.has(k))]));
  }
  const defTpl = (t, g = curFmt()) => DEF_TPL[t] && (g === "a4" ? clone(DEF_TPL[t]) : scaleTpl(DEF_TPL[t], tplFactor(g)));
  // Verhältnis der Textgrößen dieses Formats zu A4 (Beschreibung des Format-Textstils zu A4 13 pt)
  const tplFactor = (g) => stylesOf(g).desc.size / A4_STY().desc.size;
  const tplOf = (t, g = curFmt()) => tplStored(g)[t] || defTpl(t, g) || {};
  function setTplSet(g, tpls) {
    if (g === "a4") SET.templates = tpls;
    else { SET.fmtTpl = { ...(SET.fmtTpl || {}), [g]: tpls }; if (!Object.keys(tpls).length) delete SET.fmtTpl[g]; }
  }
  // Vorlage auf einen (neuen) Block anwenden; Inhalt (Kategorie, Produkte, Text) bleibt
  function applyTpl(b, resetFirst) {
    const tp = tplOf(b.t);
    if (resetFirst) for (const k of TPL_OVR) delete b[k];
    for (const k of resetFirst ? TPL_OVR : TPL_KEYS) if (tp[k] !== undefined && tp[k] !== "" && !(k === "box" && !Object.keys(tp.box || {}).length)) b[k] = clone(tp[k]);
    return b;
  }

  // ----- Speichern: Bedienzustand lokal, Dokumente in Home Assistant (verzögert)
  const saveUi = () => { if (RO) { try { localStorage.setItem(RO_KEY, JSON.stringify({ lang: S.lang, mode: S.mode })); } catch (e) { /* ignore */ } return; } try {
    localStorage.setItem("signage-print-ui", JSON.stringify({ lang: S.lang, date: S.date, keepDate: S.keepDate, mode: S.mode, zoom: S.zoom, doc: S.doc, tab: S.tab, guides: S.guides, hf: S.hf || "" }));
  } catch (e) { /* ignore */ } };
  const pending = new Set();
  // Oberste Felder, die der Server je Dokument kennt: Der Server führt beim Speichern nur mitgeschickte Felder
  // zusammen – ein lokal gelöschtes Feld (z. B. tagPos „Direkt nach dem Namen“) muss daher als null mitgehen,
  // sonst kommt beim nächsten Öffnen der alte Wert zurück.
  const SRV_KEYS = {};
  const srvKeys = (o) => { SRV_KEYS[o.id] = new Set(Object.keys(o)); };
  function payload(o) {
    const p = { ...o };
    for (const k of SRV_KEYS[o.id] || []) if (!(k in p) || p[k] === undefined) p[k] = null;
    return p;
  }
  // null-Felder (gelöschte Werte) beim Laden entfernen, damit Standardwerte wieder greifen
  const dropNulls = (o) => { for (const k of Object.keys(o)) if (o[k] === null) delete o[k]; return o; };
  let saveTimer = null, saveState = "ok";
  function saveSettings() { if (RO) return; pending.add(SID); setStatus("dirty"); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 700); }
  function save() {
    saveUi();
    if (RO || !S.doc) return;
    pending.add(S.doc);
    setStatus("dirty");
    hist(); clearTimeout(histTimer); histTimer = setTimeout(checkpoint, 400); undoBtns();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 700);
  }
  async function flush() {
    clearTimeout(saveTimer);
    if (RO) { pending.clear(); return; }
    const ids = [...pending].filter((id) => DOCS[id] || id === SID);
    pending.clear();
    if (!ids.length) { setStatus("ok"); return; }
    setStatus("saving");
    try {
      const objs = ids.map((id) => (id === SID ? SET : DOCS[id]));
      await ws({ type: "restaurant_signage/upsert", collection: "print_docs", items: objs.map(payload) });
      for (const o of objs) for (const k of Object.keys(o)) (SRV_KEYS[o.id] || (SRV_KEYS[o.id] = new Set())).add(k);
      setStatus(pending.size ? "dirty" : "ok");
    } catch (e) {
      ids.forEach((id) => pending.add(id));
      setStatus("error", e.message);
    }
  }
  // ----- Rückgängig / Wiederholen: Schnappschüsse je Dokument, nachdem eine Änderung zur Ruhe gekommen ist
  const HIST = {};
  let histTimer = null, dragging = false;
  const hist = (id = S.doc) => HIST[id] || (HIST[id] = { u: [JSON.stringify(DOCS[id])], r: [] });
  function checkpoint() {
    clearTimeout(histTimer); histTimer = null;
    if (dragging) { histTimer = setTimeout(checkpoint, 400); return; }
    if (!S.doc || !DOCS[S.doc]) return;
    const H = hist(), cur = JSON.stringify(doc());
    if (H.u[H.u.length - 1] !== cur) { H.u.push(cur); if (H.u.length > 200) H.u.shift(); H.r.length = 0; }
    undoBtns();
  }
  function undoBtns() {
    const H = S.doc && DOCS[S.doc] ? hist() : { u: [], r: [] };
    const u = document.getElementById("undoBtn"), r = document.getElementById("redoBtn");
    if (u) u.disabled = H.u.length < 2 && !histTimer;
    if (r) r.disabled = !H.r.length;
  }
  function stepHist(dir) {
    if (histTimer) checkpoint();
    const H = hist();
    if (dir < 0) { if (H.u.length < 2) return; H.r.push(H.u.pop()); }
    else { if (!H.r.length) return; H.u.push(H.r.pop()); }
    DOCS[S.doc] = JSON.parse(H.u[H.u.length - 1]);
    const d = doc();
    if (S.sel && !d.blocks.some((b) => b.id === S.sel)) S.sel = S.el = null;
    if (S.el && !d.blocks.some((b) => (b.els || []).some((x) => x.id === S.el))) S.el = null;
    render();
    clearTimeout(histTimer); histTimer = null; undoBtns();
  }

  function setStatus(s, msg) {
    saveState = s;
    const el = document.getElementById("status");
    if (!el) return;
    const live = liveOk ? `<span class="status live" title="Produkte, Kategorien und Preise werden automatisch aktualisiert"><svg class="i s"><use href="#i-sync"/></svg>Live</span>` : "";
    const txt = { ok: "Gespeichert", dirty: "Ungespeichert …", saving: "Speichert …", error: "Fehler beim Speichern" }[s];
    el.innerHTML = `${live}<span title="${esc(msg || "")}" style="${s === "error" ? "color:var(--ui-err)" : ""}">${txt}</span>`;
  }
  window.addEventListener("beforeunload", (e) => { if (pending.size || saveState === "saving") { flush(); e.preventDefault(); e.returnValue = ""; } });

  const TYPES = {
    free: { n: "Freie Fläche (Logo, Texte, Bilder)", i: "i-cover" },
    header: { n: "Kopfbereich über alle Spalten", i: "i-headr" },
    dishes: { n: "Gerichte mit Beschreibung", i: "i-dish" },
    list: { n: "Preisliste (Größen automatisch)", i: "i-list" },
    wine: { n: "Wein mit Herkunft & Langtext", i: "i-wine" },
    rec: { n: "Empfehlung mit Produktpreis", i: "i-star" },
    hl: { n: "Highlight mit Produktfoto", i: "i-spot" },
    lay: { n: "Signage-Layout (Druck-Layout)", i: "i-lay" },
    note: { n: "Hinweistext", i: "i-note" },
    tent: { n: "Tischaufsteller-Karte (gefaltet)", i: "i-tent" },
    head: { n: "Zwischenüberschrift", i: "i-head" },
    break: { n: "Umbruch", i: "i-break" },
  };
  const LISTS = ["dishes", "list", "wine"];

  /* ---------- Blöcke ---------- */
  // Hinweise, Empfehlungen, Zwischenüberschriften: anderer Textstil (z. B. wie Gerichtenamen) und eigene Werte
  const TXT_T = ["rec", "note", "head"];
  function txtCss(b) {
    if (!b.tsty && !b.tfs && !b.tfont && !b.tcol) return "";
    const st = (b.tsty && doc().styles[b.tsty]) || {};
    const size = b.tfs || st.size, font = b.tfont || st.font, color = b.tcol || st.color;
    let css = "";
    if (font) { const [ff, fw, fst] = font.split("|"); css += `font-family:${ffCss(ff)};font-weight:${fw};font-style:${fst};`; }
    if (size) css += `font-size:${size}pt;`;
    if (color) css += `color:${colorOf(color)};`;
    if (b.tsty) css += `text-transform:${st.upper ? "uppercase" : "none"};letter-spacing:${st.ls || 0}em;`;
    return ` style="${css}"`;
  }
  function blockItems(b) {
    if (b.t === "hl" || b.t === "lay") return (b.ids || []).map((id) => byId[id]).filter((i) => i && active(i));
    let list = b.ids ? b.ids.map((id) => id === "|" ? { gap: true } : byId[id]).filter((i) => i && (i.gap || active(i))) : itemsOf(b.cat);
    if (b.range) list = list.slice(b.range[0] || 0, b.range[1] ?? 9999);
    return list.filter((i) => i.gap || !(b.exclude || []).includes(i.id));
  }
  // Zustand eines Blocks: gezeigt/möglich, abgewählt (orange), gelöscht/fehlend (rot)
  function blockHealth(b) {
    const out = { shown: 0, total: 0, off: [], gone: [], state: "ok" };
    if (b.t === "rec") {
      if (!b.item) return null;
      const it = byId[b.item];
      out.total = 1; out.shown = active(it) ? 1 : 0;
      if (!it) out.gone.push("Produkt " + b.item + " (gelöscht)"); else if (!active(it)) out.off.push(it.name + (it.show_on === "tv" ? " (nur Fernseher)" : " (inaktiv)"));
    } else if (LISTS.includes(b.t) || b.t === "hl" || b.t === "lay") {
      if (b.t === "lay" && b.lay && !layById(b.lay)) out.gone.push("Druck-Layout gelöscht");
      out.shown = blockItems(b).filter((i) => !i.gap).length;
      if (b.ids) {
        const refs = b.ids.filter((id) => id !== "|");
        out.total = refs.length;
        for (const id of refs) { const it = byId[id]; if (!it) out.gone.push(`Produkt ${id} (gelöscht)`); else if (!active(it)) out.off.push(it.name + (it.show_on === "tv" ? " (nur Fernseher)" : " (inaktiv)")); }
        for (const id of b.exclude || []) if (byId[id] && refs.includes(id) && active(byId[id])) out.off.push(byId[id].name + " (abgewählt)");
      } else {
        if (b.cat && !catById[b.cat]) out.gone.push("Kategorie gelöscht");
        let base = itemsOf(b.cat);
        if (b.range) base = base.slice(b.range[0] || 0, b.range[1] ?? 9999);
        out.total = base.length;
        for (const it of base) if ((b.exclude || []).includes(it.id)) out.off.push(it.name + " (abgewählt)");
      }
    } else return null;
    out.state = out.gone.length ? "err" : out.off.length || out.shown < out.total ? "warn" : "ok";
    return out;
  }
  // alle Probleme eines Dokuments (für Import-Hinweis)
  function docProblems(d) {
    return d.blocks.map((b) => [b, blockHealth(b)]).filter(([, x]) => x && x.state === "err");
  }
  function commonUnit(b) {
    const its = blockItems(b).filter((i) => !i.gap);
    const u = its.map((i) => i.price2 == null ? tr(i, "price_label") : null);
    return u.length && u.every((x) => x && x === u[0]) ? u[0] : null;
  }
  // Kopfzeile: [Titel-HTML, Infotext]; kurze Zusätze (Antipaste, ca. 300 g) bleiben in der Zeile, längere Infotexte kommen darunter
  function catHead(b) {
    if (b.title && (b.title.de || b.title.en)) return [esc(T(b.title)), ""];
    const c = catById[b.cat];
    if (!c) return ["", ""];
    let sub = tr(c, "subtitle");
    const unit = commonUnit(b);
    if (b.sub === "no" || (b.sub !== "yes" && unit && norm(unit) === norm(sub))) sub = "";
    if (!sub) return [esc(tr(c, "name")), ""];
    if (sub.length > 18 || b.subPos === "below") return [esc(tr(c, "name")), esc(sub)];
    return [/\d/.test(sub) ? `${esc(tr(c, "name"))}<small>${esc(sub)}</small>` : `${esc(tr(c, "name"))} – ${esc(sub)}`, ""];
  }
  function itemName(b, it) {
    let n = tr(it, "name");
    if (b.strip) n = n.replace(new RegExp("^" + b.strip.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+", "i"), "");
    return n;
  }
  // ----- Tags (Kennzeichnungen neben dem Namen): im Dokument freigegeben (d.tags), im Block ausblendbar (b.tagx)
  const docTags = () => new Set((doc().tags || []).map(tagKey));
  const tagLabels = (t) => [t, tagStyle(DATA.settings, t).en || ""].filter(Boolean).map((x) => x.toLowerCase());
  const tagText = (t) => (S.lang === "en" && tagStyle(DATA.settings, t).en) || t;
  // Tags, die neben dem Namen stehen: freigegeben, nicht ausgeblendet und nicht schon im Namen enthalten
  function shownTags(b, it) {
    const allow = docTags(), ex = new Set((b.tagx || []).map(tagKey)), nm = tr(it, "name").toLowerCase(), seen = new Set();
    return tagList(it.tags).filter((t) => {
      const k = tagKey(t);
      if (seen.has(k) || !allow.has(k) || ex.has(k) || tagLabels(t).some((l) => nm.includes(l))) return false;
      seen.add(k); return true;
    });
  }
  // Position der Tags: Block (tpos) > Dokument (tagPos); "right" = rechtsbündig in der Namensspalte
  const tagRight = (b) => (b.tpos || doc().tagPos) === "right";
  function tagsHtml(b, it) {
    const h = shownTags(b, it).map((t) => {
      const st = tagStyle(DATA.settings, t);
      return `<span class="tag"${st.color ? ` style="color:${esc(st.color)}"` : ""}>${doc().tagIcons ? tagIconSvg(st) : ""}${esc(tagText(t))}</span>`;
    }).join("");
    return h && tagRight(b) ? `<span class="tgs">${h}</span>` : h;
  }
  // Name mit Tags: rechtsbündig stehen sie vorne (float), damit sie in der ersten Zeile rechts landen
  const nameTags = (b, it) => { const t = tagsHtml(b, it); return tagRight(b) ? t + esc(itemName(b, it)) : esc(itemName(b, it)) + t; };
  // Beschreibung, die nur einen freigegebenen Tag wiederholt (z. B. „Alkoholfrei“), entfällt
  function descOf(b, it) {
    if (b.desc === "no") return "";
    const d = tr(it, "description"), allow = docTags();
    return d && tagList(it.tags).some((t) => allow.has(tagKey(t)) && tagLabels(t).includes(d.trim().toLowerCase())) ? "" : d;
  }
  // Beschreibung in Preislisten: eigene Schrift je Block (leer = Textstil „Beschreibungen“)
  function dsStyle(b) {
    const o = b.ds || {}, st0 = [];
    if (o.size) st0.push(`font-size:${o.size}pt`);
    if (o.color) st0.push(`color:${colorOf(o.color)}`);
    if (o.bold) st0.push("font-weight:700");
    if (o.italic) st0.push("font-style:italic");
    if (o.indent != null && o.indent !== "") st0.push(`margin-left:${o.indent}mm`);
    if (o.top != null && o.top !== "" && b.dpos !== "inline") st0.push(`margin-top:${o.top}mm`);
    if (o.lh) st0.push(`line-height:${o.lh}`);
    if (o.upper) st0.push("text-transform:uppercase");
    return st0.length ? ` style="${st0.join(";")}"` : "";
  }
  function nameCell(b, it) {
    const tag = tagsHtml(b, it), d = descOf(b, it);
    const o = b.ds || {}, dw = b.dpos === "inline" && b.dwrap !== false
      ? ` data-dw="1" data-bi="${o.indent != null && o.indent !== "" ? +o.indent : 0}" data-bt="${o.top != null && o.top !== "" ? +o.top : ""}"` : "";
    return `<span class="nm${b.bold ? " b" : ""}">${tagRight(b) ? tag + esc(itemName(b, it)) : esc(itemName(b, it)) + tag}${d ? `<span class="ds${b.dpos === "inline" ? "" : " bl"}"${dw}${dsStyle(b)}>${esc(d)}</span>` : ""}</span>`;
  }
  // Spaltenlinien der Preisliste: Standard an, nur zwischen Preisspalten, Akzentfarbe, 0,4 pt, vom Spaltenkopf bis zur letzten Zeile
  const VL0 = { on: true, mode: "prices", color: "green", w: 0.4, style: "solid", from: "head", ot: 0, ub: 0 };
  const HC0 = "green"; // Standardfarbe der Spaltenköpfe
  const vlOf = (b) => ({ ...VL0, ...Object.fromEntries(Object.entries(b.vl || {}).filter(([, v]) => v !== "" && v != null)) });
  // Felder „Tabellen & Spaltenlinien“ (sc = "b" Block, "t" Vorlage)
  function ptFields(o, sc) {
    const attr = (k) => oAttr(sc, k);
    const v = vlOf(o), raw = o.vl || {}, cv = raw.color || "", custom = cv && !ROLES[cv], st = doc().styles.unit;
    const hc = o.hc || "", hcCustom = hc && hc !== "style" && !ROLES[hc];
    const n = (k, val, ph, step = 0.1, min) => `<input type="number" step="${step}"${min != null ? ` min="${min}"` : ""} ${attr(k)} value="${val ?? ""}" placeholder="${ph}">`;
    return `<h4>Tabellen & Spaltenköpfe</h4>
      <p class="hint" style="margin-top:0">Eine Tabelle = Gruppe mit eigenen Spaltenköpfen (z. B. 0,33 l | 0,5 l). Abstände in mm, leer = automatisch.</p>
      <label class="chk"><input type="checkbox" ${attr("mg")}${o.mg !== false ? " checked" : ""}>Einzelgrößen in passende Spalte einordnen</label>
      <p class="hint" style="margin-top:-6px">Produkte mit nur 0,3 l oder nur 0,5 l kommen in die Tabelle „0,3 l | 0,5 l“; andere Größen stehen separat darunter.</p>
      <label class="chk"><input type="checkbox" ${attr("ca")}${o.ca !== false ? " checked" : ""}>Spaltenbreiten aller Tabellen angleichen</label>
      <div class="f2"><label class="f"><span>Spaltenbreite min (mm)</span>${n("cwMin", o.cwMin, "auto", 0.1, 0)}</label><label class="f"><span>Spaltenbreite max (mm)</span>${n("cwMax", o.cwMax, "auto", 0.1, 0)}</label></div>
      <div class="f2"><label class="f"><span>Spaltenabstand (mm)</span>${n("cg", o.cg, 4, 0.1, 0)}</label><label class="f"><span>Zwischenspalte Preise (pt)</span>${n("sp", o.sp, 10, 0.5, 0)}</label></div>
      <p class="hint" style="margin-top:-4px">Zwischenspalte: zusätzliche leere Spalte zwischen den zwei Preisen bzw. Größe und Preis (0 = keine); die Linie steht in ihrer Mitte.</p>
      <div class="f2"><label class="f"><span>Zwischen Tabellen (mm)</span>${n("sg", o.sg, "automatisch")}</label><label class="f"><span>Nach der letzten (mm)</span>${n("sl", o.sl, "automatisch")}</label></div>
      <p class="hint" style="margin-top:-4px">Gemessen von der letzten Produktzeile bis zur nächsten Tabelle bzw. zum nächsten Inhalt.</p>
      <div class="f2"><label class="f"><span>Köpfe: vor (mm)</span>${n("hdB", o.hdB, st.before || 0)}</label><label class="f"><span>Köpfe: nach (mm)</span>${n("hdA", o.hdA, st.after || 0)}</label></div>
      <div class="f"><span>Farbe Spaltenköpfe</span><div class="colrow"><select ${attr("hc")}><option value="">Akzent (Standard)</option><option value="style"${hc === "style" ? " selected" : ""}>Wie Textstil</option>${Object.entries(ROLES).filter(([r]) => r !== HC0).map(([r, [nm]]) => `<option value="${r}"${r === hc ? " selected" : ""}>${nm}</option>`).join("")}${hcCustom ? `<option value="${esc(hc)}" selected>Eigene: ${esc(hc)}</option>` : ""}</select><input type="color" data-ocol="${sc}:hc" value="${swatch(hc && hc !== "style" ? hc : HC0)}" title="Eigene Farbe wählen"></div></div>
      <h4>Linien zwischen den Spalten</h4>
      <label class="chk"><input type="checkbox" ${attr("vl.on")}${v.on ? " checked" : ""}>Linie anzeigen</label>
      <label class="f"><span>Wo</span><select ${attr("vl.mode")}><option value="prices"${v.mode !== "all" ? " selected" : ""}>Nur zwischen Preisspalten (zwei Größen)</option><option value="all"${v.mode === "all" ? " selected" : ""}>Zwischen allen Spalten</option></select></label>
      <div class="f2"><label class="f"><span>Dicke (pt)</span>${n("vl.w", raw.w, VL0.w, 0.05, 0)}</label><label class="f"><span>Art</span><select ${attr("vl.style")}>${[["solid", "Durchgezogen"], ["dashed", "Gestrichelt"], ["dotted", "Gepunktet"]].map(([k, l]) => `<option value="${k}"${v.style === k ? " selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <label class="f"><span>Länge ab</span><select ${attr("vl.from")}><option value="head"${v.from !== "items" ? " selected" : ""}>Spaltenkopf</option><option value="items"${v.from === "items" ? " selected" : ""}>Erster Produktzeile (ohne Köpfe)</option></select></label>
      <label class="f"><span>Versatz horizontal +/− (mm)</span>${n("vl.dx", raw.dx, 0)}</label>
      <div class="f2"><label class="f"><span>Länge oben +/− (mm)</span>${n("vl.ot", raw.ot, 0)}</label><label class="f"><span>Länge unten +/− (mm)</span>${n("vl.ub", raw.ub, 0)}</label></div>
      <p class="hint" style="margin-top:-4px">Positiv verlängert, negativ kürzt die Linie.</p>
      <div class="f"><span>Farbe</span><div class="colrow"><select ${attr("vl.color")}><option value="">Akzent (Standard)</option>${Object.entries(ROLES).filter(([r]) => r !== VL0.color).map(([r, [nm]]) => `<option value="${r}"${r === cv ? " selected" : ""}>${nm}</option>`).join("")}${custom ? `<option value="${esc(cv)}" selected>Eigene: ${esc(cv)}</option>` : ""}</select><input type="color" data-ocol="${sc}:vl.color" value="${swatch(v.color)}" title="Eigene Farbe wählen"></div></div>`;
  }
  // Größe vergleichbar machen: Groß/klein egal, Leerzeichen egal, Komma = Punkt, "0,30" = "0,3", Liter/Ltr = l
  const normU = (l) => String(l || "").toLowerCase().replace(/\s+/g, "").replace(/,/g, ".")
    .replace(/^(\d+)\.(\d*?)0+(?=\D|$)/, (m, a, c) => c ? `${a}.${c}` : a).replace(/(liter|ltr\.?)$/, "l");
  function priceTable(b, its) {
    const segs = [[]];
    its.forEach((i) => i.gap ? segs.push([]) : segs[segs.length - 1].push(i));
    const parts = [];
    const vl = vlOf(b), num0 = (v) => v !== undefined && v !== null && v !== "" && !isNaN(+v), merge = b.mg !== false;
    const cwAttr = b.ca !== false || num0(b.cwMin) || num0(b.cwMax) ? ` data-cw="${esc(b.id || "")}" data-ca="${b.ca !== false ? 1 : 0}" data-mn="${num0(b.cwMin) ? +b.cwMin : ""}" data-mx="${num0(b.cwMax) ? +b.cwMax : ""}"` : "";
    // one section ("Bereich"): cols = grid columns, pb = boundary index between two price columns (0 = none)
    const sect = (cols, inner, pb, sp) => parts.push({ cols, inner, pb, sp });
    // Zwischenspalte zwischen den Preisspalten (bzw. Größe und Preis), Breite in pt, 0 = keine
    const spW = num0(b.sp) ? Math.max(0, +b.sp) : 10, SP = spW ? `<span class="sp"></span>` : "", c3 = spW ? `1fr auto ${spW}pt auto` : "1fr auto auto";
    let out = "";
    for (const seg of segs) {
      // Tabellen mit zwei Größen (Spaltenköpfe), Größen tolerant verglichen ("0,3l" = "0,3 L" = "0,30 l")
      const two = new Map(), rest = [];
      for (const it of seg) {
        const l1 = tr(it, "price_label"), l2 = it.price2 != null ? tr(it, "price2_label") : "";
        if (!l2) continue;
        const key = `${normU(l1)}|${normU(l2)}`;
        if (!two.has(key)) two.set(key, { l1, l2, n1: normU(l1), n2: normU(l2), rows: [], cnt: 0 });
        two.get(key).cnt++;
      }
      for (const it of seg) {
        const l1 = tr(it, "price_label"), l2 = it.price2 != null ? tr(it, "price2_label") : "";
        if (l2) { two.get(`${normU(l1)}|${normU(l2)}`).rows.push({ it, c: 0 }); continue; }
        // Einzelgröße: in die passende Tabelle mit den meisten Zwei-Größen-Produkten (Gleichstand: die erste) –
        // Spalte 1 oder 2, die andere Zelle bleibt leer. So bestimmt die Sortierung nur die Reihenfolge der Tabellen.
        const n = normU(l1);
        const g = merge && n ? [...two.values()].filter((x) => x.n1 === n || x.n2 === n).reduce((a, x) => (!a || x.cnt > a.cnt ? x : a), null) : null;
        if (g) g.rows.push({ it, c: g.n1 === n ? 1 : 2 }); else rest.push(it);
      }
      const pc = (it, v) => `<span class="p">${fp(it, v)}</span>`;
      for (const g of two.values()) {
        sect(c3, `<span class="h0"></span><span class="hd">${esc(g.l1)}</span>${SP}<span class="hd">${esc(g.l2)}</span>` +
          g.rows.map(({ it, c }) => { const p = priceAt(it); return nameCell(b, it) + (c === 0 ? pc(it, p.p) + SP + pc(it, p.p2) : c === 1 ? pc(it, p.p) + SP + pc(it, null) : pc(it, null) + SP + pc(it, p.p)); }).join(""), 2, spW ? 2 : 0);
      }
      if (rest.length) {
        const g = rest;
        const units = g.map((i) => tr(i, "price_label"));
        // gleiche Größe überall → eigener Spaltenkopf; neben einer Zwei-Größen-Tabelle stehen Ausreißer mit Größe links vom Preis
        const same = !two.size && units.every((u) => u && normU(u) === normU(units[0]));
        if (same) {
          sect("1fr auto", `<span class="h0"></span><span class="hd">${esc(units[0])}</span>` +
            g.map((it) => nameCell(b, it) + `<span class="p">${fp(it, priceAt(it).p)}</span>`).join(""), 0);
        } else if (units.some(Boolean)) {
          sect(c3, g.map((it) => nameCell(b, it) + `<span class="u">${esc(tr(it, "price_label"))}</span>${SP}<span class="p">${fp(it, priceAt(it).p)}</span>`).join(""), 0, spW ? 2 : 0);
        } else {
          sect("1fr auto", g.map((it) => nameCell(b, it) + `<span class="p">${fp(it, priceAt(it).p)}</span>`).join(""), 0);
        }
      }
    }
    parts.forEach((x, i) => {
      const st0 = [`grid-template-columns:${x.cols}`];
      const last = i === parts.length - 1;
      if (num0(b.sg)) { if (i) st0.push(`margin-top:${+b.sg}mm!important`, "padding-top:0!important"); else st0.push("margin-top:0!important"); if (!last) st0.push("margin-bottom:0!important"); }
      if (last && num0(b.sl)) st0.push(`margin-bottom:${+b.sl}mm!important`);
      const hc = b.hc || HC0;
      if (hc !== "style") st0.push(`--hdc:${colorOf(hc)}`);
      if (num0(b.hdB)) st0.push(`--hdb:${+b.hdB}mm`);
      if (num0(b.hdA)) st0.push(`--hda:${+b.hdA}mm`);
      if (num0(b.cg)) st0.push(`column-gap:${+b.cg}mm`);
      let attrs = x.sp ? ` data-sp="${x.sp}"` : "";
      if (vl.on && (vl.mode === "all" || x.pb)) {
        st0.push(`--vlc:${colorOf(vl.color)}`, `--vlw:${+vl.w || 0.4}pt`, `--vls:${vl.style || "solid"}`);
        attrs += ` data-vl="${vl.mode === "all" ? "all" : x.pb}" data-vf="${vl.from === "items" ? "items" : "head"}" data-vo="${+vl.ot || 0}" data-vu="${+vl.ub || 0}" data-dx="${+vl.dx || 0}"`;
      }
      out += `<div class="pt"${attrs}${cwAttr} style="${st0.join(";")}">${x.inner}</div>`;
    });
    return out;
  }
  // Spaltenbreiten der Tabellen eines Blocks angleichen (von rechts gezählt: Preis, Preis/Größe …) und auf min/max begrenzen
  // „Neben dem Namen“: passt die Beschreibung nicht mehr in die Zeile (Umbruch), steht sie stattdessen unter dem Namen
  function wrapDesc(scope) {
    (scope || document.getElementById("pages")).querySelectorAll(".ds[data-dw]").forEach((ds) => {
      const rs = ds.getClientRects();
      if (rs.length < 2) return;
      ds.classList.add("bl");
      ds.style.marginLeft = `${+ds.dataset.bi || 0}mm`;
      if (ds.dataset.bt !== "") ds.style.marginTop = `${+ds.dataset.bt}mm`;
    });
  }
  function alignCols(scope) {
    const MM = 96 / 25.4, by = new Map();
    (scope || document.getElementById("pages")).querySelectorAll(".pt[data-cw]").forEach((pt) => {
      if (!by.has(pt.dataset.cw)) by.set(pt.dataset.cw, []);
      by.get(pt.dataset.cw).push(pt);
    });
    for (const pts of by.values()) {
      const d0 = pts[0].dataset, al = d0.ca === "1", mn = +d0.mn || 0, mx = +d0.mx || 0;
      const ws = pts.map((pt) => getComputedStyle(pt).gridTemplateColumns.split(" ").map(parseFloat).filter((v) => !isNaN(v)).slice(1));
      const common = [];
      for (const w of ws) w.forEach((x, i) => { const j = w.length - i; common[j] = Math.max(common[j] || 0, x); });
      pts.forEach((pt, n) => {
        const w = ws[n];
        const spI = +pt.dataset.sp || 0;
        const cols = w.map((x, i) => { if (spI && i === spI - 1) return `${x.toFixed(2)}px`; let v = al ? common[w.length - i] : x; if (mn) v = Math.max(v, mn * MM); if (mx) v = Math.min(v, mx * MM); return `${v.toFixed(2)}px`; });
        pt.style.gridTemplateColumns = ["1fr", ...cols].join(" ");
        pt.dataset.al = "1";
      });
    }
  }
  // Spaltenlinien: mittig zwischen dem sichtbaren Inhalt zweier Spalten (rechter Rand der linken, linker Rand der rechten),
  // senkrecht vom Spaltenkopf (oder der ersten Produktzeile) bis zur letzten Zeile, plus Über-/Unterlänge in mm
  function measurePt(pt) {
    const cs = getComputedStyle(pt);
    const tracks = cs.gridTemplateColumns.split(" ").map(parseFloat).filter((v) => !isNaN(v));
    const gap = parseFloat(cs.columnGap) || 0, pl = parseFloat(cs.paddingLeft) || 0;
    const starts = []; { let x = pl; tracks.forEach((w) => { starts.push(x); x += w + gap; }); }
    const pr = pt.getBoundingClientRect(), sc = pr.width / (pt.offsetWidth || 1) || 1;
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    const ink = tracks.map(() => ({ l: Infinity, r: -Infinity }));
    let top = Infinity, top1 = Infinity, bot = -Infinity;
    const rg = document.createRange();
    for (const c of pt.children) {
      if (c.tagName === "I" || c.classList.contains("sp")) continue;
      const col = Math.max(0, starts.findIndex((x, i) => c.offsetLeft < (starts[i + 1] ?? Infinity) - 0.5));
      const head = c.classList.contains("hd") || c.classList.contains("h0");
      if (head) top = Math.min(top, c.offsetTop); else { top1 = Math.min(top1, c.offsetTop); bot = Math.max(bot, c.offsetTop + c.offsetHeight); }
      if (!c.textContent.trim()) continue;
      // nur Textknoten messen – Block-Elemente (z. B. Beschreibung darunter) wären sonst so breit wie die Spalte
      const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      for (let t = tw.nextNode(); t; t = tw.nextNode()) if (t.data.trim()) { rg.selectNodeContents(t); for (const r of rg.getClientRects()) {
        if (!r.width) continue;
        ink[col].l = Math.min(ink[col].l, (r.left - pr.left) / sc - bl);
        ink[col].r = Math.max(ink[col].r, (r.right - pr.left) / sc - bl);
      } }
    }
    return { tracks, starts, ink, top, top1, bot };
  }
  // Spaltenlinien: mittig zwischen dem sichtbaren Inhalt zweier Spalten (rechter Rand der linken, linker Rand der rechten).
  // Bei angeglichenen Tabellen zählt der Inhalt aller Tabellen des Blocks – die Linie steht dann überall an derselben Stelle.
  // Senkrecht vom Spaltenkopf (oder der ersten Produktzeile) bis zur letzten Zeile, plus Über-/Unterlänge in mm.
  function drawVLines(scope) {
    const MM = 96 / 25.4, root = scope || document.getElementById("pages");
    root.querySelectorAll(".pt > i.vl").forEach((x) => x.remove());
    const pts = [...root.querySelectorAll(".pt[data-vl], .pt[data-al]")];
    const M = new Map(pts.map((pt) => [pt, measurePt(pt)]));
    const agg = new Map(); // Block → Spalte (von rechts gezählt) → {l, r}
    for (const [pt, m] of M) {
      if (pt.dataset.al !== "1") continue;
      if (!agg.has(pt.dataset.cw)) agg.set(pt.dataset.cw, []);
      const A = agg.get(pt.dataset.cw), n = m.tracks.length;
      m.ink.forEach((k, i) => { const j = n - 1 - i; A[j] = A[j] || { l: Infinity, r: -Infinity }; A[j].l = Math.min(A[j].l, k.l); A[j].r = Math.max(A[j].r, k.r); });
    }
    for (const [pt, m] of M) {
      if (!pt.dataset.vl) continue;
      const { tracks, starts, top, top1, bot } = m, n = tracks.length;
      if (n < 2 || !isFinite(top1)) continue;
      const A = pt.dataset.al === "1" ? agg.get(pt.dataset.cw) : null;
      const ink = A ? tracks.map((_, i) => A[n - 1 - i]) : m.ink;
      const y0 = (pt.dataset.vf === "items" || !isFinite(top) ? top1 : Math.min(top, top1)) - (+pt.dataset.vo || 0) * MM;
      const y1 = bot + (+pt.dataset.vu || 0) * MM;
      const mode = pt.dataset.vl, spI = +pt.dataset.sp || 0, dx = (+pt.dataset.dx || 0) * MM, xs = [];
      for (let i = 0; i < n - 1; i++) {
        if (spI && (i === spI - 1 || i === spI)) continue; // Grenzen an der Zwischenspalte: Linie steht in deren Mitte
        if (!(mode === "all" || (!spI && +mode === i + 1))) continue;
        const a = ink[i] && isFinite(ink[i].r) ? ink[i].r : starts[i] + tracks[i], z = ink[i + 1] && isFinite(ink[i + 1].l) ? ink[i + 1].l : starts[i + 1];
        xs.push((a + z) / 2);
      }
      if (spI) xs.push(starts[spI] + tracks[spI] / 2);
      let html = "";
      for (const x of xs) html += `<i class="vl" style="left:${(x + dx).toFixed(2)}px;top:${y0.toFixed(2)}px;height:${Math.max(0, y1 - y0).toFixed(2)}px"></i>`;
      pt.insertAdjacentHTML("beforeend", html);
    }
  }

  function renderBlock(b) {
    const its = blockItems(b);
    const [ht, info] = LISTS.includes(b.t) ? catHead(b) : ["", ""];
    const h = `<div class="h2">${ht}</div>${info ? `<div class="h2i">${info}</div>` : ""}`;
    const empty = LISTS.includes(b.t) && !its.some((i) => !i.gap) ? `<div class="empty">Keine aktiven Produkte</div>` : "";
    if (b.t === "dishes") return h + empty + its.filter((i) => !i.gap).map((it) => { const p = priceAt(it), d = descOf(b, it);
      return `<div class="dish${b.flow === "full" ? " flow" : ""}"><span class="n">${nameTags(b, it)}</span><span class="p">${fp(it, p.p)}</span>${d ? `<span class="d">${esc(d)}</span>` : ""}</div>`; }).join("");
    if (b.t === "list") return h + empty + priceTable(b, its);
    if (b.t === "wine") return h + empty + its.filter((i) => !i.gap).map((it) => { const p = priceAt(it), lt = tr(it, "long_description") || tr(it, "description");
      const u1 = tr(it, "price_label"), two = p.p2 != null, u2 = two ? tr(it, "price2_label") : "";
      const wu = its.some((i) => !i.gap && (tr(i, "price_label") || (i.price2 != null && tr(i, "price2_label"))));
      const ws = wu ? ' style="grid-template-columns:1fr auto auto"' : "";
      const o = tr(it, "origin") ? `<span class="o">${esc(tr(it, "origin"))}</span>` : "";
      return `<div class="wine${b.flow === "full" ? " flow" : ""}"${ws}><span class="n">${nameTags(b, it)}</span>${wu ? `<span class="u">${esc(u1)}</span>` : ""}<span class="p">${fp(it, p.p)}</span>` +
        (two ? (b.flow === "full" ? "<span></span>" : o || "<span></span>") + (wu ? `<span class="u">${esc(u2)}</span>` : "") + `<span class="p">${fp(it, p.p2)}</span>` + (b.flow === "full" ? o : "") : o) + `${lt ? `<span class="l">${esc(lt)}</span>` : ""}</div>`; }).join("");
    if (b.t === "rec") return `<div class="rec"><span class="rt"${txtCss(b)}>${esc(TX(b.text))}</span><span class="p">${active(byId[b.item]) ? fp(byId[b.item], priceAt(byId[b.item]).p) : ""}</span></div>`;
    if (b.t === "hl") return renderHl(b);
    if (b.t === "lay") return renderLay(b);
    if (b.t === "note") return `<div class="note"${txtCss(b)}>${esc(TX(b.text))}</div>`;
    if (b.t === "head") return `<div class="h3"${txtCss(b)}>${esc(TX(b.text))}</div>`;
    if (b.t === "tent") return renderTent(b);
    return "";
  }
  // Tischaufsteller-Karte: Bogen (Standard 12 × 10 cm) wird in der Mitte gefaltet und als Zelt aufgestellt.
  // Beide Hälften gleich, die obere steht auf dem Kopf – die Oberkanten der Schrift zeigen zum Falz.
  const TENT = { cw: 120, ch: 100, tfs: 40, sfs: 16, isz: 1 };
  const tentTag = (b) => (b.ttag ? tagStyle(DATA.settings, b.ttag) : {});
  // Text in einer Sprache: Freitext > Name des Tags (EN aus den Tag-Einstellungen) > deutscher Freitext > „Text“.
  // „Text“ war früher der vorbelegte Freitext – mit Tag zählt er als leer, damit der Tag greift.
  function tentText(b, lang) {
    const st = tentTag(b), t = b.text || {}, own = (l) => { const v = String(t[l] || "").trim(); return v === "Text" && b.ttag ? "" : v; };
    return fillVars(own(lang) || (lang === "en" ? own("de") : "") || (b.ttag ? (lang === "en" && st.en) || b.ttag : "") || "Text");
  }
  const tentSfs = (b) => +b.sfs || (b.bi ? 24 : TENT.sfs);
  function tentTexts(b) {
    const st = tentTag(b), other = S.lang === "en" ? "de" : "en";
    const main = tentText(b, S.lang), alt = b.bi ? tentText(b, other) : "";
    return { main, alt: alt === main ? "" : alt, sub: b.bi ? "" : TX(b.sub), st };
  }
  function renderTent(b) {
    const { main, alt, sub, st } = tentTexts(b), v = (k) => +b[k] || TENT[k];
    const col = b.tagcol && st.color ? st.color : colorOf(b.tcol || "green");
    const nf = doc().styles.name.font.split("|"), df = doc().styles.desc.font.split("|");
    const icon = b.icon && st.path ? `<span class="ic" style="font-size:${v("tfs") * v("isz")}pt">${tagIconSvg(st, "tic")}</span>` : "";
    const half = (r) => `<div class="tp${r ? " r" : ""}"><div class="tt" style="font-family:${ffCss(nf[0])};font-weight:${nf[1]};font-style:${nf[2]};font-size:${v("tfs")}pt;color:${col}">${icon}<span>${esc(main)}</span></div>${alt ? `<div class="tt ta" style="font-family:${ffCss(nf[0])};font-weight:${nf[1]};font-style:${nf[2]};font-size:${tentSfs(b)}pt;color:${col}">${esc(alt)}</div>` : ""}${sub ? `<div class="ts" style="font-family:${ffCss(df[0])};font-weight:${df[1]};font-style:${df[2]};font-size:${tentSfs(b)}pt">${esc(sub)}</div>` : ""}</div>`;
    return `<div class="tent${b.nocut ? " nocut" : ""}" style="width:${v("cw")}mm;height:${v("ch")}mm">${half(true)}${half(false)}<i class="fm l"></i><i class="fm r"></i><i class="fl"></i></div>`;
  }
  // Highlight: je Produkt ein Abschnitt mit großem Foto (wie Signage-Layout „Antonio (Foto links)“)
  const HL = { rh: 80, bg: "#005028", ac: "#d9a441", side: "L", iw: 50, fs: 22, fsC: 9, fsD: 9.5, fsT: 8, fsP: 23, gap: 0 };
  // Preis im Highlight immer mit Währung (Einstellungen, sonst €)
  const hlPrice = (it, v) => { if (v == null || v === "") return ""; const s = DATA.settings || {}; const t = formatPrice(v, s.currency ? s : { ...s, currency: "€", currency_position: "after" }); return (it && it.price_from ? `<span class="pf">${PRICE_FROM[S.lang] || PRICE_FROM.de}</span> ` : "") + esc(t); };
  // Tags im Highlight: alle Tags des Produkts als Pillen mit Symbol (außer im Block ausgeblendet)
  const hlTags = (b, it) => { if (b.noTags) return ""; const ex = new Set((b.tagx || []).map(tagKey)), seen = new Set(); const h = tagList(it.tags).filter((t) => { const k = tagKey(t); if (seen.has(k) || ex.has(k)) return false; seen.add(k); return true; }).map((t) => { const st = tagStyle(DATA.settings, t); return `<span${st.color ? ` style="--tc:${esc(st.color)}"` : ""}>${tagIconSvg(st)}${esc(tagText(t))}</span>`; }).join(""); return h ? `<div class="tg" style="${fontCss("desc", 700)}">${h}</div>` : ""; };
  const hlv = (b, k) => b[k] ?? HL[k];
  function fontCss(sk, w) {
    const st0 = doc().styles[sk];
    if (!st0) return "";
    const [ff, fw, fs] = st0.font.split("|");
    return `font-family:${ffCss(ff)};font-weight:${w || fw};font-style:${fs};`;
  }
  function renderHl(b) {
    const its = blockItems(b);
    if (!its.length) return `<div class="empty">Highlight: Produkt auswählen (Auswahl → Produkte)</div>`;
    const side = hlv(b, "side");
    const title = b.title && (b.title.de || b.title.en) ? `<div class="h2">${esc(T(b.title))}</div>` : "";
    return title + `<div class="hl" style="--hbg:${hlv(b, "bg")};--hac:${hlv(b, "ac")};--iw:${hlv(b, "iw")}%;--hfs:${hlv(b, "fs")}pt;--hfc:${hlv(b, "fsC")}pt;--hfd:${hlv(b, "fsD")}pt;--hft:${hlv(b, "fsT")}pt;--hfp:${hlv(b, "fsP")}pt;--hgap:${hlv(b, "gap")}mm">` + its.map((it, n) => {
      const m = mediaById[it.image_id], src = mediaUrl(m), top = side === "T", right = !top && (side === "R" || ((side === "alt" || side === "altL") && n % 2 === 1) || (side === "altR" && n % 2 === 0));
      const cat = catById[it.category], d = tr(it, "description"), p = priceAt(it);
      return `<div class="hlr${top ? " t" : right ? " r" : ""}${src ? "" : " noimg"}" style="height:${hlv(b, "rh")}mm">${src ? `<div class="im" style="background-image:url('${src}')"></div>` : ""}
        <div class="tx">${b.noCat ? "" : `<div class="c" style="${fontCss("h")}">${esc(T(b.cl) || (cat ? tr(cat, "name") : ""))}</div>`}<div class="n" style="${fontCss("h", 700)}">${esc(tr(it, "name"))}</div><div class="ln"></div>${hlTags(b, it)}${d ? `<div class="d" style="${fontCss("desc", 400)}">${esc(d)}</div>` : ""}<div class="p" style="${fontCss("price", 800)}">${hlPrice(it, p.p)}</div></div></div>`;
    }).join("") + `</div>`;
  }
  /* ---------- Block „Signage-Layout“: Druck-Layouts aus dem Layout-Editor (1200 dpi) als Bild je Produkt ---------- */
  const printLays = () => (DATA.layouts || []).filter((l) => l.purpose === "print");
  const layById = (id) => id && (DATA.layouts || []).find((l) => l.id === id);
  const PREVIEW_DPI = 150;
  const TILES = new Map(); // Grundschlüssel → { ver, px, url } (Vorschau)
  let HI = null;           // beim Drucken: Grundschlüssel → URL in Druckauflösung
  const tileBase = (l, it) => `${l.id}|${it.id}|${S.lang}|${S.date}`;
  const tileVer = () => String(dataVersion);
  function renderLay(b) {
    const L = layById(b.lay);
    if (!L) return `<div class="empty">Signage-Layout: Druck-Layout wählen (Auswahl)</div>`;
    const its = blockItems(b);
    if (!its.length) return `<div class="empty">Signage-Layout „${esc(L.name)}“: Produkte auswählen (Auswahl → Produkte)</div>`;
    const cols = Math.max(1, Math.round(+b.cols || 1)), L2 = layById(b.lay2);
    return `<div class="lay" style="grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${b.gap ?? 3}mm">` + its.map((it, n) => {
      const l = (n % 2 === 1 && L2) || L, k = tileBase(l, it), t = TILES.get(k);
      const ok = t && t.ver === tileVer();
      return `<div class="lt${ok ? "" : " wait"}" data-lk="${esc(k)}" data-lay="${l.id}" data-it="${it.id}" style="aspect-ratio:${l.width}/${l.height}">${t ? `<img src="${t.url}" alt="">` : ""}</div>`;
    }).join("") + `</div>`;
  }
  // Datenfelder wie in der Signage (Name, Beschreibung, Preis am Stichtag, Tags …), Englisch bei EN
  function layData(it, hi) {
    const s = DATA.settings || {}, cat = catById[it.category], p = priceAt(it), m = mediaById[it.image_id];
    const pr = (v) => v == null || v === "" ? "" : formatPrice(v, s.currency ? s : { ...s, currency: "€", currency_position: "after" });
    const f = {
      id: it.id, name: it.name || "", description: it.description || "", origin: it.origin || "", long_description: it.long_description || "",
      ...englishItemFields(it), ...categoryFields(cat), tag_list: tagItems(it, s),
      type: { food: "Speisen", drink: "Getränke" }[it.type] || it.type || "", category: cat ? cat.name || "" : "",
      price: pr(p.p), price_raw: p.p, price2: pr(p.p2), price_label: it.price_label || "", price2_label: it.price2_label || "",
      price_regular: "", price2_regular: "", on_sale: false, highlighted: false, highlight_label: "",
      price_from: it.price_from ? PRICE_FROM.de : "", price_from_en: it.price_from ? PRICE_FROM.en : "",
      allergens: it.allergens || "", tags: it.tags || "", badge: it.badge || "", restaurant: s.restaurant_name || "",
      image: m ? (hi && m.original ? `${ORIGINAL_URL}/${m.original}` : mediaUrl(m)) : "",
    };
    if (S.lang === "en") {
      for (const k of ["name", "description", "origin", "long_description", "price_label", "price2_label"]) f[k] = f[k + "_en"];
      f.category = f.category_en; f.price_from = f.price_from_en;
      f.tag_list = f.tag_list.map((t) => ({ ...t, t: t.en || t.t }));
    }
    return f;
  }
  // Breite einer Kachel in mm (aus dem Seitenaufbau, unabhängig vom Zoom)
  function tileMm(n) {
    const pg = n.closest(".page");
    return pg && pg.offsetWidth ? (n.offsetWidth / pg.offsetWidth) * doc().w : 100;
  }
  // rendert ein Layout in px Breite; zu große Leinwände (Speichergrenze des Browsers) werden schrittweise verkleinert
  async function renderTile(l, it, px, hi) {
    const media = {};
    for (const m of DATA.media) media[m.id] = hi && m.original ? `${ORIGINAL_URL}/${m.original}` : mediaUrl(m);
    let scale = Math.min(px / l.width, Math.sqrt(160e6 / (l.width * l.height)));
    for (let i = 0; i < 4; i++, scale *= 0.7) {
      try {
        const cv = await renderToCanvas(l, layData(it, hi), media, scale, { effects: false });
        const blob = await new Promise((res) => cv.toBlob(res, "image/jpeg", hi ? 0.95 : 0.9));
        const w = cv.width;
        cv.width = cv.height = 0;
        if (blob) return { url: URL.createObjectURL(blob), px: w };
      } catch (e) { console.warn("Signage-Layout: Rendern fehlgeschlagen", e); }
    }
    return null;
  }
  let tileJob = 0;
  async function fillTiles() {
    const job = ++tileJob;
    if (document.fonts) await document.fonts.ready;
    const root = document.getElementById("pages");
    if (!root) return;
    for (const n of [...root.querySelectorAll(".lt[data-lk]")]) {
      if (job !== tileJob) return; // neuer Durchlauf hat begonnen
      if (!n.isConnected) continue;
      const k = n.dataset.lk, t = TILES.get(k), need = Math.ceil(tileMm(n) * PREVIEW_DPI / 25.4);
      if (t && t.ver === tileVer() && t.px >= need * 0.95) { n.classList.remove("wait"); continue; }
      const l = layById(n.dataset.lay), it = byId[n.dataset.it];
      if (!l || !it) continue;
      const ver = tileVer(), r = await renderTile(l, it, need, false);
      if (!r) continue;
      const old = TILES.get(k);
      TILES.set(k, { ver, ...r });
      root.querySelectorAll(`.lt[data-lk="${window.CSS.escape(k)}"]`).forEach((x) => {
        let img = x.querySelector("img");
        if (!img) { img = document.createElement("img"); img.alt = ""; x.appendChild(img); }
        if (!HI) img.src = r.url;
        x.classList.remove("wait");
      });
      if (old && old.url !== r.url) setTimeout(() => URL.revokeObjectURL(old.url), 2000);
    }
  }
  // vor dem Drucken: alle Signage-Layouts in Druckauflösung rendern (mit Fortschritt, abbrechbar)
  async function hiResTiles() {
    const nodes = [...document.querySelectorAll("#pages .lt[data-lk]")];
    if (!nodes.length) return null;
    const dpi = +(doc().dpi || 300);
    let stop = false;
    const ov = document.createElement("div");
    ov.className = "rbusy";
    ov.innerHTML = `<div><b>Signage-Layouts für den Druck rendern (${dpi} dpi) …</b><progress max="${nodes.length}" value="0"></progress><div class="btns" style="margin-top:10px"><button class="btn sm">Abbrechen</button></div></div>`;
    ov.querySelector("button").onclick = () => { stop = true; };
    host.appendChild(ov);
    const bar = ov.querySelector("progress"), done = new Map();
    HI = new Map();
    if (document.fonts) await document.fonts.ready;
    for (const [i, n] of nodes.entries()) {
      if (stop) break;
      const k = n.dataset.lk, px = Math.ceil(tileMm(n) * dpi / 25.4), key = `${k}|${px}`;
      let url = done.get(key);
      if (!url) {
        const l = layById(n.dataset.lay), it = byId[n.dataset.it];
        const r = l && it ? await renderTile(l, it, px, true) : null;
        url = r && r.url;
        if (url) done.set(key, url);
      }
      if (url) {
        const img = n.querySelector("img") || n.appendChild(Object.assign(document.createElement("img"), { alt: "" }));
        img.src = url;
        HI.set(k + "|" + i, url);
        await img.decode().catch(() => {});
      }
      bar.value = i + 1;
      await new Promise((r) => setTimeout(r));
    }
    ov.remove();
    if (stop) { restoreTiles(); return false; }
    return true;
  }
  // nach dem Drucken: wieder die leichten Vorschaubilder (Druckauflösung braucht viel Speicher)
  function restoreTiles() {
    const urls = HI ? [...new Set(HI.values())] : [];
    HI = null;
    document.querySelectorAll("#pages .lt[data-lk]").forEach((n) => { const t = TILES.get(n.dataset.lk), img = n.querySelector("img"); if (img && t) img.src = t.url; });
    setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 3000);
  }
  function layPanel(b) {
    const ls = printLays(), fmm = (v) => String(Math.round((v / (1200 / 25.4)) * 10) / 10).replace(".", ",");
    const opt = (v, none) => `<option value="">${none}</option>` + ls.map((l) => `<option value="${l.id}"${l.id === v ? " selected" : ""}>${esc(l.name)} (${fmm(l.width)} × ${fmm(l.height)} mm)</option>`).join("");
    let h = ls.length ? "" : `<p class="hint top">Noch keine Druck-Layouts. In der Signage unter „Layouts“ → „+ Druck-Layout“ anlegen (Vorlagen: DIN hoch/quer, Drittel, Viertel, Highlight).</p>`;
    h += `<label class="f"><span>Druck-Layout</span><select data-k="b.lay">${opt(b.lay || "", "– wählen –")}</select></label>`;
    h += `<label class="f"><span>Jedes 2. Produkt mit (z. B. Foto rechts)</span><select data-k="b.lay2">${opt(b.lay2 || "", "– gleiches Layout –")}</select></label>`;
    h += psumHtml(b);
    h += `<div class="f2"><label class="f"><span>Nebeneinander</span>${num("b.cols", b.cols || 1, 1, 'min="1" max="6"')}</label><label class="f"><span>Abstand (mm)</span>${num("b.gap", b.gap ?? 3, 0.5, 'min="0"')}</label></div>`;
    h += `<label class="f"><span>Breite</span>${oSel("b", "half", HALF, b.half)}</label>` + oChk("b", "bottom", "Am Spalten-/Seitenende ausrichten", b.bottom);
    h += `<p class="hint">Gestaltet wird im Layout-Editor der Signage (Zweck „Druck-Layout“, 1200 dpi); Änderungen dort und an den Produkten erscheinen hier automatisch. Das Layout wird auf die Breite skaliert – Höhe nach Seitenverhältnis. Druckauflösung: Dokument → Drucken.</p>`;
    return h;
  }

  // Abstand je Produkt (gleichmäßig, egal ob mit oder ohne Beschreibung): Block > Dokument
  const imOf = (b) => { if (!["dishes", "list", "wine"].includes(b.t)) return null; const v = b.im || doc().im; return v && (v.t != null || v.b != null || v.g != null) ? { t: +v.t || 0, b: +v.b || 0, g: +v.g || 0 } : null; };

  // Außen-/Innenabstand je Block: Dokument-Standard (d.box), pro Block überschreibbar (b.box)
  const BOX = [["mt", "Oben"], ["mr", "Rechts"], ["mb", "Unten"], ["ml", "Links"], ["pt", "Oben"], ["pr", "Rechts"], ["pb", "Unten"], ["pl", "Links"]];
  const boxOf = (b) => { const d = doc().box || {}, o = (b && b.box) || {}; return Object.fromEntries(BOX.map(([k]) => [k, +(o[k] ?? d[k] ?? 0) || 0])); };
  const blkStyle = (b) => {
    const x = boxOf(b);
    if (!BOX.some(([k]) => x[k])) return "";
    const f = (v) => Math.round(v * 100) / 100;
    return ` style="margin:${f(x.mt)}mm ${f(x.mr - 1.2)}mm ${f(x.mb)}mm ${f(x.ml - 1.2)}mm;padding:${f(x.pt)}mm ${f(x.pr + 1.2)}mm ${f(x.pb)}mm ${f(x.pl + 1.2)}mm"`;
  };
  const blk = (b) => {
    const im = imOf(b);
    let st0 = blkStyle(b);
    if (im) { const v = `--it:${im.t}mm;--ib:${im.b}mm;--ig:${im.g}mm;`; st0 = st0 ? st0.replace(' style="', ` style="${v}`) : ` style="${v}"`; }
    return `<div class="blk${S.sel === b.id && !S.el ? " sel" : ""}${im ? " im" : ""}" data-id="${b.id}"${st0}>${renderBlock(b)}</div>`;
  };
  function renderBody(bs) {
    let out = "", i = 0;
    while (i < bs.length) {
      if (bs[i].half) {
        const g = [];
        while (i < bs.length && bs[i].half) g.push(bs[i++]);
        out += `<div class="halves"><div>${g.filter((b) => b.half === "L").map(blk).join("")}</div><div>${g.filter((b) => b.half === "R").map(blk).join("")}</div></div>`;
      } else out += blk(bs[i++]);
    }
    return out;
  }
  function freeEls(b) {
    return (b.els || []).map((e) => {
      const freeR = e.k === "img" && e.free && e.h;
      const pos = `left:${e.x}mm;top:${e.y}mm;width:${e.w}mm;${freeR ? `height:${e.h}mm;` : ""}`;
      const sel = (S.el === e.id ? " sel" : "") + (freeR ? " free-r" : "");
      if (e.k === "qr") {
        let inner;
        if (e.qr_mode === "image") inner = imgSrc(e.src) ? `<img src="${imgSrc(e.src)}" alt="">` : `<div class="ph">QR-Bild wählen</div>`;
        else inner = qrSvg(qrPayload(e), { color: colorOf(e.color || "#000000"), background: e.qr_clear ? "" : "#fff", margin: e.qr_margin ?? 2, ecl: e.qr_ecl || "M" }) || `<div class="ph">QR-Inhalt eingeben</div>`;
        return `<div class="el qr${sel}" data-el="${e.id}" data-b="${b.id}" style="${pos}height:${e.w}mm">${inner}<span class="rz"></span></div>`;
      }
      if (e.k === "img") {
        const src = imgSrc(e.src), dark = e.srcDark && imgSrc(e.srcDark) ? `<img class="l-dark" src="${imgSrc(e.srcDark)}" alt="">` : "";
        const inner = src ? `<img class="${dark ? "l-light" : ""}" src="${src}" alt="">${dark}` : `<div class="ph">Bild wählen</div>`;
        return `<div class="el${sel}" data-el="${e.id}" data-b="${b.id}" style="${pos}">${inner}<span class="rz"></span></div>`;
      }
      const es = elStyle(e), [ff, fw, fs] = es.font.split("|");
      return `<div class="el${sel}" data-el="${e.id}" data-b="${b.id}" style="${pos}font-family:${ffCss(ff)};font-weight:${fw};font-style:${fs};font-size:${es.fs}pt;line-height:${es.lh};color:${colorOf(es.color)};text-align:${e.align};letter-spacing:${es.ls || 0}em;${es.upper ? "text-transform:uppercase;" : ""}">${esc(fillVars(T(e.text) || e.text.de))}<span class="rz"></span></div>`;
    }).join("") + `<div class="guide"></div><div class="guide h"></div>`;
  }

  /* ---------- Seitenaufbau: Seiten → Spalten → Blöcke ---------- */
  function layout() {
    const pages = [{ cols: [[]] }];
    let header = null;
    for (const b of doc().blocks) {
      if (b.t === "header") { header = b; continue; }
      const pg = pages[pages.length - 1];
      if (b.t === "break") { if (b.k === "page") pages.push({ cols: [[]] }); else pg.cols.push([]); continue; }
      pg.cols[pg.cols.length - 1].push(b);
    }
    return { pages, header };
  }
  function docCss(d) {
    let css = "", dk = "";
    for (const [k, [, sel]] of Object.entries(STY)) {
      const s = d.styles[k], [ff, fw, fst] = s.font.split("|");
      const scoped = sel.split(",").map((x) => `.page ${x.trim()}`).join(",");
      const tt = s.upper ? "uppercase" : k === "tag" && s.case !== "asis" ? "lowercase" : "none";
      css += `${scoped}{font-family:${ffCss(ff)};font-weight:${fw};font-style:${fst};font-size:${s.size}pt;color:${colorCss(s.color, false)};text-transform:${tt}}\n`;
      dk += `.desk.dark ${scoped.replace(/,/g, ",.desk.dark ")}{color:${colorCss(s.color, true)}}\n`;
    }
    const s = d.styles;
    css += `.page{font-family:${ffCss(R.split("|")[0])}}
.page .h2{margin:${s.h.before}mm 0 ${s.h.after}mm}
.page .h2:has(+ .h2i){margin-bottom:${+s.info.before || 0}mm}
.page .h2i{margin:0 0 ${Math.round(((+s.h.after || 0) + (+s.info.after || 0)) * 100) / 100}mm}
.page .body > .blk:first-child .h2,.page .body > .halves > div > .blk:first-child .h2{margin-top:0}
.page .dish,.page .wine{margin:0;padding:${+s.name.before || 0}mm 0 ${+s.name.after || 0}mm}
.page .dish:last-child,.page .wine:last-child{padding-bottom:0;margin-bottom:${+s.name.after || 0}mm}
.page .dish .d{margin:${s.desc.before}mm 0 ${s.desc.after}mm}
.page .pt{row-gap:${Math.round((+s.item.before + +s.item.after) * 100) / 100}mm;padding-top:${+s.item.before || 0}mm;margin-bottom:${Math.round((+s.item.after + 1) * 100) / 100}mm}
.page .pt .hd,.page .pt .h0{margin:var(--hdb,${+s.unit.before || 0}mm) 0 var(--hda,${+s.unit.after || 0}mm)}
.page .pt .hd{color:var(--hdc,${colorCss(s.unit.color, false)})}
.page .wine .o{margin:${s.origin.before}mm 0 ${s.origin.after}mm}
.page .wine .l{margin:${s.long.before}mm 0 ${s.long.after}mm}
.page .note,.page .rec{margin:${s.note.before}mm 0 ${s.note.after}mm}
.page .body > .blk:first-child > .note,.page .body > .blk:first-child > .rec{margin-top:0}
.page{--pw:${(s.price.size * 1.45).toFixed(1)}mm}
${s.tag && s.tag.frame === false ? ".page .tag{border-color:transparent;padding:0;margin-left:1.2mm}\n.page .tgs .tag + .tag{margin-left:1.6mm}\n" : ""}`;
    dk += `.desk.dark .page .pt .hd{color:var(--hdc,${colorCss(s.unit.color, true)})}\n`;
    return css + `@media screen{${dk}}`;
  }
  let overflow = new Set();
  function renderPages() {
    const d = doc(), el = document.getElementById("pages");
    document.getElementById("pagesize").textContent = `@media print{@page{size:${d.w}mm ${d.h}mm;margin:0}}`;
    document.getElementById("docstyle").textContent = docCss(d);
    const { pages, header } = layout();
    const vars = `width:${d.w}mm;height:${d.h}mm;line-height:${d.lh || 1.28};--mt:${d.margin.t}mm;--mr:${d.margin.r}mm;--mb:${d.margin.b}mm;--ml:${d.margin.l}mm;--cg:${d.cols > 1 ? d.colGap : 0}mm`;
    const panelW = d.w / d.cols;
    el.innerHTML = pages.map((pg, pi) => {
      const cols = Array.from({ length: d.cols }, (_, ci) => pg.cols[ci] || []);
      let frees = "";
      const colHtml = cols.map((bs, ci) => {
        const fr = bs.filter((b) => b.t === "free"), rest = bs.filter((b) => b.t !== "free");
        fr.forEach((b) => { frees += `<div class="free${S.sel === b.id && !S.el ? " sel" : ""}" data-id="${b.id}" style="left:${ci * panelW}mm;width:${panelW}mm">${freeEls(b)}</div>`; });
        const main = rest.filter((b) => !b.bottom), foot = rest.filter((b) => b.bottom);
        const tents = main.length && main.every((b) => b.t === "tent");
        return `<div class="col" data-k="${pi}-${ci}"><div class="body${tents ? " tents" : ""}">${renderBody(main)}</div>${foot.length ? `<div class="foot">${foot.map(blk).join("")}</div>` : ""}</div>`;
      }).join("");
      const head = pi === 0 && header ? `<div class="head${isLight(header.bg) ? " light" : ""}" data-id="${header.id}" style="height:${header.h}mm;--hbg:${header.bg}"><div class="free" style="left:0;right:0" data-id="${header.id}">${freeEls(header)}</div></div>` : "";
      const folds = d.folds ? Array.from({ length: d.cols - 1 }, (_, i) => `<div class="fold" style="left:${(i + 1) * panelW}mm"></div>`).join("") : "";
      return `<div class="pwrap"><div class="pnum">${pi + 1}</div><div class="page" style="${vars}">${head}<div class="cols${d.rules ? " rules" : ""}" style="grid-template-columns:repeat(${d.cols},minmax(0,1fr))">${colHtml}</div>${frees}${folds}</div></div>`;
    }).join("");
    alignCols(el);
    wrapDesc(el);
    overflow = new Set();
    el.querySelectorAll(".col").forEach((c) => { const b = c.querySelector(".body"); if (b.scrollHeight > b.clientHeight + 2) { c.classList.add("over"); overflow.add(c.dataset.k); } });
    overWarn();
    el.querySelectorAll(".blk[data-id]").forEach((n) => n.addEventListener("click", (e) => { e.stopPropagation(); select(n.dataset.id, null, false); }));
    el.querySelectorAll(".free").forEach((n) => n.addEventListener("pointerdown", (e) => { if (e.target.closest(".el")) return; e.stopPropagation(); select(n.dataset.id, null, false); }));
    el.querySelectorAll(".el").forEach(bindDrag);
    drawVLines(el);
    drawGuides();
    fillTiles();
  }

  // Überlauf: Hinweis in der Leiste (Klick springt hin)
  function overPages() { return [...new Set([...overflow].map((k) => +k.split("-")[0] + 1))]; }
  function overText() {
    const ps = overPages(), d = doc();
    if (!ps.length) return "";
    const cols = [...overflow].map((k) => k.split("-").map(Number));
    const one = d.cols > 1 && cols.length === 1 ? ` (Spalte ${cols[0][1] + 1})` : "";
    return ps.length === 1 ? `Seite ${ps[0]}${one} läuft über` : `Seiten ${ps.join(", ")} laufen über`;
  }
  function overWarn() {
    const bt = document.getElementById("overWarn");
    if (!bt) return;
    const t = overText();
    bt.hidden = !t;
    bt.querySelector("span").textContent = t; bt.title = t ? `Achtung: ${t} – was nicht auf die Seite passt, fehlt im Ausdruck. Klick zeigt die Stelle.` : "";
    bt.title = "Inhalt passt nicht auf die Seite und wird abgeschnitten – Klick zeigt die Stelle";
  }

  /* ---------- Abstände anzeigen (wie Formatierungszeichen, aber für das Layout) ---------- */
  const GSEL = [
    [".cols", "Satzspiegel", "Innenabstand = Seitenränder (Dokument → Seitenränder)"],
    [".col .foot", "Fußbereich der Spalte", "Blöcke mit „unten“"],
    [".blk", "Block", "Abstände im Block (Auswahl → Abstände) bzw. Standard (Dokument → Block-Abstände)"],
    [".h2", "Kategorie-Überschrift", "Textstil „Kategorie-Überschriften“: Abstand vor/nach"],
    [".h2i", "Kategorie-Infotext", "Textstil „Kategorie-Infotext“"],
    [".hlr", "Highlight-Abschnitt", "Höhe je Produkt, Foto und Farben: Auswahl → Highlight"],
    [".dish", "Gericht", "Textstil „Gerichte & Weine: Namen“: Abstand vor/nach"],
    [".dish .d", "Beschreibung", "Textstil „Beschreibungen“"],
    [".wine", "Wein", "Textstil „Gerichte & Weine: Namen“: Abstand vor/nach"],
    [".wine .o", "Wein-Herkunft", "Textstil „Wein-Herkunft“"],
    [".wine .l", "Wein-Langtext", "Textstil „Wein-Langtext“"],
    [".pt", "Preisliste", "Textstil „Preislisten: Namen“: Abstand vor (oben, zwischen den Zeilen) und nach (zwischen den Zeilen, unten + 1 mm)"],
    [".pt > span", "Preislisten-Zelle", "Zeilenabstand = Abstand vor + nach von „Preislisten: Namen“"],
    [".note", "Hinweis", "Textstil „Hinweise & Empfehlungen“"],
    [".rec", "Empfehlung", "Textstil „Hinweise & Empfehlungen“"],
    [".h3", "Zwischenüberschrift", "fest: 2 mm vor, 1 mm nach"],
  ];
  const PXMM = 96 / 25.4;
  function drawGuides(scope) {
    (scope || document.getElementById("pages")).querySelectorAll(".gl").forEach((g) => g.remove());
    document.getElementById("ptools") && document.getElementById("tbGuides").classList.toggle("on", !!S.guides);
    if (!scope) deskNote();
    if (!S.guides && !scope) return;
    (scope || document.getElementById("pages")).querySelectorAll(".page").forEach((page) => {
      const pr = page.getBoundingClientRect(), sc = pr.width / page.offsetWidth || 1;
      let out = "";
      const box = (x, y, w, h, cls) => { if (w > 0.3 && h > 0.3) out += `<div class="${cls}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px"></div>`; };
      let n = 0;
      for (const [sel] of GSEL) for (const e of page.querySelectorAll(sel)) {
        if (e.closest(".free, .head")) continue;
        const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
        const x = (r.left - pr.left) / sc, y = (r.top - pr.top) / sc, w = r.width / sc, hh = r.height / sc;
        const m = ["Top", "Right", "Bottom", "Left"].map((k) => parseFloat(cs["margin" + k]) || 0);
        const p = ["Top", "Right", "Bottom", "Left"].map((k) => parseFloat(cs["padding" + k]) || 0);
        const id = "g" + (n++); e.dataset.g = id;
        // Außenabstand (orange) um den Rahmen herum
        if (m[0] > 0) box(x, y - m[0], w, m[0], "m"); if (m[2] > 0) box(x, y + hh, w, m[2], "m");
        if (m[3] > 0) box(x - m[3], y, m[3], hh, "m"); if (m[1] > 0) box(x + w, y, m[1], hh, "m");
        // Innenabstand (grün) innerhalb des Rahmens
        if (p[0]) box(x, y, w, p[0], "p"); if (p[2]) box(x, y + hh - p[2], w, p[2], "p");
        if (p[3]) box(x, y + p[0], p[3], hh - p[0] - p[2], "p"); if (p[1]) box(x + w - p[1], y + p[0], p[1], hh - p[0] - p[2], "p");
        out += `<div class="c${e.classList.contains("blk") ? " blkc" : ""}" data-g="${id}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px"></div>`;
        // Zeilenabstand (violett) in Rastern (Preislisten)
        const rg = parseFloat(cs.rowGap) || 0;
        if (cs.display === "grid" && rg > 0) {
          const rows = new Map();
          for (const c of e.children) { const cr = c.getBoundingClientRect(); const t = Math.round((cr.top - pr.top) / sc); const b0 = (cr.bottom - pr.top) / sc; rows.set(t, Math.max(rows.get(t) || 0, b0)); }
          const ts = [...rows.keys()].sort((a, b) => a - b);
          for (let i = 0; i + 1 < ts.length; i++) { const bot = rows.get(ts[i]); box(x + p[3], bot, w - p[3] - p[1], Math.min(rg, ts[i + 1] - bot), "g"); }
        }
      }
      const g = document.createElement("div"); g.className = "gl"; g.innerHTML = out; page.appendChild(g);
    });
  }
  let hovG = null;
  function guideInfo(ev, force) {
    const tip = document.getElementById("ginfo");
    if ((!S.guides && !force) || !ev) { tip.style.display = "none"; if (hovG) hovG.classList.remove("hov"); hovG = null; return; }
    let e = null, def = null;
    for (let n = ev.target; n && n.closest && n.closest(".page"); n = n.parentElement) {
      def = GSEL.find(([sel]) => n.matches(sel)); if (def && n.dataset.g) { e = n; break; }
    }
    if (hovG) hovG.classList.remove("hov"); hovG = null;
    if (!e) { tip.style.display = "none"; return; }
    const page = e.closest(".page"), c = page.querySelector(`.gl [data-g="${e.dataset.g}"]`);
    if (c) { c.classList.add("hov"); hovG = c; }
    const cs = getComputedStyle(e), mm = (v) => (parseFloat(v) / PXMM).toFixed(1).replace(".", ",").replace(",0", "");
    const four = (k) => ["Top", "Right", "Bottom", "Left"].map((s2) => mm(cs[k + s2])).join(" / ");
    let name = def[1];
    if (e.classList.contains("blk")) { const b = doc().blocks.find((x) => x.id === e.dataset.id) || (tplSample && tplSample.id === e.dataset.id ? tplSample : null); if (b) name += ": " + esc(blockLabel(b)) + ((b.box && Object.keys(b.box).length) ? " (eigene Abstände)" : ""); }
    const rg = parseFloat(cs.rowGap) || 0;
    tip.innerHTML = `<b>${name}</b><br><span class="k">Außen</span> ${four("margin")} mm<br><span class="k">Innen</span> ${four("padding")} mm` +
      (cs.display === "grid" && rg ? `<br><span class="k">Zeilen</span> ${mm(cs.rowGap)} mm` : "") + `<br><span class="k">Höhe</span> ${mm(e.getBoundingClientRect().height / ((page.getBoundingClientRect().width / page.offsetWidth) || 1))} mm` +
      `<br><span class="k">${esc(def[2])}</span>` + `<br><span class="k">Reihenfolge: oben / rechts / unten / links</span>`;
    tip.style.display = "block";
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.min(window.innerWidth - tw - 8, ev.clientX + 16) + "px";
    tip.style.top = Math.min(window.innerHeight - th - 8, ev.clientY + 16) + "px";
  }

  /* ---------- Freie Elemente: ziehen, Größe ändern ---------- */
  function findEl(bid, eid) { const b = doc().blocks.find((x) => x.id === bid); return [b, b && b.els && b.els.find((x) => x.id === eid)]; }
  function bindDrag(node) {
    node.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const [b, e] = findEl(node.dataset.b, node.dataset.el);
      if (!e) return;
      if (S.el !== e.id) select(b.id, e.id, false);
      const n = document.querySelector(`.el[data-el="${e.id}"]`), hostEl = n.parentElement;
      if (histTimer) checkpoint(); // Stand vor dem Ziehen festhalten
      dragging = true;
      const resize = ev.target.classList.contains("rz");
      const z = S.zoom * MM, sx = ev.clientX, sy = ev.clientY, o = { x: e.x, y: e.y, w: e.w, h: e.h };
      const W = hostEl.clientWidth / MM, H = hostEl.clientHeight / MM;
      const gv = hostEl.querySelector(".guide:not(.h)"), gh = hostEl.querySelector(".guide.h");
      n.setPointerCapture(ev.pointerId);
      let moved = false;
      const move = (m) => {
        moved = true;
        const dx = (m.clientX - sx) / z, dy = (m.clientY - sy) / z;
        if (resize) {
          e.w = Math.max(5, Math.round((o.w + dx) * 2) / 2); n.style.width = e.w + "mm";
          if (e.k === "img" && e.free && o.h) { e.h = Math.max(3, Math.round((o.h + dy) * 2) / 2); n.style.height = e.h + "mm"; } // frei: Breite und Höhe
          return;
        }
        let x = Math.round((o.x + dx) * 2) / 2, y = Math.round((o.y + dy) * 2) / 2;
        const hmm = n.offsetHeight / MM, cx = x + e.w / 2, cy = y + hmm / 2;
        const snapX = Math.abs(cx - W / 2) < 2, snapY = Math.abs(cy - H / 2) < 2;
        if (snapX) x = Math.round((W / 2 - e.w / 2) * 10) / 10;
        if (snapY) y = Math.round((H / 2 - hmm / 2) * 10) / 10;
        gv.style.display = snapX ? "block" : "none"; gv.style.left = W / 2 + "mm";
        gh.style.display = snapY ? "block" : "none"; gh.style.top = H / 2 + "mm";
        e.x = x; e.y = y; n.style.left = x + "mm"; n.style.top = y + "mm";
      };
      const up = () => {
        n.removeEventListener("pointermove", move); n.removeEventListener("pointerup", up);
        dragging = false;
        gv.style.display = gh.style.display = "none";
        if (moved) { save(); inspector(); }
      };
      n.addEventListener("pointermove", move); n.addEventListener("pointerup", up);
    });
  }
  const onKey = (ev) => {
    if (ev.key === "Escape" && document.querySelector(".menu")) { document.querySelectorAll(".menu").forEach((m) => m.remove()); return; }
    if (S.view !== "edit") return;
    // Strg/Cmd+P: wie „Drucken / PDF“ (Signage-Layouts vorher in Druckauflösung rendern)
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.key.toLowerCase() === "p") { ev.preventDefault(); document.getElementById("exportBtn").click(); return; }
    if (ev.key === "Escape" && painter) { painter = null; syncFmt(); return; }
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && /^[zy]$/i.test(ev.key)) {
      const t = document.activeElement;
      if (t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !["checkbox", "range", "color"].includes(t.type)))) return; // Textfelder: eigenes Rückgängig
      ev.preventDefault(); stepHist(ev.key.toLowerCase() === "y" || ev.shiftKey ? 1 : -1); return;
    }
    if (!S.el || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    const [b, e] = findEl(S.sel, S.el);
    if (!e) return;
    const stp = ev.shiftKey ? 5 : 0.5, k = ev.key;
    if (k === "ArrowLeft") e.x -= stp; else if (k === "ArrowRight") e.x += stp; else if (k === "ArrowUp") e.y -= stp; else if (k === "ArrowDown") e.y += stp;
    else if (k === "Delete" || k === "Backspace") { b.els = b.els.filter((x) => x !== e); S.el = null; render(); return; }
    else return;
    ev.preventDefault(); render();
  };

  /* ---------- Zoom ---------- */
  let desk;
  function setZoom(z, cx, cy) {
    z = Math.min(3, Math.max(0.05, z));
    const r = desk.getBoundingClientRect();
    cx = cx ?? r.left + r.width / 2; cy = cy ?? r.top + r.height / 2;
    const px = desk.scrollLeft + cx - r.left, py = desk.scrollTop + cy - r.top, f = z / S.zoom;
    S.zoom = z; syncZoom();
    desk.scrollLeft = px * f - (cx - r.left); desk.scrollTop = py * f - (cy - r.top);
    saveUi();
  }
  function syncZoom() {
    document.getElementById("pages").style.setProperty("--z", S.zoom);
    document.getElementById("zoom").value = S.zoom;
    document.getElementById("zoomVal").textContent = Math.round(S.zoom * 100) + " %";
  }

  /* ---------- Gliederung ---------- */
  function blockLabel(b) {
    if (b.t === "free") return b.name || "Freie Fläche";
    if (b.t === "header") return "Kopfbereich";
    if (b.t === "rec" || b.t === "note" || b.t === "head") return T(b.text) || TYPES[b.t].n;
    if (b.t === "tent") { const x = tentTexts(b); return "Tischaufsteller: " + x.main + (x.alt ? " / " + x.alt : ""); }
    if (b.t === "hl") return T(b.title) || "Highlight: " + (blockItems(b).map((i) => i.name).join(", ") || "kein Produkt");
    if (b.t === "lay") return `${(layById(b.lay) || {}).name || "Signage-Layout"}: ` + (blockItems(b).map((i) => i.name).join(", ") || "kein Produkt");
    const tmp = document.createElement("div");
    tmp.innerHTML = catHead(b)[0].replace(/<small>/, " ");
    const t = tmp.textContent || (b.ids ? "Eigene Auswahl" : "(Kategorie fehlt)");
    return b.range && !b.ids ? `${t} (${(b.range[0] || 0) + 1}–${Math.min(b.range[1] ?? 9999, itemsOf(b.cat).length)})` : t;
  }
  const elIcon = (e) => e.k === "img" ? "i-img" : e.k === "qr" ? "i-qr" : "i-text";
  const elLabel = (e) => e.k === "qr" ? "QR: " + (qrLabel(e) || "leer") : e.k === "img" ? (mediaById[e.src] ? mediaById[e.src].name : "Bild") : (T(e.text) || e.text.de || "Text").split("\n")[0];
  function blockMeta(b) {
    const out = [];
    const hl = blockHealth(b);
    if (hl) {
      const tip = hl.state === "ok" ? `${hl.shown} von ${hl.total} Produkten` : [hl.gone.length ? "Fehlt:\n" + hl.gone.join("\n") : "", hl.off.length ? "Nicht gezeigt:\n" + hl.off.join("\n") : ""].filter(Boolean).join("\n\n");
      out.push(`<span class="cnt ${hl.state}" title="${esc(tip)}">${hl.shown}/${hl.total}</span>`);
    }
    if (LISTS.includes(b.t)) {
      const its = blockItems(b).filter((i) => !i.gap);
      if (b.ids && new Set(its.map((i) => i.category)).size > 1) out.push(`<svg class="i s" style="color:var(--ui-accent)"><title>Produkte aus mehreren Kategorien</title><use href="#i-link"/></svg>`);
      if (S.lang === "en") { const miss = its.filter((i) => missingEn(i, "name") || missingEn(i, "description")).length; if (miss) out.push(`<span class="badge warn" title="Englischer Text fehlt">EN ${miss}</span>`); }
      if (its.some(changedAt)) out.push(`<span class="badge info" title="Preise am gewählten Datum geändert">neu</span>`);
    }
    if (b.bottom) out.push(`<span class="m">unten</span>`);
    if (b.box && Object.keys(b.box).length) out.push(`<svg class="i s" style="color:var(--ui-muted)"><title>Eigene Abstände</title><use href="#i-guides"/></svg>`);
    return out.join("");
  }
  function renderOutline() {
    const d = doc(), el = document.getElementById("outline");
    let p = 0, c = 0, html = "", started = false;
    const lab = () => d.cols > 1 ? (c === 0 ? `Seite ${p + 1} · Spalte 1` : `Spalte ${c + 1}`) : `Seite ${p + 1}`;
    const over = () => overflow.has(`${p}-${c}`) ? `<span class="badge err">läuft über</span>` : "";
    d.blocks.forEach((b, idx) => {
      if (b.t === "break") {
        if (b.k === "page") { p++; c = 0; } else c++;
        html += `<div class="row pb${b.k === "page" ? " pg" : ""}${overflow.has(`${p}-${c}`) ? " err" : ""}${S.sel === b.id ? " sel" : ""}" draggable="true" data-idx="${idx}" data-id="${b.id}"><svg class="i s grip"><use href="#i-grip"/></svg><span>${lab()}</span>${over()}<span class="line"></span></div>`;
        return;
      }
      if (!started && b.t !== "header") { started = true; html += `<div class="row pb pg${overflow.has("0-0") ? " err" : ""}"><span>${lab()}</span>${over()}<span class="line"></span></div>`; }
      const ty = TYPES[b.t] || TYPES.note, fixed = b.t === "header";
      html += `<div class="row${S.sel === b.id && !S.el ? " sel" : ""}${b.half ? " half" : ""}" draggable="${!fixed}" data-idx="${idx}" data-id="${b.id}">
        <svg class="i s grip"><use href="#i-grip"/></svg><svg class="i" style="color:var(--ui-muted)"><use href="#${b.half ? "i-half" : ty.i}"/></svg>
        <span class="t" title="${esc(ty.n)}">${esc(blockLabel(b))}</span>${blockMeta(b)}</div>`;
      if (b.els) html += b.els.map((e) => `<div class="row sub${S.el === e.id ? " sel" : ""}" data-id="${b.id}" data-el="${e.id}"><svg class="i s"><use href="#${elIcon(e)}"/></svg><span class="t">${esc(elLabel(e))}</span></div>`).join("");
    });
    el.innerHTML = html;
    el.querySelectorAll(".row[data-id]").forEach((r) => {
      r.addEventListener("click", () => select(r.dataset.id, r.dataset.el || null, true));
      if (r.getAttribute("draggable") !== "true") return;
      r.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", r.dataset.idx); r.style.opacity = 0.4; });
      r.addEventListener("dragend", () => { r.style.opacity = ""; });
    });
    el.querySelectorAll(".row[data-idx]").forEach((r) => {
      r.addEventListener("dragover", (e) => { e.preventDefault(); r.classList.add("drop-before"); });
      r.addEventListener("dragleave", () => r.classList.remove("drop-before"));
      r.addEventListener("drop", (e) => {
        e.preventDefault(); r.classList.remove("drop-before");
        const from = +e.dataTransfer.getData("text/plain"), to = +r.dataset.idx, arr = doc().blocks;
        if (isNaN(from) || from === to || arr[to].t === "header") return;
        const [m] = arr.splice(from, 1);
        arr.splice(from < to ? to - 1 : to, 0, m);
        render();
      });
    });
  }

  /* ---------- Rechte Seitenleiste ---------- */
  const num = (k, v, step = 0.5, extra = "") => `<input type="number" step="${step}" data-k="${k}" value="${v ?? ""}" ${extra}>`;
  const fontSel = (k, v) => {
    const opts = FONTS.some(([f]) => f === v) ? FONTS : [[v, v.split("|")[0] + " (nicht installiert)"], ...FONTS];
    return `<select data-k="${k}">${opts.map(([f, n]) => `<option value="${esc(f)}"${f === v ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  };
  // Farbe exakt eingeben: Hex (#005028) oder RGB (0, 80, 40) – unabhängig vom Farbwähler des Systems
  function parseColor(str) {
    const t = String(str || "").trim();
    let m = t.match(/^#?([0-9a-f]{6})$/i);
    if (m) return "#" + m[1].toLowerCase();
    m = t.match(/^#?([0-9a-f]{3})$/i);
    if (m) return "#" + m[1].toLowerCase().split("").map((c) => c + c).join("");
    m = t.match(/^(?:rgb\()?\s*(\d{1,3})\s*[,; ]\s*(\d{1,3})\s*[,; ]\s*(\d{1,3})\s*\)?$/i);
    if (m && m.slice(1).every((x) => +x <= 255)) return "#" + m.slice(1).map((x) => (+x).toString(16).padStart(2, "0")).join("");
    return null;
  }
  // nur helle Hintergründe werden in der dunklen Vorschau abgedunkelt (dunkle Farben bleiben farbecht)
  const isLight = (hex) => { const c = parseColor(hex); if (!c) return false; const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45; };
  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
  function hexRow(k, hex) {
    const pal = (DATA.settings.palette || []).filter((p) => parseColor(p.color));
    return `<div class="colrow" style="margin-top:6px"><input type="text" data-hex="${k}" value="${hex}" placeholder="#005028 oder 0, 80, 40" title="Hex oder RGB (sRGB) eingeben, Enter übernimmt" style="font-variant-numeric:tabular-nums"></div>
      <div class="hint" style="margin:3px 0 0" data-rgb="${k}">RGB ${rgbOf(hex)}</div>
      ${pal.length ? `<div class="btns" style="margin:6px 0 0">${pal.map((p) => `<button class="btn sm" data-sw="${k}" data-v="${parseColor(p.color)}" title="${esc(p.name || "")} ${parseColor(p.color)}"><span class="sw" style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${parseColor(p.color)}"></span>${esc(p.name || p.color)}</button>`).join("")}</div>` : ""}`;
  }
  function colorPick(k, v) {
    const custom = !ROLES[v], hex = custom ? v : ROLES[v][1];
    return `<div class="colrow"><select data-k="${k}" data-color>${Object.entries(ROLES).map(([r, [n]]) => `<option value="${r}"${r === v ? " selected" : ""}>${n}</option>`).join("")}<option value="custom"${custom ? " selected" : ""}>Eigene Farbe …</option></select>
      <input type="color" data-k="${k}" value="${hex}" title="Eigene Farbe wählen"></div>${custom ? hexRow(k, hex) : ""}`;
  }
  // Seitenleiste aufräumen: Erklärtexte werden Tooltips (am Feld beim Überfahren, allgemeine als Info-Symbol an
  // der Überschrift), Abschnitte (h4) werden einklappbar – der Zustand bleibt beim Wechsel zwischen Elementen.
  const SECS = new Set(); try { JSON.parse(localStorage.getItem("signage-print-secs") || "[]").forEach((k) => SECS.add(k)); } catch (e) { /* egal */ }
  const FIELDISH = ".f,.f2,.f3,.f4,.chk,.colrow,.plist";
  function addIcon(h, txt) {
    let ic = h.querySelector(":scope > .ii");
    if (!ic) { ic = document.createElement("span"); ic.className = "ii"; ic.innerHTML = `<svg class="i s"><use href="#i-info"/></svg>`; h.appendChild(ic); }
    ic.dataset.tip = ic.dataset.tip ? ic.dataset.tip + "\n\n" + txt : txt;
  }
  function tidy(root) {
    root.querySelectorAll("p.hint:not(.keep)").forEach((p) => {
      const txt = p.textContent.trim().replace(/\s+/g, " ");
      if (!txt) return;
      let t = p.previousElementSibling;
      if (p.classList.contains("top")) t = root.querySelector("h3");
      else if (t && t.matches(FIELDISH)) { t.dataset.tip = t.dataset.tip ? t.dataset.tip + "\n\n" + txt : txt; t.classList.add("tipf"); p.remove(); return; }
      else { while (t && !/^H[34]$/.test(t.tagName)) t = t.previousElementSibling; }
      if (!t) return; // keine passende Stelle: Text bleibt stehen
      addIcon(t, txt); p.remove();
    });
    let cur = null;
    for (const el of [...root.children]) {
      if (el.tagName === "H4") {
        const key = el.textContent.trim(), dt = document.createElement("details"), sm = document.createElement("summary");
        dt.className = "sec"; dt.dataset.sec = key; dt.open = !SECS.has(key);
        el.replaceWith(dt); sm.appendChild(el); dt.appendChild(sm); cur = dt;
        dt.addEventListener("toggle", () => {
          if (dt.open) SECS.delete(key); else SECS.add(key);
          try { localStorage.setItem("signage-print-secs", JSON.stringify([...SECS])); } catch (e) { /* egal */ }
        });
        sm.addEventListener("click", (ev) => { if (ev.target.closest(".ii")) ev.preventDefault(); });
        continue;
      }
      if (el.tagName === "H3" || el.classList.contains("endsec")) { cur = null; continue; }
      if (cur) cur.appendChild(el);
    }
  }
  let tipEl = null, tipTimer = null, tipFor = null;
  function initTips() {
    tipEl = document.createElement("div"); tipEl.className = "tip"; host.appendChild(tipEl);
    const hide = () => { clearTimeout(tipTimer); tipFor = null; tipEl.style.display = "none"; };
    host.addEventListener("mouseover", (ev) => {
      const n = ev.target.closest && ev.target.closest("[data-tip]");
      if (n === tipFor) return;
      hide();
      if (!n) return;
      tipFor = n;
      tipTimer = setTimeout(() => {
        if (!n.isConnected) return;
        tipEl.textContent = n.dataset.tip; tipEl.style.display = "block";
        const r = n.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
        let x = r.left - w - 10, y = r.top;                       // bevorzugt links neben dem Feld (Seitenleiste rechts)
        if (x < 8) { x = Math.min(window.innerWidth - w - 8, Math.max(8, r.left)); y = r.bottom + 6; }
        if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8);
        tipEl.style.left = x + "px"; tipEl.style.top = y + "px";
      }, n.classList.contains("ii") ? 120 : 450);
    });
    host.addEventListener("pointerdown", hide);
    host.addEventListener("mouseleave", hide);
  }

  let lastSel = null;
  function inspector() {
    if (S.sel && S.sel !== lastSel && LAY.cr) { LAY.cr = false; applyLayout(); }
    lastSel = S.sel;
    document.querySelectorAll("#tabs button[data-v]").forEach((b) => b.classList.toggle("on", b.dataset.v === S.tab));
    const el = document.getElementById("insp");
    const sc = el.parentElement.scrollTop, openD = el.querySelector("details.sty[open]");
    if (openD) S.openSty = openD.dataset.sty;
    el.innerHTML = S.tab === "doc" ? docPanel() : S.tab === "sty" ? styPanel() : selPanel();
    tidy(el);
    bindInputs(el);
    if (prodRefresh) prodRefresh();
    el.parentElement.scrollTop = sc;
  }
  const catOptions = (cur) => DATA.categories.slice().sort((a, c) => (a.sort ?? 0) - (c.sort ?? 0))
    .map((c) => `<option value="${c.id}"${c.id === cur ? " selected" : ""}>${esc(c.name)}</option>`).join("");
  function itemOptions(cur, placeholder) {
    const cats = DATA.categories.slice().sort((a, c) => (a.sort ?? 0) - (c.sort ?? 0));
    const groups = cats.map((c) => {
      const its = DATA.items.filter((i) => i.category === c.id).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
      return its.length ? `<optgroup label="${esc(c.name)}">${its.map((i) => `<option value="${i.id}"${i.id === cur ? " selected" : ""}>${esc(i.name)}${i.show_on === "tv" ? " (nur Fernseher)" : !active(i) ? " (inaktiv)" : seasonal(i) ? " (Saison)" : ""}</option>`).join("")}</optgroup>` : "";
    }).join("");
    return (placeholder ? `<option value="">${placeholder}</option>` : "") + groups;
  }
  function selPanel() {
    const b = doc().blocks.find((x) => x.id === S.sel);
    if (!b) return `<h3>Auswahl</h3><p class="hint keep">Block oder Element in der Gliederung oder direkt in der Vorschau anklicken.</p>
      <p class="hint keep">Blöcke per Ziehen in der Gliederung umsortieren. Seiten- und Spaltenumbrüche sind eigene Zeilen.</p>
      <p class="hint keep">Freie Flächen (Titelseite, Rückseite, Kopfbereich): Elemente frei ziehen, blauer Punkt rechts unten ändert die Breite. Pfeiltasten verschieben um 0,5 mm, mit Umschalt um 5 mm.</p>
      <p class="hint keep">Zoom: Strg/Cmd + Mausrad. Mausrad scrollt, mit Umschalt seitlich.</p>
      <p class="hint keep">Produkte, Preise und Kategorien kommen live aus der Signage – Änderungen dort erscheinen hier sofort, mit den Preisen zum gewählten Datum.</p>`;
    const ty = TYPES[b.t] || TYPES.note;
    if (S.el) { const e = (b.els || []).find((x) => x.id === S.el); if (e) return elPanel(b, e); }
    let h = `<h3><svg class="i"><use href="#${ty.i}"/></svg>${esc(ty.n)}</h3>`;
    if (b.t === "free" || b.t === "header") {
      if (b.t === "free") h += `<label class="f"><span>Name</span><input type="text" data-k="b.name" value="${esc(b.name || "")}"></label><p class="hint">Füllt die ganze Spalte bzw. Seite (randlos). Position der Elemente in mm ab der linken oberen Ecke.</p>`;
      if (b.t === "header") h += `<div class="colrow" style="gap:10px;margin-bottom:10px"><label class="f" style="flex:1;margin:0"><span>Höhe (mm)</span>${num("b.h", b.h, 1)}</label><label class="f" style="margin:0"><span>Hintergrund</span><input type="color" data-k="b.bg" value="${b.bg}"></label></div>${hexRow("b.bg", b.bg)}<div style="height:10px"></div>`;
      h += `<h4>Elemente</h4>` + b.els.map((e) => `<div class="row sub" data-pick="${e.id}" style="margin-left:0"><svg class="i s"><use href="#${elIcon(e)}"/></svg><span class="t">${esc(elLabel(e))}</span></div>`).join("");
      h += `<div class="btns" style="margin-top:10px"><button class="btn sm" data-act="addText"><svg class="i s"><use href="#i-text"/></svg>Text hinzufügen</button><button class="btn sm" data-act="addImg"><svg class="i s"><use href="#i-img"/></svg>Bild hinzufügen</button><button class="btn sm" data-act="addQr"><svg class="i s"><use href="#i-qr"/></svg>QR-Code hinzufügen</button></div>`;
      return h + delBtn();
    }
    if (b.t === "break") return `<h3><svg class="i"><use href="#${b.k === "page" ? "i-break" : "i-colbreak"}"/></svg>${b.k === "page" ? "Seitenumbruch" : "Spaltenumbruch"}</h3>
      <label class="f"><span>Art</span><select data-k="b.k"><option value="page"${b.k === "page" ? " selected" : ""}>Neue Seite</option><option value="col"${b.k === "col" ? " selected" : ""}>Neue Spalte</option></select></label>` + delBtn();
    if (LISTS.includes(b.t)) {
      const cat = catById[b.cat];
      h += `<div class="f2"><label class="f"><span>Überschrift DE</span><input type="text" data-k="b.title.de" placeholder="${esc(cat?.name || "")}" value="${esc(b.title?.de || "")}"></label>
            <label class="f"><span>Überschrift EN</span><input type="text" data-k="b.title.en" placeholder="${esc(cat?.name_en || "")}" value="${esc(b.title?.en || "")}"></label></div>`;
      h += `<label class="f"><span>Darstellung</span><select data-k="b.t">${LISTS.map((t) => `<option value="${t}"${t === b.t ? " selected" : ""}>${TYPES[t].n}</option>`).join("")}</select></label>`;
      h += `<label class="f"><span>Produkte</span><select data-k="src"><option value="cat"${!b.ids ? " selected" : ""}>Alle aus Kategorie (automatisch, auch neue)</option><option value="ids"${b.ids ? " selected" : ""}>Eigene Auswahl</option></select></label>`;
      if (!b.ids) {
        const all = itemsOf(b.cat), ex = b.exclude || [];
        h += `<label class="f"><span>Kategorie</span><select data-k="b.cat">${catOptions(b.cat)}</select></label>`;
        const nOn = all.filter((it) => !ex.includes(it.id)).length;
        h += `<div class="f"><span>Enthaltene Produkte</span><div class="psum"><span>${nOn === all.length ? `Alle ${all.length}` : `${nOn} von ${all.length}`}</span><button class="btn sm" data-act="prodDlg"><svg class="i s"><use href="#i-list"/></svg>Auswählen …</button></div></div>`;
        h += `<div class="f2"><label class="f"><span>Ab Produkt Nr.</span><input type="number" min="1" step="1" data-k="r.from" value="${b.range ? (b.range[0] || 0) + 1 : ""}" placeholder="1"></label>
          <label class="f"><span>Bis Produkt Nr.</span><input type="number" min="1" step="1" data-k="r.to" value="${b.range && b.range[1] != null && b.range[1] < 9999 ? b.range[1] : ""}" placeholder="alle"></label></div>
          <p class="hint" style="margin-top:-4px">Lange Kategorien aufteilen: denselben Block zweimal anlegen (z. B. 1–15 und ab 16) und dazwischen einen Spalten- oder Seitenumbruch.</p>`;
      } else {
        h += psumHtml(b);
      }
      h += `<label class="f"><span>Wort am Namensanfang weglassen</span><input type="text" data-k="b.strip" placeholder="z. B. Spaghetti" value="${esc(b.strip || "")}"></label>`;
      const sub = !!cat?.subtitle && !(b.title && (b.title.de || b.title.en));
      h += optFields(b.t, b, "b", { sub, subHint: sub ? `<p class="hint" style="margin-top:-4px">„${esc(cat.subtitle)}“ – automatisch: kurze Zusätze in der Überschrift, längere Infotexte in der Zeile darunter, weg wenn gleich der Größe.</p>` : "" });
      h += `<p class="hint top">Preise kommen live aus den Produkten (Stand ${fmtDate(S.date)}). Texte ändert man am Produkt in der Signage, nicht in der Karte.</p>`;
    } else if (b.t === "hl") {
      h += hlFields(b);
    } else if (b.t === "lay") {
      h += layPanel(b);
    } else if (b.t === "tent") {
      h += tentPanel(b);
    } else {
      h += `<label class="f"><span>Text DE</span><textarea rows="2" data-k="b.text.de">${esc(b.text?.de || "")}</textarea></label><label class="f"><span>Text EN (leer = deutscher Text)</span><textarea rows="2" data-k="b.text.en">${esc(b.text?.en || "")}</textarea></label>` + VAR_BTNS;
      if (b.t === "rec") h += `<label class="f"><span>Preis von Produkt</span><select data-k="b.item">${itemOptions(b.item, "Kein Preis")}</select></label>`;
      h += optFields(b.t, b, "b");
    }
    if (!["free", "header", "break"].includes(b.t)) {
      const own = b.box && Object.keys(b.box).length;
      h += boxSec("b", b, "Abstände dieses Blocks (mm)");
      h += `<p class="hint">Leer = Standard aus „Dokument → Block-Abstände“ (grau angezeigt).</p>${own ? `<div class="btns"><button class="btn sm" data-act="resetBox"><svg class="i s"><use href="#i-reset"/></svg>Abstände auf Standard</button></div>` : ""}`;
      if (TPL_TYPES.includes(b.t)) h += `<h4>Vorlage</h4><div class="btns"><button class="btn sm" data-act="resetTpl" title="Darstellung (Abstände, Beschreibungen, Umbruch, Breite …) wie bei einem neu eingefügten Block; Kategorie, Produkte und Texte bleiben"><svg class="i s"><use href="#i-reset"/></svg>Auf Standard zurücksetzen</button><button class="btn sm" data-act="saveTpl" title="Darstellung dieses Blocks als Vorlage für neue Blöcke dieser Art speichern"><svg class="i s"><use href="#i-tpl"/></svg>Als Vorlage speichern</button></div>`;
    }
    return h + delBtn(true);
  }
  function tentPanel(b) {
    const keys = new Map();
    for (const u of usedTags(DATA.items)) keys.set(u.key, u.t);
    for (const k of Object.keys((DATA.settings && DATA.settings.tag_styles) || {})) if (!keys.has(k)) keys.set(k, k);
    const cur = b.ttag ? tagKey(b.ttag) : "", st = tentTag(b);
    const opts = [["", "– kein Tag (nur Freitext) –"], ...[...keys].sort((a, c) => a[1].localeCompare(c[1], "de"))];
    let h = `<label class="f"><span>Tag als Basis (optional)</span><select data-k="b.ttag">${opts.map(([k, n]) => `<option value="${esc(k ? keys.get(k) : "")}"${k === cur ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
    const ph = [tentText({ ...b, text: {} }, "de"), b.ttag ? tentText({ ...b, text: {} }, "en") : ""];
    h += `<div class="f2"><label class="f"><span>Text DE</span><input type="text" data-k="b.text.de" placeholder="${esc(ph[0])}" value="${esc(b.text?.de || "")}"></label>
      <label class="f"><span>Text EN</span><input type="text" data-k="b.text.en" placeholder="${esc(ph[1] || "wie DE")}" value="${esc(b.text?.en || "")}"></label></div>`;
    if (b.ttag) h += `<p class="hint" style="margin-top:-4px">Leer = Name des Tags (Englisch aus den Tag-Einstellungen). Freitext überschreibt ihn (ohne englischen Freitext gilt der deutsche auch für EN).</p>`;
    h += `<label class="chk"><input type="checkbox" data-k="b.bi"${b.bi ? " checked" : ""}>Zweisprachig: zweite Zeile in der anderen Sprache</label>`;
    if (b.bi) h += `<p class="hint" style="margin-top:-4px">Ansicht Deutsch: oben DE, darunter EN. Ansicht Englisch: oben EN, darunter DE.</p>`;
    else h += `<div class="f2"><label class="f"><span>Zweite Zeile DE</span><textarea rows="2" data-k="b.sub.de">${esc(b.sub?.de || "")}</textarea></label>
      <label class="f"><span>Zweite Zeile EN</span><textarea rows="2" data-k="b.sub.en" placeholder="wie DE">${esc(b.sub?.en || "")}</textarea></label></div>`;
    h += `<div class="f2"><label class="f"><span>Schrift Text (pt)</span>${num("b.tfs", b.tfs ?? TENT.tfs, 1)}</label><label class="f"><span>${b.bi ? "Zweite Sprache" : "Zweite Zeile"} (pt)</span>${num("b.sfs", tentSfs(b), 1)}</label></div>`;
    h += `<label class="f"><span>Farbe</span>${colorPick("b.tcol", b.tcol || "green")}</label>`;
    if (b.ttag && st.color) h += `<label class="chk"><input type="checkbox" data-k="b.tagcol"${b.tagcol ? " checked" : ""}>Farbe des Tags verwenden</label>`;
    if (b.ttag && st.path) h += `<label class="chk"><input type="checkbox" data-k="b.icon"${b.icon ? " checked" : ""}>Symbol des Tags vor dem Text</label>`;
    h += `<h4>Karte</h4><div class="f2"><label class="f"><span>Breite (mm)</span>${num("b.cw", b.cw ?? TENT.cw, 1)}</label><label class="f"><span>Höhe gesamt (mm)</span>${num("b.ch", b.ch ?? TENT.ch, 1)}</label></div>`;
    h += `<label class="chk"><input type="checkbox" data-k="b.nocut"${b.nocut ? " checked" : ""}>Ohne Schnittlinie (z. B. bei vorgeschnittenem Papier)</label>`;
    h += `<p class="hint">In der Mitte falten, Falz nach oben aufstellen. Die obere Hälfte steht auf dem Kopf, damit beide Seiten richtig lesbar sind. Die kurzen Striche links und rechts markieren den Falz; die gestrichelte Linie zeigt ihn nur in der Vorschau.</p>`;
    return h;
  }
  function imBlock(scope, v, dflt) {
    const ph = (k) => dflt[k] != null ? String(dflt[k]) : "Textstil";
    const f = (k, n) => `<label class="f"><span>${n}</span><input type="number" step="0.1" min="0" data-o="${scope}:im.${k}" value="${v[k] ?? ""}" placeholder="${k === "g" && dflt[k] == null ? "0" : ph(k)}"></label>`;
    return `<h4>Abstand je Produkt (mm)</h4><div class="f3">${f("t", "Vor")}${f("b", "Nach")}${f("g", "Zwischen")}</div>
      <p class="hint" style="margin-top:-4px">„Vor“/„Nach“: fester Abstand über und unter jedem Produkt – gleich, ob es eine Beschreibung hat oder nicht. „Zwischen“: zusätzlicher leerer Bereich nur zwischen zwei Produkten (nicht vor dem ersten, nicht nach dem letzten). ${scope === "d" ? "Gilt für Gerichte, Preislisten und Weine; leer = Abstände aus den Textstilen." : "Leer = Standard aus „Dokument“ bzw. Textstile."}</p>`;
  }
  // Produktauswahl im Popup (Platz in der Seitenleiste sparen); in der Seitenleiste nur eine Zusammenfassung
  function psumHtml(b) {
    const ids = (b.ids || []).filter((id) => id !== "|"), bad = ids.filter((id) => !byId[id] || !active(byId[id])).length;
    return `<div class="f"><span>${b.t === "hl" || b.t === "lay" ? "Produkte" : "Auswahl (auch aus anderen Kategorien)"}</span><div class="psum"><span>${ids.length ? `${ids.length} Produkt${ids.length === 1 ? "" : "e"}` : "Noch keines"}${bad ? ` <span class="badge warn">${bad} inaktiv/gelöscht</span>` : ""}</span><button class="btn sm" data-act="prodDlg"><svg class="i s"><use href="#i-list"/></svg>Auswählen …</button></div></div>`;
  }
  function prodHtml(b) {
    if (!b.ids) {
      const all = itemsOf(b.cat), ex = b.exclude || [];
      return `<p class="hint keep" style="margin-top:0">Häkchen weg = in dieser Karte weglassen. Neue Produkte der Kategorie „${esc(catById[b.cat]?.name || "")}“ kommen automatisch dazu.</p>
        <div class="btns" style="margin-bottom:8px"><button class="btn sm" data-exall>Alle</button><button class="btn sm" data-exnone>Keine</button></div>
        <div class="plist">${all.map((it, n) => `<label><input type="checkbox" data-ex="${it.id}"${ex.includes(it.id) ? "" : " checked"}>${esc(it.name)}<small>${n + 1}</small></label>`).join("") || `<span class="hint">Keine aktiven Produkte</span>`}</div>`;
    }
    const hl = b.t === "hl" || b.t === "lay";
    return `<p class="hint keep" style="margin-top:0">${hl ? (b.t === "lay" ? "Ein Layout je Produkt, Reihenfolge wie hier." : "Ein Abschnitt je Produkt, Reihenfolge wie hier.") : "Auch aus anderen Kategorien, Reihenfolge wie hier. „Abstand“ beginnt eine neue Tabelle."}</p>
      <div class="plist">${b.ids.map((id, n) => {
        if (id === "|") return `<div class="pr gap">— Abstand / neue Tabelle —<button class="x" data-act="rmId" data-i="${n}" title="Entfernen"><svg class="i s"><use href="#i-x"/></svg></button></div>`;
        const it = byId[id];
        return `<div class="pr">${it ? esc(it.name) + (active(it) ? "" : ` <span class="badge warn">inaktiv</span>`) + (hl && !mediaById[it.image_id] ? ` <span class="badge warn">ohne Foto</span>` : "") : `<span class="badge err">gelöscht</span>`}<small>${esc(it ? catById[it.category]?.name || "" : "")}</small>
          <button class="x" data-act="mvId" data-i="${n}" title="Nach oben"><svg class="i s"><use href="#i-up"/></svg></button><button class="x" data-act="rmId" data-i="${n}" title="Entfernen"><svg class="i s"><use href="#i-x"/></svg></button></div>`;
      }).join("") || `<span class="hint">Noch kein Produkt</span>`}</div>
      <label class="f" style="margin-top:10px"><span>Produkt hinzufügen</span><select data-act-sel="addId">${itemOptions("", "Produkt wählen …")}</select></label>
      ${hl ? "" : `<div class="btns"><button class="btn sm" data-act="addGap">Abstand einfügen</button></div>`}`;
  }
  let prodRefresh = null;
  function prodDlg(b) {
    const bk = dlg(`Produkte – ${esc(blockLabel(b))}`, `<div class="pdl"></div>`, [["Fertig", "primary"]]);
    const body = bk.querySelector(".pdl");
    const fill = () => {
      if (!bk.isConnected || !doc().blocks.includes(b)) { prodRefresh = null; bk.remove(); return; }
      const pl = body.querySelector(".plist"), sc = pl ? pl.scrollTop : 0;
      body.innerHTML = prodHtml(b);
      bindInputs(body);
      const ea = body.querySelector("[data-exall]"), en = body.querySelector("[data-exnone]");
      if (ea) ea.onclick = () => { delete b.exclude; save(); renderPages(); renderOutline(); inspector(); };
      if (en) en.onclick = () => { b.exclude = itemsOf(b.cat).map((i) => i.id); save(); renderPages(); renderOutline(); inspector(); };
      const npl = body.querySelector(".plist"); if (npl) npl.scrollTop = sc;
    };
    prodRefresh = fill;
    fill();
  }
  function hlFields(b) {
    const ids = b.ids || [];
    let h = `<div class="f2"><label class="f"><span>Überschrift DE (optional)</span><input type="text" data-k="b.title.de" value="${esc(b.title?.de || "")}" placeholder="z. B. Unsere Empfehlung"></label><label class="f"><span>Überschrift EN</span><input type="text" data-k="b.title.en" value="${esc(b.title?.en || "")}"></label></div>`;
    h += `<p class="hint" style="margin-top:-4px">Ein Abschnitt je Produkt mit großem Foto, Kategorie, Name, Beschreibung und Preis – wie das Signage-Layout „Antonio (Foto links)“. Foto und Texte kommen vom Produkt.</p>`;
    h += psumHtml(b);
    h += `<div class="f2"><label class="f"><span>Kategoriezeile DE</span><input type="text" data-k="b.cl.de" value="${esc(b.cl?.de || "")}" placeholder="leer = Kategorie des Produkts"></label><label class="f"><span>Kategoriezeile EN</span><input type="text" data-k="b.cl.en" value="${esc(b.cl?.en || "")}"></label></div>`;
    return h + optFields("hl", b, "b");
  }
  // Darstellungs-Optionen – dieselben Felder in „Auswahl“ (sc "b") und in den Block-Vorlagen (sc "t").
  // sub: Kategorie-Untertitel anbieten (im Block nur, wenn die Kategorie einen hat), subHint: Erklärung darunter
  function optFields(t, o, sc, { sub = true, subHint = "" } = {}) {
    const bottom = oChk(sc, "bottom", "Am Spalten-/Seitenende ausrichten", o.bottom);
    if (t === "hl") return hlOpts(sc, o) + bottom;
    if (TXT_T.includes(t)) return txtFields(t, o, sc) + `<label class="f"><span>Breite</span>${oSel(sc, "half", HALF, o.half)}</label>` + bottom;
    const lst = LISTS.includes(t);
    let h = "";
    if (lst && sub) h += `<div class="f2"><label class="f"><span>Kategorie-Untertitel</span>${oSel(sc, "sub", [["", "Automatisch"], ["yes", "Anzeigen"], ["no", "Ausblenden"]], o.sub)}</label><label class="f"><span>Position</span>${oSel(sc, "subPos", [["", "Automatisch"], ["below", "Zeile darunter"]], o.subPos)}</label></div>${subHint}`;
    h += `<label class="f"><span>Breite</span>${oSel(sc, "half", HALF, o.half)}</label>`;
    if (t === "dishes" || t === "wine") h += `<label class="f"><span>${t === "wine" ? "Herkunft & Langtext umbrechen" : "Beschreibung umbrechen"}</span>${oSel(sc, "flow", [["", "Vor dem Preis"], ["full", "Bis unter den Preis"]], o.flow)}</label>`;
    if (t === "dishes" || t === "list") h += `<label class="f"><span>Produktbeschreibungen</span>${oSel(sc, "desc", [["", "Anzeigen"], ["no", "Ausblenden"]], o.desc)}</label>`;
    if (t === "list" && o.desc !== "no") h += dsFields(o, sc);
    if (t === "list") h += ptFields(o, sc);
    if (lst) h += tagxFields(o, sc);
    if (t === "list") h += oChk(sc, "bold", "Produktnamen fett", o.bold);
    h += bottom;
    if (lst) h += imBlock(sc, o.im || {}, doc().im || {});
    return h;
  }
  function txtFields(t, o, sc) {
    const def = t === "head" ? "Hinweise & Empfehlungen (Zwischenüberschrift)" : "Hinweise & Empfehlungen";
    const opts = [["", `Standard: ${def}`], ...Object.entries(STY).filter(([k]) => k !== "tag").map(([k, [n]]) => [k, n]), ...Object.entries(TXS).map(([k, n]) => [k, "Textfelder: " + n])];
    const st = doc().styles[o.tsty || "note"] || {};
    const fonts = [["", "Wie Textstil"], ...FONTS];
    const cols = [["", "Wie Textstil"], ...Object.entries(ROLES).map(([r, [n]]) => [r, n])];
    return `<h4>Schrift</h4><label class="f"><span>Textstil</span>${oSel(sc, "tsty", opts, o.tsty)}</label>
      <div class="f2"><label class="f"><span>Größe (pt)</span><input type="number" step="0.1" min="1" ${oAttr(sc, "tfs")} value="${o.tfs ?? ""}" placeholder="${st.size ?? ""}"></label><label class="f"><span>Farbe</span>${oSel(sc, "tcol", cols, o.tcol)}</label></div>
      <label class="f"><span>Schrift</span>${oSel(sc, "tfont", fonts, o.tfont)}</label>
      <p class="hint">Textstil z. B. „Gerichte & Weine: Namen“, damit eine Empfehlung wie ein Gericht aussieht. Größe, Schrift und Farbe überschreiben den Textstil nur für diesen Block (leer = wie Textstil). Der Preis einer Empfehlung kommt immer aus dem Textstil „Preise“.</p>`;
  }
  // Block-Abstände; leere Felder zeigen grau den Dokument-Standard
  function boxSec(sc, o, title) {
    const dflt = doc().box || {};
    return `<h4>${title}</h4>` + boxFields(sc, o.box || {}, Object.fromEntries(BOX.map(([k]) => [k, String(dflt[k] ?? 0)])));
  }
  // gemeinsame Felder für Block und Vorlage
  function hlOpts(sc, o) {
    const attr = (k) => oAttr(sc, k);
    const v = (k) => o[k] ?? "";
    const sel = (k, opts) => { const cv = String(o[k] ?? HL[k]) === "alt" ? "altL" : String(o[k] ?? HL[k]); return `<select ${attr(k)}>${opts.map(([x, l]) => `<option value="${x}"${cv === x ? " selected" : ""}>${l}</option>`).join("")}</select>`; };
    const nm = (k, step) => `<input type="number" step="${step}" min="0" ${attr(k)} value="${v(k)}" placeholder="${HL[k]}">`;
    const col = (k) => `<input type="text" ${attr(k)} value="${v(k)}" placeholder="${HL[k]}" style="font-variant-numeric:tabular-nums">`;
    return `<div class="f2"><label class="f"><span>Foto</span>${sel("side", [["L", "Links"], ["R", "Rechts"], ["T", "Oben"], ["altL", "Abwechselnd – links zuerst"], ["altR", "Abwechselnd – rechts zuerst"]])}</label><label class="f"><span>Fotoanteil (%)</span>${nm("iw", 1)}</label></div>
      <p class="hint">Anteil des Fotos an der Breite – bei „Foto oben“ an der Höhe je Produkt.</p>
      <div class="f2"><label class="f"><span>Höhe je Produkt (mm)</span>${nm("rh", 1)}</label><label class="f"><span>Abstand dazwischen (mm)</span>${nm("gap", 0.5)}</label></div>
      <div class="f2"><label class="f"><span>Hintergrund (Hex)</span>${col("bg")}</label><label class="f"><span>Akzent (Hex)</span>${col("ac")}</label></div>
      <h4>Schriftgrößen (pt)</h4>
      <div class="f4"><label class="f"><span>Kategorie</span>${nm("fsC", 0.5)}</label><label class="f"><span>Name</span>${nm("fs", 0.5)}</label><label class="f"><span>Beschreibung</span>${nm("fsD", 0.5)}</label><label class="f"><span>Preis</span>${nm("fsP", 0.5)}</label></div>
      <div class="f4"><label class="f"><span>Tags</span>${nm("fsT", 0.5)}</label></div>
      <p class="hint" style="margin-top:-4px">Schriftarten aus den Textstilen (Überschriften, Beschreibungen, Preise).</p>
      <label class="chk"><input type="checkbox" ${attr("noCat")}${o.noCat ? " checked" : ""}>Kategoriezeile über dem Namen ausblenden</label>
      <label class="chk"><input type="checkbox" ${attr("noTags")}${o.noTags ? " checked" : ""}>Tags ausblenden</label>`;
  }
  const delBtn = (dup) => `<div class="btns endsec" style="margin-top:12px">${dup ? `<button class="btn sm" data-act="dupBlock"><svg class="i s"><use href="#i-copy"/></svg>Duplizieren</button>` : ""}<button class="btn sm" data-act="del"><svg class="i s"><use href="#i-trash"/></svg>Entfernen</button></div>`;
  function elPanel(b, e) {
    let h = `<h3><svg class="i"><use href="#${elIcon(e)}"/></svg>${e.k === "img" ? "Bild" : e.k === "qr" ? "QR-Code" : "Text"} <span style="text-transform:none;font-weight:400">in „${esc(blockLabel(b))}“</span></h3>`;
    h += `<div class="f3"><label class="f"><span>X (mm)</span>${num("e.x", e.x)}</label><label class="f"><span>Y (mm)</span>${num("e.y", e.y)}</label><label class="f"><span>Breite (mm)</span>${num("e.w", e.w)}</label></div>`;
    if (e.k === "img") {
      h += `<label class="chk"><input type="checkbox" data-act="lockRatio"${e.free ? "" : " checked"}>Seitenverhältnis sperren (Original)</label>`;
      if (e.free) h += `<div class="f3"><label class="f"><span>Höhe (mm)</span>${num("e.h", e.h || 0)}</label></div>`;
      else h += `<p class="hint">Die Höhe ergibt sich aus dem Bild. Ohne Sperre lassen sich Breite und Höhe getrennt ziehen (Bild wird verzerrt).</p>`;
    }
    h += `<div class="btns"><button class="btn sm" data-act="centerX">Horizontal zentrieren</button><button class="btn sm" data-act="centerY">Vertikal zentrieren</button></div>`;
    if (e.k === "qr") h += qrPanel(e);
    else if (e.k === "img") {
      h += `<div class="imgprev">${imgSrc(e.src) ? `<img src="${imgSrc(e.src)}" alt="">` : `<span class="hint">Kein Bild</span>`}</div>
        <div class="btns"><button class="btn sm" data-act="pickImg"><svg class="i s"><use href="#i-img"/></svg>Bild wählen …</button></div>
        <h4>Variante für die dunkle Vorschau</h4>
        <div class="imgprev">${imgSrc(e.srcDark) ? `<img src="${imgSrc(e.srcDark)}" alt="">` : `<span class="hint">Keine – das normale Bild wird verwendet</span>`}</div>
        <div class="btns"><button class="btn sm" data-act="pickDark"><svg class="i s"><use href="#i-moon"/></svg>Helle Variante wählen …</button>${e.srcDark ? `<button class="btn sm" data-act="noDark"><svg class="i s"><use href="#i-x"/></svg>Entfernen</button>` : ""}</div>
        <p class="hint">Bilder kommen aus der Medienbibliothek der Signage. Die Variante ist nur für die dunkle Vorschau (z. B. weißes Logo) – gedruckt wird immer das normale Bild.</p>`;
    } else {
      h += `<label class="f"><span>Text DE</span><textarea rows="3" data-k="e.text.de">${esc(e.text.de || "")}</textarea></label>`;
      h += `<label class="f"><span>Text EN (leer = deutscher Text)</span><textarea rows="3" data-k="e.text.en">${esc(e.text.en || "")}</textarea></label>` + VAR_BTNS;
      const es = elStyle(e), own = (k) => e.sty && e[k] !== undefined && e[k] !== "" ? " ow" : "";
      const ovr = e.sty ? TX_PROPS.filter(([k]) => e[k] !== undefined && e[k] !== "").length : 0;
      h += `<label class="f"><span>Textstil</span><select data-elsty><option value="">Keiner (nur eigene Werte)</option>${Object.entries(TXS).map(([k, n]) => `<option value="${k}"${e.sty === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>`;
      if (e.sty) h += `<p class="hint keep" style="margin-top:-2px">${ovr ? `${ovr} eigene${ovr === 1 ? "r Wert überschreibt" : " Werte überschreiben"} den Textstil (markiert).` : "Alle Werte kommen aus dem Textstil – Änderungen hier gelten nur für dieses Textfeld."}</p>${ovr ? `<div class="btns" style="margin:0 0 8px"><button class="btn sm" data-act="elStyReset"><svg class="i s"><use href="#i-reset"/></svg>Auf Textstil zurücksetzen</button></div>` : ""}`;
      h += `<div class="f2"><label class="f${own("fs")}"><span>Größe (pt)</span>${num("e.fs", es.fs, 0.1)}</label><label class="f${own("font")}"><span>Schrift</span>${fontSel("e.font", es.font)}</label></div>`;
      h += `<div class="f${own("color")}"><span>Farbe</span>${colorPick("e.color", es.color)}</div><div class="f2"><label class="f${own("ls")}"><span>Laufweite (em)</span>${num("e.ls", es.ls || 0, 0.01)}</label><label class="f${own("lh")}"><span>Zeilenhöhe</span>${num("e.lh", es.lh, 0.05, 'min="0.8"')}</label></div>`;
      h += `<div class="f"><span>Ausrichtung</span><div class="seg" style="width:max-content">${[["left", "i-al"], ["center", "i-ac"], ["right", "i-ar"]].map(([v, i]) => `<button data-act="align" data-v="${v}" class="${e.align === v ? "on" : ""}"><svg class="i s"><use href="#${i}"/></svg></button>`).join("")}</div></div>`;
      h += `<label class="chk${own("upper")}"><input type="checkbox" data-k="e.upper"${es.upper ? " checked" : ""}>Großbuchstaben</label>`;
    }
    h += `<div class="btns" style="margin-top:12px"><button class="btn sm" data-act="dupEl"><svg class="i s"><use href="#i-copy"/></svg>Duplizieren</button><button class="btn sm" data-act="delEl"><svg class="i s"><use href="#i-trash"/></svg>Entfernen</button></div>`;
    return h;
  }
  function qrPanel(e) {
    const m = e.qr_mode || "url", opt = (v, n, cur) => `<option value="${v}"${cur === v ? " selected" : ""}>${n}</option>`;
    const sug = qrSuggestions({ layouts: DATA.layouts, print_docs: Object.values(DOCS) }).filter((x) => qrPayload(x.fields) !== qrPayload(e));
    let h = `<label class="f"><span>Inhalt</span><select data-k="e.qr_mode">${opt("url", "Link (Webseite)", m)}${opt("text", "Freitext", m)}${opt("wifi", "WLAN-Zugang", m)}${opt("image", "Eigenes Bild (extern erzeugter Code)", m)}</select></label>`;
    if (sug.length && m !== "image") h += `<label class="f"><span>Vorhandenen Inhalt übernehmen</span><select data-qrsug><option value="">– aus anderen Layouts / Druckkarten –</option>${sug.map((x, i) => `<option value="${i}">${esc(x.label)}</option>`).join("")}</select></label>`;
    if (m === "url") h += `<label class="f"><span>Adresse</span><input type="text" data-k="e.qr_text" value="${esc(e.qr_text || "")}" placeholder="www.beispiel.at"></label>`;
    if (m === "text") h += `<label class="f"><span>Text</span><textarea rows="3" data-k="e.qr_text">${esc(e.qr_text || "")}</textarea></label>`;
    if (m === "wifi") {
      const sec = e.qr_security || "WPA";
      h += `<label class="f"><span>Netzwerkname (SSID)</span><input type="text" data-k="e.qr_ssid" value="${esc(e.qr_ssid || "")}"></label>
        <div class="f2"><label class="f"><span>Verschlüsselung</span><select data-k="e.qr_security">${opt("WPA", "WPA/WPA2/WPA3", sec)}${opt("WEP", "WEP", sec)}${opt("nopass", "offen (kein Passwort)", sec)}</select></label>
        ${sec === "nopass" ? "" : `<label class="f"><span>Passwort</span><input type="text" data-k="e.qr_password" value="${esc(e.qr_password || "")}"></label>`}</div>
        <label class="chk"><input type="checkbox" data-k="e.qr_hidden"${e.qr_hidden ? " checked" : ""}>Verstecktes Netzwerk</label>`;
    }
    if (m === "image") {
      h += `<div class="imgprev">${imgSrc(e.src) ? `<img src="${imgSrc(e.src)}" alt="">` : `<span class="hint">Kein Bild</span>`}</div>
        <div class="btns"><button class="btn sm" data-act="pickImg"><svg class="i s"><use href="#i-img"/></svg>Bild wählen …</button></div>
        <p class="hint">Für Codes, die woanders erzeugt wurden (z. B. Bewertungs- oder Zahlungs-Codes). Bild vorher unter Signage → Medien hochladen.</p>`;
    } else {
      h += `<div class="f"><span>Farbe</span>${colorPick("e.color", e.color || "#000000")}</div>
        <div class="f2"><label class="f"><span>Ruhezone (Kästchen)</span>${num("e.qr_margin", e.qr_margin ?? 2, 1, 'min="0" max="8"')}</label>
        <label class="f"><span>Fehlerkorrektur</span><select data-k="e.qr_ecl">${[["L", "niedrig (7 %)"], ["M", "mittel (15 %)"], ["Q", "hoch (25 %)"], ["H", "sehr hoch (30 %)"]].map(([v, n]) => opt(v, n, e.qr_ecl || "M")).join("")}</select></label></div>
        <label class="chk"><input type="checkbox" data-k="e.qr_clear"${e.qr_clear ? " checked" : ""}>Ohne weißen Hintergrund</label>
        <p class="hint">Dunkle Farbe auf hellem Grund scannt am sichersten. Kleinste sinnvolle Größe: etwa 2 cm.${(() => { const t = qrPayload(e); return t ? ` Codierter Inhalt: <code>${esc(t)}</code>` : ""; })()}</p>`;
    }
    return h;
  }
  /* ---------- Direkt-Druck (per IPP über Home Assistant) ---------- */
  const confirmOverflow = async () => !overflow.size || new Promise((res) => {
    const bk = dlg("Achtung: Inhalt wird abgeschnitten", `<p style="margin-top:0"><svg class="i" style="color:var(--ui-warn);vertical-align:-4px"><use href="#i-warn"/></svg> ${esc(overText())} – was nicht mehr auf die Seite passt, fehlt im Ausdruck.</p>`, [
      ["Abbrechen", "", () => res(false)], ["Trotzdem drucken", "primary", () => res(true)]]);
    bk.querySelector("[data-close]").addEventListener("click", () => res(false));
    bk.addEventListener("click", (ev) => { if (ev.target === bk) res(false); });
  });
  const DIRECT_DEFAULT = { copies: 1, sides: "one-sided", color: "color", media_type: "stationery", media_source: "auto" };
  const DIRECT_KEYS = Object.keys(DIRECT_DEFAULT);
  const FALLBACK = {
    "media-type-supported": ["stationery", "stationery-lightweight", "stationery-heavyweight", "cardstock", "photographic-glossy", "photographic-semi-gloss", "photographic-matte", "labels", "envelope"],
    "media-source-supported": ["auto", "tray-1", "tray-2", "manual"],
    "sides-supported": ["one-sided", "two-sided-long-edge", "two-sided-short-edge"],
    "print-color-mode-supported": ["color", "monochrome"],
  };
  const gDirect = () => (SET.direct = SET.direct || {});
  const globalDirect = () => ({ ...DIRECT_DEFAULT, ...(gDirect().defaults || {}) });
  /** Wirksame Einstellungen eines Dokuments: global, einzelne Werte im Dokument überschrieben. */
  const directOpts = (d) => { const r = globalDirect(), o = d.direct || {}; for (const k of DIRECT_KEYS) if (o[k] !== undefined && o[k] !== "") r[k] = o[k]; return r; };
  const ymd = () => today();
  const docFileName = (d) => `${ymd()} ${d.name}${S.lang === "en" ? " (EN)" : ""}`.replace(/[\\/:*?"<>|]+/g, "-");
  async function apiAction(body) {
    const r = await getHass().fetchWithAuth(API + "/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || "HTTP " + r.status);
    return j;
  }
  let PRN = null; // letzte Antwort von printer_info
  async function printerInfo(force) {
    if (PRN && !force && Date.now() - PRN.at < 60000) return PRN;
    try { PRN = { ...(await apiAction({ action: "printer_info", uri: gDirect().uri || "" })), at: Date.now() }; }
    catch (e) { PRN = { error: e.message, at: Date.now(), candidates: [] }; }
    return PRN;
  }
  const supList = (k) => ((PRN && PRN.printer && PRN.printer[k] && PRN.printer[k].length) ? PRN.printer[k] : FALLBACK[k]).filter((v) => typeof v === "string");
  const LABEL = { media_type: mediaTypeLabel, media_source: sourceLabel, sides: (v) => SIDES_DE[v] || v, color: (v) => COLOR_DE[v] || v };
  const SUPKEY = { media_type: "media-type-supported", media_source: "media-source-supported", sides: "sides-supported", color: "print-color-mode-supported" };
  function optSelect(attr, key, cur, inherit) {
    const list = supList(SUPKEY[key]);
    const vals = cur && !list.includes(cur) ? [cur, ...list] : list;
    return `<select ${attr}>${inherit !== undefined ? `<option value="">Standard (${esc(LABEL[key](inherit))})</option>` : ""}${vals.map((v) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(LABEL[key](v))}</option>`).join("")}</select>`;
  }
  /** Druckerzustand als Text + Hinweise. */
  function printerState(info) {
    if (!info) return { cls: "", html: "Drucker wird abgefragt …" };
    if (info.error) return { cls: "err", html: `<b>Drucker nicht erreichbar</b>${esc(info.error)}` };
    const p = info.printer || {}, rs = stateReasons(p["printer-state-reasons"]);
    const errs = rs.filter((r) => r.level === "error"), warns = rs.filter((r) => r.level === "warning");
    const name = p["printer-make-and-model"] || p["printer-name"] || "Drucker";
    const st = STATE_DE[p["printer-state"]] || "";
    const lines = [...errs, ...warns].map((r) => esc(r.text)).join(" · ");
    return { cls: errs.length || p["printer-is-accepting-jobs"] === false ? "err" : warns.length ? "warn" : "", html: `<b>${esc(name)}${st ? ` – ${esc(st)}` : ""}</b>${lines || "Keine Störung gemeldet."}` };
  }
  /** Was laut Drucker in einem Fach liegt (media-col-ready), sonst was wir zuletzt eingelegt haben. */
  function loadedPaper(source) {
    const ready = (PRN && PRN.printer && PRN.printer["media-col-ready"]) || [];
    const hit = ready.find((m) => m && typeof m === "object" && m["media-source"] === source && m["media-type"]);
    const ours = (gDirect().loaded || {})[source];
    return { printer: hit ? hit["media-type"] : "", ours: ours || globalDirect().media_type };
  }
  // A4/Letter/Legal sind die größten Formate des Druckers
  const fitsPrinter = (d) => Math.min(d.w, d.h) <= 216.5 && Math.max(d.w, d.h) <= 356.5;

  async function renderPdf(d, onProgress, shouldStop) {
    await flush();
    const wasDark = desk.classList.contains("dark");
    desk.classList.remove("dark");
    host.classList.add("rasterize");
    let hi = null;
    try {
      hi = await hiResTiles();
      if (hi === false) return null;
      const pages = [...document.querySelectorAll("#pages .page")];
      return await buildPdf(pages, { wMm: d.w, hMm: d.h, dpi: +(gDirect().dpi || 300), fonts: fontList(), title: docFileName(d), onProgress, shouldStop });
    } finally {
      host.classList.remove("rasterize");
      if (wasDark) desk.classList.add("dark");
      if (hi) restoreTiles();
    }
  }

  async function directPrint() {
    const d = doc();
    if (!d.direct || !d.direct.on) return;
    if (!fitsPrinter(d)) { flash(`${d.w} × ${d.h} mm ist größer als A4 – bitte über „Drucken / PDF“`); return; }
    if (!(await confirmOverflow())) return;
    const o = directOpts(d);
    const bk = dlg(`Direkt-Druck: ${esc(d.name)}`, `<div class="pinfo" data-pst>Drucker wird abgefragt …</div>
      <label class="f"><span>Anzahl Kopien</span><input type="number" min="1" max="999" step="1" data-copies value="${+o.copies || 1}" style="width:110px"></label>
      <p class="hint" style="margin-top:-2px">${esc(mediaTypeLabel(o.media_type))} · ${esc(sourceLabel(o.media_source))} · ${esc(COLOR_DE[o.color] || o.color)} · ${esc(SIDES_DE[o.sides] || o.sides)} · ${d.w} × ${d.h} mm${S.lang === "en" ? " · Englisch" : ""}</p>
      <div data-paper></div>
      <p class="hint">Preise gültig am ${esc(fmtDate(S.date))}. Datei: „${esc(docFileName(d))}“</p>`, [
      ["Abbrechen", ""],
      ["Drucken", "primary", (b) => { const n = Math.max(1, Math.min(999, Math.round(+b.querySelector("[data-copies]").value || 1))); runDirect(d, { ...o, copies: n }); }],
    ]);
    const inp = bk.querySelector("[data-copies]");
    inp.focus(); inp.select();
    inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") bk.querySelector('[data-b="1"]').click(); });
    const info = await printerInfo(true);
    if (!bk.isConnected) return;
    const st = printerState(info), box = bk.querySelector("[data-pst]");
    box.className = "pinfo " + st.cls; box.innerHTML = st.html;
    const lp = loadedPaper(o.media_source), want = o.media_type;
    const differs = lp.printer ? lp.printer !== want : lp.ours !== want;
    if (differs) {
      bk.querySelector("[data-paper]").innerHTML = `<div class="pinfo warn"><b>Anderes Papier einlegen</b>Bitte <b style="display:inline">${esc(mediaTypeLabel(want))}</b> in ${esc(sourceLabel(o.media_source))} einlegen${lp.printer ? ` (Drucker meldet dort: ${esc(mediaTypeLabel(lp.printer))})` : ` (zuletzt: ${esc(mediaTypeLabel(lp.ours))})`}.</div>`;
    }
  }

  async function runDirect(d, o) {
    let stop = false;
    const ov = document.createElement("div");
    ov.className = "rbusy";
    ov.innerHTML = `<div><b data-t>Seiten werden für den Druck aufbereitet …</b><progress max="1" value="0"></progress><div class="btns" style="margin-top:10px"><button class="btn sm">Abbrechen</button></div></div>`;
    ov.querySelector("button").onclick = () => { stop = true; };
    const bar = ov.querySelector("progress"), t = ov.querySelector("[data-t]");
    let pdf = null;
    try {
      pdf = await renderPdf(d, (i, n) => { if (!ov.isConnected) host.appendChild(ov); bar.max = n; bar.value = i; t.textContent = `Seite ${Math.min(i + 1, n)} von ${n} wird aufbereitet …`; }, () => stop);
    } catch (e) { ov.remove(); dlg("Direkt-Druck fehlgeschlagen", `<p>Die Seiten konnten nicht aufbereitet werden: ${esc(e.message || String(e))}</p><p class="hint">„Drucken / PDF“ funktioniert weiterhin.</p>`, [["OK", "primary"]]); return; }
    if (!pdf) { ov.remove(); return; }
    if (!ov.isConnected) host.appendChild(ov);
    t.textContent = `An den Drucker senden (${Math.round(pdf.size / 1024)} kB) …`;
    ov.querySelector("button").style.display = "none";
    const fd = new FormData();
    fd.append("options", JSON.stringify({ ...o, uri: gDirect().uri || "", width_mm: d.w, height_mm: d.h, job_name: docFileName(d) }));
    fd.append("pdf", pdf, docFileName(d) + ".pdf");
    let res;
    try {
      const r = await getHass().fetchWithAuth(API + "/print", { method: "POST", body: fd });
      res = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(res.message || "HTTP " + r.status);
    } catch (e) {
      ov.remove();
      dlg("Direkt-Druck fehlgeschlagen", `<p>${esc(e.message)}</p><p class="hint">Drucker eingeschaltet und im Netz? Adresse prüfen unter Dokument → Direkt-Druck → „Drucker & Standardwerte“.</p>`, [["OK", "primary"]]);
      return;
    }
    ov.remove();
    // gedruckt: Zeitpunkt merken, eingelegtes Papier merken
    d.printed = new Date().toISOString();
    save();
    const g = gDirect();
    g.loaded = { ...(g.loaded || {}), [o.media_source]: o.media_type };
    saveSettings();
    const normal = globalDirect().media_type;
    flash(`An den Drucker gesendet: ${o.copies} × „${d.name}“${res.job_id ? ` (Auftrag ${res.job_id})` : ""}`);
    if (o.media_type !== normal) {
      dlg("Danach wieder Normalpapier einlegen", `<p style="margin-top:0">Nach dem Druck bitte wieder <b>${esc(mediaTypeLabel(normal))}</b> in ${esc(sourceLabel(o.media_source))} einlegen.</p>`, [
        ["Später", ""],
        ["Ist erledigt", "primary", () => { g.loaded = { ...(g.loaded || {}), [o.media_source]: normal }; saveSettings(); }],
      ]);
    }
  }

  /** Globale Druckeinstellungen: Drucker, Standardwerte, Auflösung, eingelegtes Papier. */
  async function printSetup() {
    const g = gDirect(), w = { uri: g.uri || "", dpi: g.dpi || 300, ...globalDirect() };
    const body = () => {
      const cands = (PRN && PRN.candidates) || [];
      return `<div class="pinfo ${printerState(PRN).cls}" data-pst>${printerState(PRN).html}</div>
      <label class="f"><span>Drucker-Adresse (IPP)</span><input type="text" data-w="uri" value="${esc(w.uri)}" placeholder="${esc(cands[0] ? cands[0].uri : "ipp://192.168.1.20/ipp/print")}"></label>
      <p class="hint" style="margin-top:-4px">${cands.length ? `Leer = automatisch: ${cands.map((c) => `${esc(c.name)} (${esc(c.uri)})`).join(", ")} – gefunden über die Drucker-Integration in Home Assistant.` : "Kein Drucker in Home Assistant gefunden – Adresse eintragen."}</p>
      <div class="btns" style="margin:0 0 10px"><button class="btn sm" data-test>Verbindung prüfen</button></div>
      <h4>Standardwerte für den Direkt-Druck</h4>
      <div class="f2"><label class="f"><span>Papiersorte (Normalpapier)</span>${optSelect('data-w="media_type"', "media_type", w.media_type)}</label>
      <label class="f"><span>Fach</span>${optSelect('data-w="media_source"', "media_source", w.media_source)}</label></div>
      <div class="f2"><label class="f"><span>Farbe</span>${optSelect('data-w="color"', "color", w.color)}</label>
      <label class="f"><span>Seiten</span>${optSelect('data-w="sides"', "sides", w.sides)}</label></div>
      <div class="f2"><label class="f"><span>Kopien</span><input type="number" min="1" max="999" data-w="copies" value="${+w.copies || 1}"></label>
      <label class="f"><span>Auflösung</span><select data-w="dpi">${[[300, "300 dpi (Standard)"], [600, "600 dpi (feiner, langsamer)"]].map(([v, n]) => `<option value="${v}"${+w.dpi === v ? " selected" : ""}>${n}</option>`).join("")}</select></label></div>
      <p class="hint">Die Papiersorte hier gilt als „Normalpapier“: Druckt ein Dokument auf anderem Papier, kommt vorher „Bitte … einlegen“ und danach „Wieder Normalpapier einlegen“. Die Liste der Papiersorten und Fächer meldet der Drucker selbst${PRN && PRN.printer ? "" : " (Drucker nicht erreicht – allgemeine Liste)"}.</p>`;
    };
    const bk = dlg("Drucker & Standardwerte", body(), [
      ["Abbrechen", ""],
      ["Speichern", "primary", (b) => {
        b.querySelectorAll("[data-w]").forEach((i) => { w[i.dataset.w] = i.value; });
        g.uri = w.uri.trim();
        g.dpi = +w.dpi || 300;
        g.defaults = { copies: Math.max(1, Math.round(+w.copies || 1)), sides: w.sides, color: w.color, media_type: w.media_type, media_source: w.media_source };
        saveSettings(); flash("Druckeinstellungen gespeichert"); inspector();
      }],
    ]);
    const mb = bk.querySelector(".mb");
    const refresh = async () => {
      mb.querySelectorAll("[data-w]").forEach((i) => { w[i.dataset.w] = i.value; });
      const keep = g.uri; g.uri = w.uri.trim();
      await printerInfo(true);
      g.uri = keep;
      if (!bk.isConnected) return;
      mb.innerHTML = body(); bind();
    };
    const bind = () => { mb.querySelector("[data-test]").onclick = refresh; };
    bind();
    if (!PRN || Date.now() - PRN.at > 60000) refresh();
  }

  function directPanel(d) {
    const o = d.direct || {}, g = globalDirect();
    let h = `<h4>Direkt-Druck</h4><label class="chk"><input type="checkbox" data-direct="on"${o.on ? " checked" : ""}>Direkt-Druck für dieses Dokument erlauben</label>`;
    if (!o.on) return h + `<p class="hint">Dann erscheint oben „Direkt-Druck“: ohne Druckdialog an den Drucker, nur die Anzahl Kopien wird abgefragt. Für große Formate (Schaukasten) ausgeschaltet lassen.</p><div class="btns" style="margin:0 0 8px"><button class="btn sm" data-act="printSetup"><svg class="i s"><use href="#i-print"/></svg>Drucker & Standardwerte …</button></div>`;
    if (!fitsPrinter(d)) h += `<div class="pinfo warn">${d.w} × ${d.h} mm ist größer als A4 – der Drucker kann das nicht direkt drucken.</div>`;
    h += `<div class="f2"><label class="f"><span>Kopien (Vorschlag)</span><input type="number" min="1" max="999" data-direct="copies" value="${esc(o.copies ?? "")}" placeholder="${g.copies}"></label>
      <label class="f"><span>Papiersorte</span>${optSelect('data-direct="media_type"', "media_type", o.media_type || "", g.media_type)}</label></div>
      <div class="f2"><label class="f"><span>Fach</span>${optSelect('data-direct="media_source"', "media_source", o.media_source || "", g.media_source)}</label>
      <label class="f"><span>Farbe</span>${optSelect('data-direct="color"', "color", o.color || "", g.color)}</label></div>
      <label class="f"><span>Seiten</span>${optSelect('data-direct="sides"', "sides", o.sides || "", g.sides)}</label>
      <p class="hint">Leer bzw. „Standard“ = globale Einstellung. Das Format (${d.w} × ${d.h} mm) kommt aus dem Dokument.${d.printed ? ` Zuletzt direkt gedruckt: ${esc(new Date(d.printed).toLocaleString("de-AT", { dateStyle: "short", timeStyle: "short" }))}.` : ""}</p>
      <div class="btns" style="margin:0 0 8px"><button class="btn sm" data-act="printSetup"><svg class="i s"><use href="#i-print"/></svg>Drucker & Standardwerte …</button></div>`;
    if (!PRN) printerInfo().then(() => { if (S.tab === "doc" || document.querySelector("[data-direct]")) inspector(); });
    return h;
  }

  function docPanel() {
    const d = doc();
    return `<h3>Dokument</h3><label class="f"><span>Name</span><input type="text" data-k="d.name" value="${esc(d.name)}"></label>
      <h4>Format</h4>
      <label class="f"><span>Vorlage</span><select data-act-sel="preset">${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}"${k === d.preset ? " selected" : ""}>${p.n}</option>`).join("")}</select></label>
      <div class="f2"><label class="f"><span>Breite (mm)</span>${num("d.w", d.w, 1)}</label><label class="f"><span>Höhe (mm)</span>${num("d.h", d.h, 1)}</label></div>
      <div class="f2"><label class="f"><span>Spalten</span>${num("d.cols", d.cols, 1, 'min="1" max="8"')}</label><label class="f"><span>Spaltenabstand (mm)</span>${num("d.colGap", d.colGap, 0.5)}</label></div>
      <label class="chk"><input type="checkbox" data-k="d.rules"${d.rules ? " checked" : ""}>Trennlinien zwischen Spalten (werden gedruckt)</label>
      <label class="chk"><input type="checkbox" data-k="d.folds"${d.folds ? " checked" : ""}>Falzlinien anzeigen (nur Vorschau)</label>
      <label class="f"><span>Zeilenabstand (Faktor der Schriftgröße)</span>${num("d.lh", d.lh || 1.28, 0.02, 'min="0.9" max="2"')}</label>
      <h4>Seitenränder (mm)</h4>
      <div class="f4">${[["t", "Oben"], ["r", "Rechts"], ["b", "Unten"], ["l", "Links"]].map(([k, n]) => `<label class="f"><span>${n}</span>${num("d.margin." + k, d.margin[k], 1)}</label>`).join("")}</div>
      <p class="hint">Freie Flächen (Titelseite, Rückseite) sind randlos und ignorieren die Ränder.</p>
      <h4>Block-Abstände (Standard, mm)</h4>
      ${boxFields("d", d.box || {}, {})}
      <p class="hint">Gilt für alle Blöcke im Fließtext (Gerichte, Preislisten, Weine, Hinweise …). Einzelne Blöcke können das unter „Auswahl“ überschreiben. Zum Prüfen: „Abstände“ in der Leiste über der Vorschau.</p>
      ${imBlock("d", d.im || {}, {})}
      <h4>Tags</h4>
      <p class="hint" style="margin-top:0">Welche Tags der Produkte neben dem Namen gedruckt werden (Gerichte, Preislisten, Weine). Einzelne Blöcke können sie ausblenden. Farbe, Symbol und englischer Text: Signage → Einstellungen → Tags.</p>
      ${(() => { const on = docTags(), all = usedTags(DATA.items); return all.length ? `<div class="plist">${all.map((x) => { const st = tagStyle(DATA.settings, x.t);
        return `<label><input type="checkbox" data-dtag="${esc(x.key)}"${on.has(x.key) ? " checked" : ""}><span class="tag" style="margin-left:0${st.color ? `;color:${esc(st.color)}` : ""}">${tagIconSvg(st)}${esc(x.t)}</span><small>${x.n}</small></label>`; }).join("")}</div>` : `<p class="hint">Noch keine Tags an Produkten.</p>`; })()}
      <label class="chk"><input type="checkbox" data-k="d.tagIcons"${d.tagIcons ? " checked" : ""}>Symbol vor dem Text drucken</label>
      <label class="f"><span>Position</span><select data-k="d.tagPos"><option value="">Direkt nach dem Namen</option><option value="right"${d.tagPos === "right" ? " selected" : ""}>Rechtsbündig (vor Größe/Preis)</option></select></label>
      <h4>Drucken</h4>
      <label class="f"><span>Auflösung der Signage-Layouts</span><select data-k="d.dpi">${[[300, "300 dpi (Standard)"], [600, "600 dpi"], [1200, "1200 dpi (sehr große Dateien, langsam)"]].map(([v, n]) => `<option value="${v}"${+(d.dpi || 300) === v ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <p class="hint" style="margin-top:-4px">Blöcke „Signage-Layout“ werden vor dem Drucken in dieser Auflösung gerendert (Fotos in Originalgröße). Die Vorschau nutzt 150 dpi.</p>
      <p class="hint top">„Drucken / PDF“ öffnet den Druckdialog des Browsers. Für eine PDF-Datei als Ziel „Als PDF speichern“ wählen, Ränder „Keine“, Skalierung 100 % und „Hintergrundgrafiken“ einschalten. Der Dateiname ist schon vorgeschlagen (Datum + Dokumentname).</p>
      ${directPanel(d)}
      <p class="hint top">Duplizieren, Löschen, Export und Import: in der Dokumentliste (Pfeil links oben).</p>`;
  }
  function styPanel() {
    const d = doc();
    let h = `<h3>Textstile</h3><p class="hint" style="margin-top:-4px">Gilt für alle Texte dieses Typs im ganzen Dokument „${esc(d.name)}“. Abstände in mm.</p>`;
    h += Object.entries(STY).map(([k, [n]]) => {
      const s = d.styles[k];
      return `<details class="sty" data-sty="${k}"${S.openSty === k ? " open" : ""}><summary><span class="sw" style="background:${swatch(s.color)}"></span>${n}<span class="v">${fmtN(s.size)} pt</span></summary><div class="in">
        <div class="f"><span>Größe (pt)</span><div class="sizerow"><input type="range" min="3" max="30" step="0.1" data-k="s.${k}.size" value="${s.size}">${num(`s.${k}.size`, s.size, 0.1, 'min="1" max="200"')}</div></div>
        <label class="f"><span>Schrift</span>${fontSel(`s.${k}.font`, s.font)}</label><div class="f"><span>Farbe</span>${colorPick(`s.${k}.color`, s.color)}</div>
        ${k === "tag" ? `<label class="f"><span>Schreibweise</span><select data-k="s.tag.tcase"><option value="lower"${!s.upper && s.case !== "asis" ? " selected" : ""}>klein (vegan)</option><option value="asis"${!s.upper && s.case === "asis" ? " selected" : ""}>wie eingegeben (Vegan)</option><option value="upper"${s.upper ? " selected" : ""}>GROSS (VEGAN)</option></select></label>
        <label class="chk"><input type="checkbox" data-k="s.tag.frame"${s.frame !== false ? " checked" : ""}>Rahmen</label>
        <p class="hint">Die Farbe gilt für Tags ohne eigene Farbe (Tag-Farben: Signage → Einstellungen → Tags).</p>` : `<div class="f2"><label class="f"><span>Abstand vor</span>${num(`s.${k}.before`, s.before, 0.1)}</label><label class="f"><span>Abstand nach</span>${num(`s.${k}.after`, s.after, 0.1)}</label></div>
        <label class="chk"><input type="checkbox" data-k="s.${k}.upper"${s.upper ? " checked" : ""}>Großbuchstaben</label>`}
        ${k === "name" ? `<p class="hint">Abstand nach = Abstand zwischen den Gerichten.</p>` : k === "item" ? `<p class="hint">Abstand nach = Zeilenabstand in Preislisten.</p>` : ""}
      </div></details>`;
    }).join("");
    const used = (k) => d.blocks.reduce((n, b) => n + (b.els || []).filter((x) => x.sty === k).length, 0);
    h += `<h4>Textfelder</h4><p class="hint keep" style="margin-top:0">Für Texte auf freien Flächen und im Kopfbereich (Titelseite, Rückseite …). Ein Textfeld wählt seinen Stil unter „Auswahl“ und kann dort einzelne Werte überschreiben.</p>`;
    h += Object.entries(TXS).map(([k, n]) => {
      const s = d.styles[k], u = used(k);
      return `<details class="sty" data-sty="${k}"${S.openSty === k ? " open" : ""}><summary><span class="sw" style="background:${swatch(s.color)}"></span>${n}<small style="margin-left:6px;color:var(--ui-muted)">${u ? u + "×" : ""}</small><span class="v">${fmtN(s.size)} pt</span></summary><div class="in">
        <div class="f"><span>Größe (pt)</span><div class="sizerow"><input type="range" min="3" max="80" step="0.1" data-k="s.${k}.size" value="${s.size}">${num(`s.${k}.size`, s.size, 0.1, 'min="1" max="400"')}</div></div>
        <label class="f"><span>Schrift</span>${fontSel(`s.${k}.font`, s.font)}</label><div class="f"><span>Farbe</span>${colorPick(`s.${k}.color`, s.color)}</div>
        <div class="f2"><label class="f"><span>Laufweite (em)</span>${num(`s.${k}.ls`, s.ls || 0, 0.01)}</label><label class="f"><span>Zeilenhöhe</span>${num(`s.${k}.lh`, s.lh || 1.45, 0.05, 'min="0.8"')}</label></div>
        <label class="chk"><input type="checkbox" data-k="s.${k}.upper"${s.upper ? " checked" : ""}>Großbuchstaben</label>
      </div></details>`;
    }).join("");
    h += `<p class="hint top">Weitere Schriften in der Signage unter Einstellungen → Schriften hochladen.</p>`;
    h += `<div class="btns" style="margin-top:12px"><button class="btn sm" data-act="resetSty"><svg class="i s"><use href="#i-reset"/></svg>Alle Textstile auf Standard</button></div>`;
    return h;
  }
  function setPath(obj, path, v) {
    const ks = path.split(".");
    let o = obj;
    for (const k of ks.slice(0, -1)) o = o[k] = o[k] || {};
    const last = ks[ks.length - 1];
    if (v === "" || v === false) delete o[last]; else o[last] = v;
  }
  function bindInputs(root) {
    const d = doc(), b = d.blocks.find((x) => x.id === S.sel), e = b && b.els && b.els.find((x) => x.id === S.el);
    root.querySelectorAll("details.sty").forEach((x) => x.addEventListener("toggle", () => {
      if (!x.isConnected) return; // verspätetes Ereignis eines bereits ersetzten Abschnitts
      if (x.open) { S.openSty = x.dataset.sty; root.querySelectorAll("details.sty").forEach((o) => o !== x && (o.open = false)); }
    }));
    root.querySelectorAll("[data-ex]").forEach((inp) => inp.addEventListener("change", () => {
      const ex = new Set(b.exclude || []);
      if (inp.checked) ex.delete(inp.dataset.ex); else ex.add(inp.dataset.ex);
      if (ex.size) b.exclude = [...ex]; else delete b.exclude;
      save(); renderPages(); renderOutline(); inspector();
    }));
    root.querySelectorAll("[data-dtag]").forEach((inp) => inp.addEventListener("change", () => {
      const on = docTags();
      if (inp.checked) on.add(inp.dataset.dtag); else on.delete(inp.dataset.dtag);
      d.tags = [...on]; // leere Liste bleibt stehen (= keine Tags), fehlt sie, wird das Dokument übernommen (migrateTags)
      save(); renderPages(); renderOutline();
    }));
    root.querySelectorAll("[data-direct]").forEach((inp) => inp.addEventListener("change", () => {
      const k = inp.dataset.direct, dd = (d.direct = d.direct || {});
      if (k === "on") dd.on = inp.checked;
      else if (k === "copies") { if (inp.value === "") delete dd.copies; else dd.copies = Math.max(1, Math.round(+inp.value || 1)); }
      else if (inp.value === "") delete dd[k]; else dd[k] = inp.value;
      save(); syncTop(); if (k === "on") inspector();
    }));
    root.querySelectorAll("[data-qrsug]").forEach((sl) => sl.addEventListener("change", () => {
      const x = qrSuggestions({ layouts: DATA.layouts, print_docs: Object.values(DOCS) }).filter((o) => qrPayload(o.fields) !== qrPayload(e))[+sl.value];
      if (!x || !e) return;
      for (const k of QR_FIELDS) delete e[k];
      Object.assign(e, x.fields);
      save(); renderPages(); renderOutline(); inspector();
    }));
    // Textfeld mit Textstil: nach dem Ändern eines Werts die Markierung „eigener Wert“ aktualisieren
    root.querySelectorAll('[data-k^="e."]:not([data-k^="e.text"])').forEach((inp) => inp.addEventListener("change", () => { if (e && e.sty) setTimeout(inspector); }));
    root.querySelectorAll("[data-k]").forEach((inp) => {
      const evn = ["range", "text", "number", "color"].includes(inp.type) || inp.tagName === "TEXTAREA" ? "input" : "change";
      inp.addEventListener(evn, () => {
        const k = inp.dataset.k;
        let v = inp.type === "checkbox" ? inp.checked : inp.value;
        if (inp.hasAttribute("data-color") && v === "custom") v = inp.parentElement.querySelector("input[type=color]").value;
        if ((inp.type === "number" || inp.type === "range") && k[0] !== "r") v = v === "" ? 0 : +v;
        const [scope, ...rest] = k.split("."), path = rest.join(".");
        if (k === "src") { if (v === "ids") { b.ids = blockItems(b).filter((i) => !i.gap).map((i) => i.id); delete b.exclude; delete b.range; } else delete b.ids; }
        else if (scope === "r") {
          const from = Math.max(0, (+root.querySelector('[data-k="r.from"]').value || 1) - 1), to = root.querySelector('[data-k="r.to"]').value;
          if (!from && !to) delete b.range; else b.range = [from, to ? +to : 9999];
        }
        else if (scope === "b") {
          if (path === "t" || path === "k") b[path] = v;
          else if (path === "cat") { b.cat = v; delete b.exclude; delete b.range; }
          else if (b.t === "tent" && path === "ttag") {
            // Freitext, der nur der alte Tag-Name bzw. der frühere Platzhalter „Text“ war, macht dem neuen Tag Platz
            const oldSt = tentTag(b), olds = new Set(["Text", b.ttag, oldSt.en].filter(Boolean));
            for (const l of ["de", "en"]) if (b.text && olds.has(String(b.text[l] || "").trim())) delete b.text[l];
            if (b.text && !b.text.de && !b.text.en) delete b.text;
            setPath(b, path, v);
          }
          else setPath(b, path, v);
          if (b.title && !b.title.de && !b.title.en) delete b.title;
          if (b.cl && !b.cl.de && !b.cl.en) delete b.cl;
        }
        else if (scope === "e") {
          if (path.startsWith("text")) e.text[path.split(".")[1]] = v;
          else if (e.sty && ["fs", "ls", "lh"].includes(path) && inp.value === "") delete e[path];
          else if (path === "ls" || path === "upper" || path === "lh") e[path] = v;
          else setPath(e, path, v);
        }
        else if (scope === "d") { if (["rules", "folds", "tagIcons"].includes(path)) d[path] = v; else setPath(d, path, v); if (path === "cols") d.cols = Math.max(1, Math.min(8, Math.round(v) || 1)); }
        else if (scope === "s") {
          const [sk, prop] = path.split(".");
          if (prop === "tcase") { d.styles[sk].upper = v === "upper"; if (v === "asis") d.styles[sk].case = "asis"; else delete d.styles[sk].case; }
          else d.styles[sk][prop] = v;
          root.querySelectorAll(`[data-k="${k}"]`).forEach((o) => { if (o !== inp && o.type !== "checkbox" && !(o.tagName === "SELECT" && prop === "color")) o.value = prop === "color" && o.type === "color" ? swatch(v) : v; });
          const sum = root.querySelector(`details[data-sty="${sk}"] summary`);
          if (sum) { sum.querySelector(".v").textContent = fmtN(d.styles[sk].size) + " pt"; sum.querySelector(".sw").style.background = swatch(d.styles[sk].color); }
          if (prop === "color" && inp.type === "color") { const s = inp.parentElement.querySelector("select"); if (s) s.value = "custom"; }
        }
        if (scope === "e" && path === "color") {
          if (inp.type === "color") { const s = inp.parentElement.querySelector("select"); if (s) s.value = "custom"; }
          else { const c = inp.parentElement.querySelector("input[type=color]"); if (c) c.value = swatch(v); }
        }
        if (inp.type === "color") {
          const t = root.querySelector(`[data-hex="${k}"]`), r = root.querySelector(`[data-rgb="${k}"]`);
          if (t && document.activeElement !== t) t.value = v;
          if (r) r.textContent = "RGB " + rgbOf(v);
        }
        save(); renderPages(); renderOutline();
        if (scope === "e" && ["qr_mode", "qr_security"].includes(path)) inspector();
        if (k === "b.bi") inspector();
        if (evn === "change" && inp.tagName === "SELECT" && (k === "src" || scope === "b" || scope === "d" || ((scope === "s" || scope === "e") && inp.hasAttribute("data-color")))) inspector();
      });
    });
    bindOpts(root, { b, d }, (re) => { save(); renderPages(); renderOutline(); if (re) inspector(); });
    const colorInput = (k) => root.querySelector(`input[type=color][data-k="${k}"]`);
    const applyColor = (k, hex) => { const c = colorInput(k); if (c) { c.value = hex; c.dispatchEvent(new Event("input")); } };
    root.querySelectorAll("[data-hex]").forEach((t) => {
      const go = () => { const hex = parseColor(t.value); t.style.borderColor = hex || !t.value ? "" : "var(--ui-err)"; if (hex) applyColor(t.dataset.hex, hex); };
      t.addEventListener("change", go);
      t.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
      t.addEventListener("input", () => { if (/^#[0-9a-f]{6}$/i.test(t.value.trim())) go(); });
    });
    root.querySelectorAll("[data-sw]").forEach((bt) => { bt.onclick = () => applyColor(bt.dataset.sw, bt.dataset.v); });
    const ps = root.querySelector("[data-act-sel=preset]");
    if (ps) ps.onchange = () => {
      const p = PRESETS[ps.value];
      Object.assign(d, { preset: ps.value, w: p.w, h: p.h, cols: p.cols, colGap: p.colGap ?? 8, rules: !!p.rules, folds: !!p.folds, margin: { ...p.margin } });
      if (p.lh) d.lh = p.lh;
      render();
    };
    const es = root.querySelector("[data-elsty]");
    if (es && e) es.onchange = () => {
      if (es.value) { e.sty = es.value; for (const [k] of TX_PROPS) delete e[k]; } // Stil übernehmen: eigene Werte weg
      else { const cur = elStyle(e); for (const [k] of TX_PROPS) e[k] = cur[k]; delete e.sty; } // Werte bleiben als eigene stehen
      render();
    };
    const iv = root.querySelector("[data-insvar]");
    if (iv) iv.onchange = () => { if (!iv.value) return; insVar(e || b, iv.value); iv.value = ""; render(); };
    const ai = root.querySelector("[data-act-sel=addId]");
    if (ai) ai.onchange = () => { if (ai.value) { b.ids.push(ai.value); render(); } };
    root.querySelectorAll("[data-pick]").forEach((r) => { r.onclick = () => select(S.sel, r.dataset.pick, true); });
    root.querySelectorAll("[data-act]").forEach((btn) => { btn.onclick = () => {
      const a = btn.dataset.act;
      if (a === "del") { d.blocks.splice(d.blocks.indexOf(b), 1); S.sel = null; }
      else if (a === "dupBlock") { dupBlock(b); return; }
      else if (a === "prodDlg") { prodDlg(b); return; }
      else if (a === "addText") { const ne = { id: newId("e"), k: "text", x: 10, y: 20, w: 80, text: { de: "Neuer Text", en: "" }, sty: "tx_body", align: "left", ...(b.t === "header" ? { color: "white" } : {}) }; b.els.push(ne); S.el = ne.id; }
      else if (a === "addImg") { const ne = { id: newId("e"), k: "img", src: "", x: 10, y: 4, w: 30 }; b.els.push(ne); S.el = ne.id; render(); pickMedia((id) => { ne.src = id; render(); }); return; }
      else if (a === "printSetup") { printSetup(); return; }
      else if (a === "addQr") { const ne = { id: newId("e"), k: "qr", qr_mode: "url", qr_text: "", x: 10, y: 10, w: 25 }; b.els.push(ne); S.el = ne.id; }
      else if (a === "pickImg") { pickMedia((id) => { e.src = id; render(); }); return; }
      else if (a === "pickDark") { pickMedia((id) => { e.srcDark = id; render(); }); return; }
      else if (a === "noDark") delete e.srcDark;
      else if (a === "resetBox") delete b.box;
      else if (a === "resetTpl") applyTpl(b, true);
      else if (a === "saveTpl") {
        const tp = {}; for (const k of TPL_KEYS) if (b[k] !== undefined && b[k] !== "") tp[k] = clone(b[k]);
        if (b.text && (b.t === "note" || b.t === "head" || b.t === "rec") && tplOf(b.t).text) tp.text = tplOf(b.t).text;
        setTplSet(curFmt(), { ...tplStored(curFmt()), [b.t]: tp }); saveSettings(); flash(`Vorlage „${TYPES[b.t].n}“ für ${fmtName(curFmt())} gespeichert`); return;
      }
      else if (a === "lockRatio") {
        if (btn.checked) { delete e.free; delete e.h; }
        else { const n = document.querySelector(`.el[data-el="${e.id}"]`); e.free = true; e.h = Math.max(3, Math.round((n ? n.offsetHeight / MM : e.w) * 2) / 2); }
      }
      else if (a === "centerX") { const hostEl = document.querySelector(`.free[data-id="${b.id}"]`); if (hostEl) e.x = Math.round((hostEl.clientWidth / MM - e.w) / 2 * 10) / 10; }
      else if (a === "centerY") {
        const hostEl = document.querySelector(`.free[data-id="${b.id}"]`), n = document.querySelector(`.el[data-el="${e.id}"]`);
        if (hostEl && n) e.y = Math.round((hostEl.clientHeight - n.offsetHeight) / 2 / MM * 10) / 10;
      }
      else if (a === "insVar") insVar(e || b, btn.dataset.v);
      else if (a === "align") e.align = btn.dataset.v;
      else if (a === "elStyReset") { for (const [k] of TX_PROPS) delete e[k]; }
      else if (a === "dupEl") { const ne = clone(e); ne.id = newId("e"); ne.y += 8; b.els.push(ne); S.el = ne.id; }
      else if (a === "delEl") { b.els = b.els.filter((x) => x !== e); S.el = null; }
      else if (a === "rmId") b.ids.splice(+btn.dataset.i, 1);
      else if (a === "mvId") { const i = +btn.dataset.i; if (i > 0) b.ids.splice(i - 1, 0, ...b.ids.splice(i, 1)); }
      else if (a === "addGap") b.ids.push("|");
      else if (a === "resetSty") d.styles = stylesOf(d.preset);
      render();
    }; });
  }

  /* ---------- Bildauswahl aus der Medienbibliothek ---------- */
  function dlg(title, body, buttons, wide) {
    const back = document.createElement("div");
    back.className = "modal-back";
    back.innerHTML = `<div class="modal"${wide ? ` style="width:calc(100vw - 40px);max-width:none"` : ""}><div class="mh"><b>${title}</b><button class="btn sm" data-close><svg class="i s"><use href="#i-x"/></svg></button></div><div class="mb">${body}</div>
      ${buttons.length ? `<div class="mf">${buttons.map(([l, cls], i) => `<button class="btn ${cls || ""}" data-b="${i}">${l}</button>`).join("")}</div>` : ""}</div>`;
    const close = () => back.remove();
    back.addEventListener("click", (ev) => { if (ev.target === back) close(); });
    back.querySelector("[data-close]").onclick = close;
    back.querySelectorAll("[data-b]").forEach((bt) => { bt.onclick = () => { const r = buttons[+bt.dataset.b][2]; if (!r || r(back) !== false) close(); }; });
    host.appendChild(back);
    return back;
  }

  /* ---------- Vorlagen-Editor: wie sehen neu eingefügte Blöcke aus ---------- */
  let tplSample = null;
  function sampleBlock(t, tp, catId) {
    const cats = DATA.categories.slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    const withItems = (pred) => cats.find((c) => pred(c) && itemsOf(c.id).length >= 2) || cats.find((c) => itemsOf(c.id).length) || {};
    let b;
    if (catId && ["dishes", "list", "wine"].includes(t) && cats.some((c) => c.id === catId)) b = { t, cat: catId };
    else if (t === "dishes") b = { t, cat: withItems((c) => c.type !== "drink" && itemsOf(c.id).some((i) => i.description)).id, range: [0, 3] };
    else if (t === "list") b = { t, cat: withItems((c) => c.type === "drink").id, range: [0, 4] };
    else if (t === "wine") { const ws = DATA.items.filter((i) => active(i) && i.origin).slice(0, 2); b = ws.length ? { t, ids: ws.map((i) => i.id), title: { de: "Weine", en: "Wines" } } : { t, cat: withItems(() => true).id, range: [0, 2] }; }
    else if (t === "hl") { const its = DATA.items.filter((i) => active(i) && mediaById[i.image_id]).slice(0, 2); b = { t, ids: (its.length ? its : DATA.items.filter(active).slice(0, 2)).map((i) => i.id) }; }
    else if (t === "rec") { const it = DATA.items.find((i) => active(i)); b = { t, item: it ? it.id : "", text: { de: "Dazu empfehlen wir …", en: "" } }; }
    else if (t === "note") b = { t, text: { de: "Hinweis", en: "" } };
    else b = { t, text: { de: "Zwischenüberschrift", en: "" } };
    b.id = "tplsample";
    for (const k of TPL_KEYS) if (tp[k] !== undefined && tp[k] !== "") b[k] = clone(tp[k]);
    if (tp.text && (tp.text.de || tp.text.en)) b.text = clone(tp.text);
    return b;
  }
  function tplEditor() {
    const g = curFmt(), dflt = Object.fromEntries(TPL_TYPES.filter((t) => DEF_TPL[t]).map((t) => [t, defTpl(t, g)]));
    const work = { ...dflt, ...clone(tplStored(g)) };
    const same = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});
    let cur = (S.sel && TPL_TYPES.includes((doc().blocks.find((x) => x.id === S.sel) || {}).t)) ? doc().blocks.find((x) => x.id === S.sel).t : "dishes";
    const back = dlg(`Block-Vorlagen – ${fmtName(g)}`, `<div class="tpl"><div class="tpl-l"></div><div class="tsp" data-c="c1"></div><div class="tpl-m"></div><div class="tsp" data-c="c2"></div><div class="tpl-r"><div class="tpl-cat"></div><div class="tpl-pv"></div></div></div>`, [
      ["Abbrechen"],
      ["Speichern", "primary", () => { for (const k of Object.keys(work)) if (dflt[k] ? same(work[k], dflt[k]) : !Object.keys(work[k]).length) delete work[k]; setTplSet(g, work); saveSettings(); flash("Vorlagen gespeichert"); }],
    ], true);
    const L = back.querySelector(".tpl-l"), M = back.querySelector(".tpl-m"), PV = back.querySelector(".tpl-pv"), G = back.querySelector(".tpl");
    const CB = back.querySelector(".tpl-cat"), pvCat = {};
    // Auswahl der Beispiel-Kategorie über der Vorschau (nur für die Vorschau, wird nicht gespeichert)
    const catBar = () => {
      if (CB.dataset.t === cur) return;
      CB.dataset.t = cur;
      if (!["dishes", "list", "wine"].includes(cur)) { CB.innerHTML = ""; return; }
      const cats = DATA.categories.slice().sort((a, c) => (a.sort ?? 0) - (c.sort ?? 0)).filter((c) => itemsOf(c.id).length);
      CB.innerHTML = `<label class="f tpl-catf"><span>Beispiel-Kategorie</span><select><option value="">Automatisch</option>${cats.map((c) => `<option value="${esc(c.id)}"${pvCat[cur] === c.id ? " selected" : ""}>${esc(c.name || c.id)}</option>`).join("")}</select></label>`;
      CB.querySelector("select").onchange = (ev) => { pvCat[cur] = ev.target.value; preview(); };
    };
    // Spaltenbreiten (ziehbar, gemerkt)
    let cw = {}; try { cw = JSON.parse(localStorage.getItem("signage-print-tplcols") || "{}"); } catch (e) { cw = {}; }
    const applyCw = () => { if (cw.c1) G.style.setProperty("--c1", cw.c1 + "px"); if (cw.c2) G.style.setProperty("--c2", cw.c2 + "px"); };
    applyCw();
    back.querySelectorAll(".tsp").forEach((sp) => sp.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); sp.setPointerCapture(ev.pointerId); sp.classList.add("drag");
      const k = sp.dataset.c, prev = sp.previousElementSibling, x0 = ev.clientX, w0 = prev.getBoundingClientRect().width;
      const mv = (e2) => { cw[k] = Math.max(160, Math.min(900, Math.round(w0 + e2.clientX - x0))); applyCw(); };
      const up = () => { sp.classList.remove("drag"); sp.removeEventListener("pointermove", mv); sp.removeEventListener("pointerup", up); try { localStorage.setItem("signage-print-tplcols", JSON.stringify(cw)); } catch (e) { /* egal */ } preview(); };
      sp.addEventListener("pointermove", mv); sp.addEventListener("pointerup", up);
    }));
    const preview = () => {
      const tp = work[cur] || {}, d = doc();
      catBar();
      tplSample = sampleBlock(cur, tp, pvCat[cur]);
      // echte Spaltenbreite und derselbe Zoom wie in der Hauptansicht – sieht aus wie auf der Seite
      const w = Math.max(20, (d.w - d.margin.l - d.margin.r - (d.cols - 1) * d.colGap) / d.cols);
      PV.innerHTML = `<div class="page" style="width:${w + 8}mm;height:auto;line-height:${d.lh || 1.28}"><div class="cols" style="padding:4mm"><div class="col"><div class="body" style="overflow:visible">${tplSample.half ? `<div class="halves"><div>${tplSample.half === "L" ? blk(tplSample) : ""}</div><div>${tplSample.half === "R" ? blk(tplSample) : ""}</div></div>` : blk(tplSample)}</div></div></div></div>`;
      PV.style.zoom = S.zoom;
      alignCols(PV);
      wrapDesc(PV);
      drawVLines(PV);
      drawGuides(PV);
    };
    const list = () => {
      L.innerHTML = TPL_TYPES.map((t) => `<button class="row${t === cur ? " on" : ""}" data-tt="${t}"><svg class="i s"><use href="#${TYPES[t].i}"/></svg><span class="t">${TYPES[t].n}</span>${same(work[t], dflt[t]) ? "" : `<span class="m">angepasst</span>`}</button>`).join("");
      L.querySelectorAll("[data-tt]").forEach((bt) => { bt.onclick = () => { cur = bt.dataset.tt; form(); }; });
    };
    const form = () => {
      const tp = work[cur] || (work[cur] = {});
      list();
      let h = `<h3 style="margin-top:0">${TYPES[cur].n}</h3><p class="hint">So wird ein neu eingefügter Block dieser Art in Dokumenten im Format „${esc(fmtName(g))}“ angelegt. Bestehende Blöcke ändern sich nicht – dort „Auf Standard zurücksetzen“. Vorschau in Spaltenbreite und Zoom des aktuellen Dokuments.</p>`;
      if (["rec", "note", "head"].includes(cur)) h += `<label class="f"><span>Standardtext DE</span><input type="text" data-tx="de" value="${esc(tp.text?.de || "")}" placeholder="${esc(sampleBlock(cur, {}).text.de)}"></label><label class="f"><span>Standardtext EN</span><input type="text" data-tx="en" value="${esc(tp.text?.en || "")}"></label>`;
      h += optFields(cur, tp, "t");
      h += boxSec("t", tp, "Abstände (mm)");
      h += `<p class="hint">Leer = Block-Abstände des Dokuments. Textgrößen und Abstände der Texte selbst: Reiter „Textstile“.</p>`;
      const nAll = doc().blocks.filter((x) => x.t === cur).length;
      h += `<div class="btns endsec" style="margin-top:10px"><button class="btn sm" data-treset title="Eingebaute Standardwerte dieser Blockart"><svg class="i s"><use href="#i-reset"/></svg>Eingebauter Standard</button><button class="btn sm" data-tall${nAll ? "" : " disabled"} title="Alle ${nAll} Blöcke dieser Art im Dokument „${esc(doc().name)}“ auf diese Vorlage setzen. Blöcke mit eigenen Einstellungen (abweichend von der bisherigen Vorlage) werden aufgelistet und nur nach Bestätigung geändert. Kategorie, Produkte und Texte bleiben."><svg class="i s"><use href="#i-tpl"/></svg>Auf alle Blöcke anwenden (${nAll})</button></div>`;
      M.innerHTML = h;
      tidy(M);
      bindOpts(M, { t: tp }, (re) => { if (re) form(); else { preview(); list(); } });
      M.querySelectorAll("[data-tx]").forEach((inp) => inp.addEventListener("input", () => {
        tp.text = { ...(tp.text || {}), [inp.dataset.tx]: inp.value };
        if (!tp.text.de && !tp.text.en) delete tp.text;
        preview();
      }));
      M.querySelector("[data-treset]").onclick = () => { work[cur] = clone(dflt[cur] || {}); form(); };
      M.querySelector("[data-tall]").onclick = () => applyTplAll(cur, work[cur] || {});
      preview();
    };
    PV.addEventListener("mousemove", (e) => guideInfo(e, true));
    PV.addEventListener("mouseleave", () => guideInfo(null));
    const obs = new MutationObserver(() => { if (!back.isConnected) { tplSample = null; guideInfo(null); obs.disconnect(); } });
    obs.observe(host, { childList: true });
    form();
  }

  // Vorlage auf alle Blöcke einer Art anwenden. Blöcke, die von der bisherigen Vorlage abweichen (manuell
  // eingestellt, z. B. engere Abstände bei Pizza), werden nur nach ausdrücklicher Bestätigung je Einstellung geändert.
  const TPL_LABEL = { box: "Block-Abstände", im: "Abstand je Produkt", desc: "Beschreibungen", flow: "Umbruch", sub: "Kategorie-Untertitel", subPos: "Untertitel-Position",
    bold: "Namen fett", tagx: "Ausgeblendete Tags", tpos: "Position der Tags", bottom: "Am Ende ausrichten", half: "Breite", rh: "Höhe je Produkt", bg: "Hintergrund", ac: "Akzent",
    side: "Foto-Seite", iw: "Fotobreite", fs: "Schriftgröße Name", fsC: "Schriftgröße Kategorie", fsD: "Schriftgröße Beschreibung", fsP: "Schriftgröße Preis", noCat: "Kategoriezeile ausblenden", gap: "Abstand dazwischen" };
  const BOXN = { mt: "außen oben", mr: "außen rechts", mb: "außen unten", ml: "außen links", pt: "innen oben", pr: "innen rechts", pb: "innen unten", pl: "innen links", t: "vor", b: "nach", g: "zwischen" };
  const tplVal = (v) => v === undefined || v === "" ? "Standard" : v === true ? "ja" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? (Object.entries(v).map(([k, x]) => `${BOXN[k] || k} ${fmtN(x)}`).join(", ") || "Standard") : String(v).replace(".", ",");
  const tplNorm = (v) => v === undefined || v === "" || v === false || (typeof v === "object" && v && !Object.keys(v).length) ? null : v;
  const sameV = (a, b) => JSON.stringify(tplNorm(a)) === JSON.stringify(tplNorm(b));
  function applyTplAll(t, tpNew) {
    const tpOld = tplOf(t), bs = doc().blocks.filter((x) => x.t === t);
    const setK = (x, k) => { if (tplNorm(tpNew[k]) === null) delete x[k]; else x[k] = clone(tpNew[k]); };
    const plain = [], own = [];
    for (const x of bs) {
      const diff = TPL_OVR.filter((k) => !sameV(x[k], tpOld[k]) && !sameV(x[k], tpNew[k]));
      (diff.length ? own : plain).push([x, diff]);
    }
    const done = (nOwn) => {
      save(); renderPages(); renderOutline(); inspector();
      flash(`Vorlage angewendet: ${plain.length} Block/Blöcke${nOwn ? `, dazu ${nOwn} Einstellung(en) in angepassten Blöcken` : ""}`);
    };
    // Blöcke ohne eigene Einstellungen: komplett auf die neue Vorlage
    for (const [x] of plain) for (const k of TPL_OVR) setK(x, k);
    if (!own.length) { done(0); return; }
    // angepasste Blöcke: nur Einstellungen, die dort nicht überschrieben sind, automatisch; der Rest auf Nachfrage
    for (const [x, diff] of own) for (const k of TPL_OVR) if (!diff.includes(k)) setK(x, k);
    save(); renderPages(); renderOutline(); inspector();
    const body = `<p style="margin-top:0"><svg class="i" style="color:var(--ui-warn);vertical-align:-4px"><use href="#i-warn"/></svg> ${own.length} Block/Blöcke haben eigene Einstellungen, die von der bisherigen Vorlage abweichen. Diese bleiben erhalten – außer du hakst sie hier an.</p>
      ${plain.length ? `<p class="hint">${plain.length} Block/Blöcke ohne eigene Einstellungen wurden bereits übernommen.</p>` : ""}
      ${own.map(([x, diff], i) => `<div class="ovr"><b>${esc(blockLabel(x))}</b>${diff.map((k) => `<label class="chk"><input type="checkbox" data-ov="${i}:${k}"><span>${TPL_LABEL[k] || k}: <span class="hint">eigen</span> ${esc(tplVal(x[k]))} → <span class="hint">Vorlage</span> ${esc(tplVal(tpNew[k]))}</span></label>`).join("")}</div>`).join("")}
      <div class="btns" style="margin-top:8px"><button class="btn sm" data-ovall>Alle anhaken</button><button class="btn sm" data-ovnone>Keine</button></div>`;
    const bk = dlg("Vorlage anwenden: eigene Einstellungen", body, [
      ["Eigene Einstellungen behalten", "", () => done(0)],
      ["Angehakte übernehmen", "primary", (back) => {
        const pick = [...back.querySelectorAll("[data-ov]:checked")].map((c) => c.dataset.ov.split(":"));
        for (const [i, k] of pick) setK(own[+i][0], k);
        done(pick.length);
      }],
    ], true);
    bk.querySelector(".modal").style.width = "min(860px, calc(100vw - 40px))";
    bk.querySelector("[data-ovall]").onclick = () => bk.querySelectorAll("[data-ov]").forEach((c) => { c.checked = true; });
    bk.querySelector("[data-ovnone]").onclick = () => bk.querySelectorAll("[data-ov]").forEach((c) => { c.checked = false; });
  }

  /* ---------- Export / Import (Standardeinstellungen, optional Dokumente) ---------- */
  function download(name, obj) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" }));
    a.download = name; host.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function exportDlg() {
    const docs = Object.values(DOCS);
    dlg("Druckkarten exportieren", `<p class="hint" style="margin-top:0">Die Datei (JSON) lässt sich auf einem anderen System im Druckkarten-Editor wieder importieren. Bilder und Schriften sind nicht enthalten – die kommen aus der Signage (Medien-/Layout-Export).</p>
      <label class="chk"><input type="checkbox" checked disabled>Standardeinstellungen (Block-Vorlagen)</label>
      <h4>Dokumente</h4>${docs.map((d) => `<label class="chk"><input type="checkbox" data-xd="${d.id}"${d.id === S.doc ? " checked" : ""}>${esc(d.name)} <span class="hint">· ${d.w}×${d.h} mm</span></label>`).join("")}`, [
      ["Abbrechen"],
      ["Exportieren", "primary", (back) => {
        const ids = [...back.querySelectorAll("[data-xd]:checked")].map((c) => c.dataset.xd);
        flush();
        const stamp = new Date().toISOString().slice(0, 10);
        download(`druckkarten-${ids.length ? "dokumente" : "einstellungen"}-${stamp}.json`, { format: "restaurant-signage-print", v: 1, settings: { templates: SET.templates || {}, fmtTpl: SET.fmtTpl || {} }, docs: ids.map((id) => DOCS[id]) });
      }],
    ]);
  }
  function importFile() {
    const fi = document.createElement("input");
    fi.type = "file"; fi.accept = ".json,application/json";
    fi.onchange = async () => {
      const f = fi.files[0]; if (!f) return;
      let data;
      try { data = JSON.parse(await f.text()); } catch (e) { dlg("Import", `<p>Datei ist kein gültiges JSON: ${esc(e.message)}</p>`, [["OK", "primary"]]); return; }
      if (!data || data.format !== "restaurant-signage-print") { dlg("Import", `<p>Das ist keine Druckkarten-Exportdatei.</p>`, [["OK", "primary"]]); return; }
      const docs = (data.docs || []).filter((d) => d && d.id && Array.isArray(d.blocks));
      dlg("Druckkarten importieren", `<label class="chk"><input type="checkbox" data-is checked>Standardeinstellungen (Block-Vorlagen) übernehmen</label>
        ${docs.length ? `<h4>Dokumente</h4>${docs.map((d) => `<label class="chk"><input type="checkbox" data-id="${esc(d.id)}" checked>${esc(d.name)}${DOCS[d.id] ? ` <span class="badge warn">ersetzt vorhandenes</span>` : ` <span class="badge info">neu</span>`}</label>`).join("")}` : `<p class="hint">Keine Dokumente in der Datei.</p>`}`, [
        ["Abbrechen"],
        ["Importieren", "primary", (back) => {
          if (back.querySelector("[data-is]").checked && data.settings) { SET.templates = clone(data.settings.templates || {}); SET.fmtTpl = clone(data.settings.fmtTpl || {}); saveSettings(); }
          const take = [...back.querySelectorAll("[data-id]:checked")].map((c) => c.dataset.id);
          const got = docs.filter((d) => take.includes(d.id));
          for (const d of got) { DOCS[d.id] = clone(d); fillStyles(DOCS[d.id]); migrateTags(DOCS[d.id]); delete HIST[d.id]; pending.add(d.id); }
          if (got.length) S.doc = got[0].id;
          S.sel = S.el = null;
          render(false); flush();
          importReport(got);
        }],
      ]);
    };
    fi.click();
  }
  // nach dem Import: fehlende Produkte/Kategorien melden (gleiche Badges wie in der Gliederung)
  function importReport(docs) {
    const rows = docs.flatMap((d) => docProblems(d).map(([b, x]) => `<li><b>${esc(d.name)}</b> – ${esc(blockLabel(b))}: ${esc(x.gone.join(", "))}</li>`));
    const warn = docs.flatMap((d) => d.blocks.map((b) => blockHealth(b)).filter((x) => x && x.state === "warn")).length;
    if (!rows.length) { flash(`Import fertig${docs.length ? ` – ${docs.length} Dokument(e)` : ""}, alle Produkte vorhanden`); return; }
    dlg("Import: Produkte fehlen", `<p style="margin-top:0">In diesem System fehlen Produkte oder Kategorien, die in den importierten Dokumenten verwendet werden. Die Blöcke sind in der Gliederung rot markiert.</p><ul>${rows.join("")}</ul>${warn ? `<p class="hint">Zusätzlich ${warn} Block/Blöcke mit abgewählten oder inaktiven Produkten (orange).</p>` : ""}`, [["OK", "primary"]]);
  }

  function pickMedia(cb) {
    const order = { logo: 0, poster: 1, image: 2, background: 3 };
    const list = DATA.media.filter((m) => m.optimized || m.original).sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || String(a.name).localeCompare(String(b.name)));
    const back = document.createElement("div");
    back.className = "modal-back";
    const kinds = { logo: "Logos & Grafiken", poster: "Plakate", image: "Produktfotos", background: "Hintergründe" };
    let html = `<div class="modal"><div class="mh"><b>Bild aus der Medienbibliothek</b>
      <button class="btn sm" data-up><svg class="i s"><use href="#i-upload"/></svg>Hochladen …</button><button class="btn sm" data-close><svg class="i s"><use href="#i-x"/></svg></button></div><div class="mb">`;
    for (const k of Object.keys(kinds)) {
      const ms = list.filter((m) => m.kind === k);
      if (!ms.length) continue;
      html += `<h4 style="margin:6px 0 8px;color:var(--ui-accent);font-size:12.5px;text-transform:uppercase">${kinds[k]}</h4><div class="mgrid">${ms.map((m) =>
        `<button data-mid="${m.id}" title="${esc(m.name)}"><img loading="lazy" src="${thumbUrl(m)}" alt=""><span>${esc(m.name)}</span></button>`).join("")}</div>`;
    }
    if (!list.length) html += `<p class="hint">Die Medienbibliothek ist leer. Logo mit „Hochladen …“ hinzufügen.</p>`;
    back.innerHTML = html + `</div></div>`;
    const close = () => back.remove();
    back.addEventListener("click", (ev) => { if (ev.target === back) close(); });
    back.querySelector("[data-close]").onclick = close;
    back.querySelectorAll("[data-mid]").forEach((bt) => { bt.onclick = () => { close(); cb(bt.dataset.mid); }; });
    back.querySelector("[data-up]").onclick = () => {
      const fi = document.getElementById("fileIn");
      fi.onchange = async () => {
        const f = fi.files[0];
        fi.value = "";
        if (!f) return;
        const fd = new FormData();
        fd.append("file", f);
        fd.append("kind", "logo");
        try {
          const r = await getHass().fetchWithAuth(API + "/upload", { method: "POST", body: fd });
          if (!r.ok) throw new Error(r.status + " " + r.statusText);
          const m = await r.json();
          DATA.media.push(m); index();
          close(); cb(m.id);
        } catch (err) { alert("Hochladen fehlgeschlagen: " + err.message); }
      };
      fi.click();
    };
    host.appendChild(back);
  }

  /* ---------- Block hinzufügen ---------- */
  function boxFields(scope, vals, ph) {
    const inp = (k) => `<input type="number" step="0.1" data-o="${scope}:box.${k}" value="${vals[k] ?? ""}"${ph[k] !== undefined ? ` placeholder="${ph[k]}"` : ""}>`;
    const row = (t, ks) => `<div class="hint" style="margin:6px 0 2px">${t}</div><div class="f4">${ks.map(([k, n]) => `<label class="f"><span>${n}</span>${inp(k)}</label>`).join("")}</div>`;
    return row("Außenabstand (margin)", BOX.slice(0, 4)) + row("Innenabstand (padding)", BOX.slice(4));
  }
  function addMenu(anchor) {
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const r = anchor.getBoundingClientRect();
    const m = document.createElement("div");
    m.className = "menu";
    m.style.left = Math.max(8, r.left) + "px";
    m.style.top = r.bottom + 6 + "px";
    const firstCat = (DATA.categories.slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))[0] || {}).id || "";
    const opts = [
      ["dishes", () => ({ t: "dishes", cat: firstCat })],
      ["list", () => ({ t: "list", cat: firstCat })],
      ["wine", () => ({ t: "wine", cat: firstCat })],
      ["hl", () => ({ t: "hl", ids: [] })],
      ["lay", () => ({ t: "lay", lay: (printLays()[0] || {}).id || "", ids: [], cols: 1 })],
      ["rec", () => ({ t: "rec", item: "", text: { de: "Dazu empfehlen wir …", en: "" } })],
      ["note", () => ({ t: "note", text: { de: "Hinweis", en: "" } })],
      ["tent", () => ({ t: "tent" })],
      ["head", () => ({ t: "head", text: { de: "Zwischenüberschrift", en: "" } })],
      ["free", () => ({ t: "free", name: "Freie Fläche", els: [txt(10, 20, 60, "Text", "", { align: "left" })] })],
    ];
    if (!doc().blocks.some((b) => b.t === "header")) opts.push(["header", () => ({ t: "header", h: 30, bg: "#005028", els: [txt(10, 8, 120, "Titel", "", { fs: 24, color: "white", align: "left", font: B })] })]);
    m.innerHTML = opts.map(([t], i) => `<button data-i="${i}"><svg class="i s"><use href="#${TYPES[t].i}"/></svg>${TYPES[t].n}</button>`).join("")
      + `<div class="msep"></div><button data-br="page"><svg class="i s"><use href="#i-break"/></svg>Seitenumbruch</button>`
      + (doc().cols > 1 ? `<button data-br="col"><svg class="i s"><use href="#i-colbreak"/></svg>Spaltenumbruch</button>` : "");
    m.querySelectorAll("[data-br]").forEach((bt) => { bt.onclick = () => { m.remove(); addB(bt.dataset.br === "col" ? CB() : PB()); }; });
    m.querySelectorAll("[data-i]").forEach((bt) => { bt.onclick = () => { m.remove(); const nb = opts[+bt.dataset.i][1](); if (nb.t === "header") { nb.id = newId("b"); nb.els.forEach((e) => { e.id = newId("e"); }); doc().blocks.unshift(nb); S.sel = nb.id; S.el = null; render(); } else addB(nb); }; });
    host.appendChild(m);
    setTimeout(() => document.addEventListener("pointerdown", function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off); } }), 0);
  }
  // Kontextmenü (Rechtsklick) in Gliederung und Vorschau
  function ctxMenu(x, y, onItem) {
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const d = doc(), [b, e] = findEl(S.sel, S.el);
    const act = (a) => () => { const n = document.querySelector(`#insp [data-act="${a}"]`); if (n) n.click(); };
    const items = [];
    const sep = () => items.push(null);
    const add = (label, icon, fn, on = true) => items.push([label, icon, fn, on]);
    const fakeAnchor = { getBoundingClientRect: () => ({ left: x, bottom: y }) };
    if (onItem && e) {
      add("Duplizieren", "i-copy", () => document.getElementById("tbDup").click());
      add("Horizontal zentrieren", "i-ac", act("centerX"));
      add("Vertikal zentrieren", "i-ac", act("centerY"));
      sep(); add("Entfernen", "i-trash", () => document.getElementById("tbDel").click());
    } else if (onItem && b) {
      const i = d.blocks.indexOf(b);
      add("Block danach einfügen …", "i-plus", () => addMenu(fakeAnchor));
      add("Seitenumbruch danach", "i-break", () => addB(PB()));
      add("Spaltenumbruch danach", "i-colbreak", () => addB(CB()));
      sep();
      add("Nach oben", "i-up", () => moveBlock(-1), i > 0 && b.t !== "header" && d.blocks[i - 1].t !== "header");
      add("Nach unten", "i-down", () => moveBlock(1), i < d.blocks.length - 1 && b.t !== "header");
      if (b.t !== "header" && b.t !== "break") add("Duplizieren", "i-copy", () => dupBlock(b));
      if (TPL_TYPES.includes(b.t)) {
        sep();
        add("Auf Standard zurücksetzen", "i-reset", act("resetTpl"));
        add("Als Vorlage speichern", "i-tpl", act("saveTpl"));
        if (b.box && Object.keys(b.box).length) add("Abstände auf Standard", "i-guides", act("resetBox"));
      }
      sep(); add("Entfernen", "i-trash", () => document.getElementById("tbDel").click());
    } else {
      add("Block einfügen …", "i-plus", () => addMenu(fakeAnchor));
      add("Seitenumbruch", "i-break", () => addB(PB()));
      add("Spaltenumbruch", "i-colbreak", () => addB(CB()));
      sep();
      add(S.guides ? "Abstände ausblenden" : "Abstände anzeigen", "i-guides", () => document.getElementById("tbGuides").click());
      add("Vorlagen …", "i-tpl", () => tplEditor());
    }
    while (items.length && items[items.length - 1] === null) items.pop();
    const m = document.createElement("div");
    m.className = "menu ctx";
    m.innerHTML = items.map((it, n) => it === null ? `<div class="msep"></div>` : `<button data-i="${n}"${it[3] ? "" : " disabled"}><svg class="i s"><use href="#${it[1]}"/></svg>${it[0]}</button>`).join("");
    m.querySelectorAll("button").forEach((bt) => { bt.onclick = () => { m.remove(); items[+bt.dataset.i][2](); }; });
    host.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, window.innerWidth - r.width - 8) + "px";
    m.style.top = Math.min(y, window.innerHeight - r.height - 8) + "px";
    const off = (ev) => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", esc2, true); } };
    const esc2 = (ev) => { if (ev.key === "Escape") { m.remove(); document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", esc2, true); } };
    setTimeout(() => { document.addEventListener("pointerdown", off, true); document.addEventListener("keydown", esc2, true); }, 0);
  }
  const insertAt = () => { const a = doc().blocks; return S.sel ? a.findIndex((x) => x.id === S.sel) + 1 : a.length; };
  const addB = (b) => { if (TPL_TYPES.includes(b.t)) { applyTpl(b); const tt = tplOf(b.t).text; if (tt && (tt.de || tt.en) && b.text) b.text = clone(tt); } b.id = newId("b"); (b.els || []).forEach((e) => { e.id = newId("e"); }); doc().blocks.splice(insertAt(), 0, b); S.sel = b.id; S.el = null; S.tab = "sel"; render(); };

  function dupBlock(b) {
    const d = doc(), nb = clone(b); nb.id = newId("b"); (nb.els || []).forEach((e) => { e.id = newId("e"); });
    d.blocks.splice(d.blocks.indexOf(b) + 1, 0, nb); S.sel = nb.id; S.el = null; render();
  }
  function moveBlock(dir) {
    const a = doc().blocks, i = a.findIndex((x) => x.id === S.sel), j = i + dir;
    if (i < 0 || j < 0 || j >= a.length || a[i].t === "header" || a[j].t === "header") return;
    [a[i], a[j]] = [a[j], a[i]]; render();
  }
  // ---------- Format übertragen ----------
  // Text-Elemente: Schrift, Größe, Farbe, Laufweite, Ausrichtung, Großbuchstaben.
  // Blöcke gleicher Art: alle Gestaltungs-Einstellungen (wie Vorlagen); andere Art: Abstände (Rahmen, Abstand je Produkt).
  const EL_FMT = ["sty", "fs", "font", "color", "ls", "lh", "align", "upper"], BLK_ANY = ["box", "im"];
  let painter = null;
  function pickFmt() {
    const [b, e] = findEl(S.sel, S.el);
    if (e) return e.k === "img" ? null : { kind: "el", data: Object.fromEntries(EL_FMT.map((k) => [k, clone(e[k])])) };
    if (!b || ["break", "header"].includes(b.t)) return null;
    return { kind: "blk", t: b.t, data: Object.fromEntries(TPL_KEYS.filter((k) => b[k] !== undefined).map((k) => [k, clone(b[k])])) };
  }
  function syncFmt() {
    const n = document.getElementById("tbFmt");
    if (n) n.classList.toggle("on", !!painter);
    if (desk) desk.classList.toggle("painting", !!painter);
    const ol = document.getElementById("outline"); if (ol) ol.classList.toggle("painting", !!painter);
  }
  function applyFmt(bid, eid) {
    const [b, e] = findEl(bid, eid);
    if (!b) return false;
    if (painter.kind === "el") {
      if (!e || e.k === "img") return false;
      for (const k of EL_FMT) { if (painter.data[k] === undefined) delete e[k]; else e[k] = clone(painter.data[k]); }
    } else {
      if (eid || ["break", "header"].includes(b.t)) return false;
      for (const k of b.t === painter.t ? TPL_OVR : BLK_ANY) { if (painter.data[k] === undefined) delete b[k]; else b[k] = clone(painter.data[k]); }
    }
    if (!painter.sticky) painter = null;
    S.sel = bid; S.el = eid || null;
    render(); syncFmt(); flash("Format übertragen");
    return true;
  }
  function startFmt(sticky) {
    painter = pickFmt();
    if (painter) painter.sticky = sticky;
    else flash("Zuerst einen Block oder Text auswählen, dessen Format übertragen werden soll");
    syncFmt();
  }
  function syncTools() {
    const a = doc() ? doc().blocks : [], i = a.findIndex((x) => x.id === S.sel), b = a[i];
    const set = (id, on) => { const n = document.getElementById(id); if (n) n.disabled = !on; };
    set("tbFmt", !!painter || (b && !["break", "header"].includes(b.t) && !(S.el && (findEl(S.sel, S.el)[1] || {}).k === "img")) || (b && b.t === "header" && S.el && (findEl(S.sel, S.el)[1] || {}).k !== "img"));
    set("tbUp", b && !S.el && i > 0 && b.t !== "header" && a[i - 1].t !== "header");
    set("tbDown", b && !S.el && i < a.length - 1 && b.t !== "header");
    set("tbDup", b && b.t !== "header" && b.t !== "break" || (b && S.el));
    set("tbDel", !!b);
  }

  function select(id, elId, scroll) {
    S.sel = id; S.el = elId; S.tab = "sel"; renderOutline(); inspector(); syncTools();
    document.querySelectorAll("#pages .blk, #pages .free").forEach((n) => n.classList.toggle("sel", n.dataset.id === id && !elId));
    document.querySelectorAll("#pages .el").forEach((n) => n.classList.toggle("sel", n.dataset.el === elId));
    if (scroll) { const n = document.querySelector(elId ? `#pages [data-el="${elId}"]` : `#pages [data-id="${id}"]`); if (n) n.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }); }
    else { const r = document.querySelector(`#outline [data-id="${id}"]${elId ? `[data-el="${elId}"]` : ":not([data-el])"}`); if (r) r.scrollIntoView({ block: "nearest" }); }
  }

  /* ---------- Kopfleiste ---------- */
  function futureDates(n = 3) {
    const t = today(), set = new Set();
    for (const it of DATA.items) for (const e of it.price_history || []) if (e.valid_from > t) set.add(e.valid_from);
    return [...set].sort().slice(0, n);
  }
  function syncTop() {
    document.querySelectorAll("#langSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === S.lang));
    document.querySelectorAll("#modeSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === S.mode));
    const db = document.getElementById("dateBtn");
    db.querySelector("span").textContent = `Preise: ${S.date === today() ? "Heute" : fmtDate(S.date)}`;
    db.classList.toggle("on", S.date !== today());
    syncZoom();
    desk.classList.toggle("dark", S.mode === "dark");
    deskNote();
    const d = doc();
    if (RO) {
      // nach Ordnern gruppiert (oberste Ebene zuerst)
      const grp = new Map();
      for (const x of Object.values(DOCS).sort((a, b) => (!!a.folder - !!b.folder) || ciCmp(normF(a.folder), normF(b.folder)) || ciCmp(a.name, b.name))) {
        const f = fLabel(x.folder || ""); if (!grp.has(f)) grp.set(f, []); grp.get(f).push(x);
      }
      const opt = (x) => `<option value="${esc(x.id)}"${x.id === d.id ? " selected" : ""}>${esc(x.name)}</option>`;
      document.getElementById("docTitle").innerHTML = `<select id="roDoc" aria-label="Dokument">${[...grp].map(([f, xs]) => f ? `<optgroup label="${esc(f)}">${xs.map(opt).join("")}</optgroup>` : xs.map(opt).join("")).join("")}</select>`;
      document.documentElement.dataset.theme = S.mode === "dark" ? "dark" : "light";
    } else document.getElementById("docTitle").innerHTML = `<span>${esc(d.name)}</span><small>${esc(docInfo(d))}</small>`;
    document.getElementById("directBtn").style.display = d.direct && d.direct.on ? "" : "none";
  }
  const docInfo = (d) => `${PRESETS[d.preset]?.n || "Eigenes Format"} · ${d.w} × ${d.h} mm${d.cols > 1 ? ` · ${d.cols} Spalten` : ""}`;
  // Preise gültig am: Heute, die nächsten geplanten Preisänderungen und ein Kalender
  function datePop(anchor) {
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const r = anchor.getBoundingClientRect(), m = document.createElement("div");
    m.className = "menu dpop";
    const t = today(), fut = futureDates(6);
    const row = (d, l, sub) => `<button data-d="${d}" class="${d === S.date ? "on" : ""}"><svg class="i s"><use href="#${d === t ? "i-sun" : "i-sync"}"/></svg>${l}${sub ? `<span class="hint" style="margin-left:auto">${sub}</span>` : ""}</button>`;
    m.innerHTML = row(t, "Heute", "aktuelle Preise")
      + (fut.length ? `<div class="dh">Geplante Preisänderungen</div>` + fut.map((d) => row(d, fmtDate(d), "ab diesem Tag")).join("") : "")
      + `<div class="msep"></div><div class="dh">Anderes Datum</div><div class="dcal"><input type="date" value="${S.date}"></div>`;
    const pick = (d) => { m.remove(); S.date = d || t; S.keepDate = S.date !== t; render(false); };
    m.querySelectorAll("[data-d]").forEach((b) => { b.onclick = () => pick(b.dataset.d); });
    m.querySelector("input").onchange = (e) => pick(e.target.value);
    host.appendChild(m);
    m.style.top = r.bottom + 6 + "px";
    m.style.left = Math.max(8, Math.min(r.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 8)) + "px";
    setTimeout(() => document.addEventListener("pointerdown", function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener("pointerdown", off); } }), 0);
  }

  /* ---------- Startseite: Dokumentliste ---------- */
  function showView(v) {
    if (v === "edit" && !DOCS[S.doc]) v = "home";
    S.view = v; S.sel = S.el = null; painter = null;
    document.getElementById("home").hidden = v !== "home";
    document.getElementById("app").hidden = v !== "edit";
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    if (v === "edit") { render(false); requestAnimationFrame(() => { desk.scrollTop = 0; }); } else { flush(); renderHome(); }
  }
  const openDoc = (id) => { S.doc = id; S.tab = "sel"; saveUi(); showView("edit"); };
  function thumb(d) {
    const f = Math.min(150 / d.h, 200 / d.w);
    return `<div class="pg" style="width:${Math.round(d.w * f)}px;height:${Math.round(d.h * f)}px;grid-template-columns:repeat(${d.cols},1fr)">${"<i></i>".repeat(d.cols)}</div>`;
  }
  /* ---------- Ordner der Dokumente (wie Layouts/Präsentationen) ----------
     d.folder = "Speisekarten/Sommer"; leere Ordner bleiben in den Editor-Einstellungen (SET.folders) erhalten. */
  const normF = (p) => String(p || "").split("/").map((x) => x.trim()).filter(Boolean).join("/");
  const fParent = (p) => { const i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); };
  const fName = (p) => p.slice(p.lastIndexOf("/") + 1);
  const fLabel = (p) => normF(p).split("/").join(" › ");
  const ciCmp = (a, b) => a.localeCompare(b, "de", { sensitivity: "base", numeric: true });
  function allFolders() {
    const set = new Set();
    const add = (p) => { const parts = normF(p).split("/").filter(Boolean); for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join("/")); };
    for (const d of Object.values(DOCS)) add(d.folder);
    for (const p of SET.folders || []) add(p);
    return [...set].sort((a, b) => { const x = a.split("/"), y = b.split("/"); for (let i = 0; i < Math.min(x.length, y.length); i++) { const c = ciCmp(x[i], y[i]); if (c) return c; } return x.length - y.length; });
  }
  const subF = (parent) => allFolders().filter((p) => fParent(p) === parent);
  const docsIn = (path, deep) => Object.values(DOCS).filter((d) => normF(d.folder) === path || (deep && (!path || normF(d.folder).startsWith(path + "/"))));
  function saveFolderList(list) { SET.folders = [...new Set(list.map(normF).filter(Boolean))].sort(ciCmp); saveSettings(); }
  function setDocFolder(d, f) { f = normF(f); if (f) d.folder = f; else delete d.folder; pending.add(d.id); }
  function openFolder(p) { S.hf = normF(p); S.hq = ""; saveUi(); renderHome(); }
  function moveDoc(id, f) {
    const d = DOCS[id]; if (!d) return;
    f = normF(f);
    if (normF(d.folder) === f) return;
    const old = normF(d.folder);
    if (old && !(SET.folders || []).includes(old)) saveFolderList([...(SET.folders || []), old]); // verlassener Ordner bleibt
    setDocFolder(d, f); flush();
    flash(`„${d.name}“ → ${f ? fLabel(f) : "oberste Ebene"}`);
    renderHome();
  }
  function askName(title, label, value, hint, ok) {
    const bk = dlg(esc(title), `<label class="f"><span>${esc(label)}</span><input type="text" value="${esc(value || "")}"></label>${hint ? `<p class="hint">${esc(hint)}</p>` : ""}`,
      [["Abbrechen"], ["OK", "primary", (back) => ok(back.querySelector("input").value)]]);
    const inp = bk.querySelector("input"); inp.focus(); inp.select();
    inp.onkeydown = (ev) => { if (ev.key === "Enter") bk.querySelector(".mf .primary").click(); };
  }
  function newFolderDlg(parent) {
    askName(parent ? `Neuer Ordner in „${fLabel(parent)}“` : "Neuer Ordner", "Name", "", "Mit / lassen sich mehrere Ebenen auf einmal anlegen, z. B. „Aktionen/Sommer“.", (v) => {
      const n = normF(v); if (!n) return false;
      const path = parent ? `${parent}/${n}` : n;
      saveFolderList([...allFolders(), path]); openFolder(path);
    });
  }
  function renameFolder(path) {
    askName("Ordner umbenennen", "Name", fName(path), "", (v) => {
      const n = normF(v); if (!n || n === fName(path)) return;
      const par = fParent(path), to = par ? `${par}/${n}` : n;
      const map = (p) => (p === path ? to : p.startsWith(path + "/") ? to + p.slice(path.length) : p);
      for (const d of docsIn(path, true)) setDocFolder(d, map(normF(d.folder)));
      saveFolderList(allFolders().map(map)); flush();
      if (S.hf === path || (S.hf || "").startsWith(path + "/")) S.hf = map(S.hf);
      saveUi(); renderHome();
    });
  }
  function deleteFolder(path) {
    const n = docsIn(path, true).length, par = fParent(path);
    if (!confirm(`Ordner „${fName(path)}“ löschen?` + (n ? ` ${n === 1 ? "Das Dokument" : `Die ${n} Dokumente`} darin (samt Unterordnern) ${n === 1 ? "kommt" : "kommen"} nach „${par ? fLabel(par) : "oberste Ebene"}“ – es wird kein Dokument gelöscht.` : ""))) return;
    const map = (p) => (p === path ? par : p.startsWith(path + "/") ? (par ? par + "/" : "") + p.slice(path.length + 1) : p);
    for (const d of docsIn(path, true)) setDocFolder(d, map(normF(d.folder)));
    saveFolderList(allFolders().filter((p) => p !== path).map(map)); flush();
    if (S.hf === path || (S.hf || "").startsWith(path + "/")) S.hf = par;
    saveUi(); renderHome();
  }
  function moveDlg(d) {
    const cur = normF(d.folder);
    const bk = dlg(`„${esc(d.name)}“ verschieben`, `<label class="f"><span>Ordner</span><select data-f><option value="">– oberste Ebene –</option>${allFolders().map((p) => `<option value="${esc(p)}"${p === cur ? " selected" : ""}>${"   ".repeat(p.split("/").length - 1)}${esc(fName(p))}</option>`).join("")}</select></label>
      <label class="f"><span>Neuer Ordner darin (optional)</span><input type="text" data-n placeholder="z. B. Sommer"></label><p class="hint">Tipp: Dokumente lassen sich auch direkt auf einen Ordner ziehen.</p>`,
      [["Abbrechen"], ["Verschieben", "primary", (back) => {
        const base = back.querySelector("[data-f]").value, extra = normF(back.querySelector("[data-n]").value);
        const to = extra ? (base ? `${base}/${extra}` : extra) : base;
        if (extra) saveFolderList([...allFolders(), to]);
        moveDoc(d.id, to);
      }]]);
    bk.querySelector("[data-f]").focus();
  }
  function folderMenu(ev, path) {
    ev.preventDefault();
    document.querySelectorAll(".menu").forEach((m) => m.remove());
    const m = document.createElement("div");
    m.className = "menu ctx";
    const items = [["i-fplus", "Neuer Ordner …", () => newFolderDlg(path)]];
    if (path) items.push(["i-text", "Umbenennen …", () => renameFolder(path)], ["i-trash", "Ordner löschen …", () => deleteFolder(path)]);
    m.innerHTML = items.map(([i, l], k) => `<button data-k="${k}"><svg class="i s"><use href="#${i}"/></svg>${l}</button>`).join("");
    m.querySelectorAll("button").forEach((b) => { b.onclick = () => { m.remove(); items[+b.dataset.k][2](); }; });
    host.appendChild(m);
    m.style.left = Math.min(ev.clientX, window.innerWidth - m.offsetWidth - 8) + "px";
    m.style.top = Math.min(ev.clientY, window.innerHeight - m.offsetHeight - 8) + "px";
    setTimeout(() => document.addEventListener("pointerdown", function off(e2) { if (!m.contains(e2.target)) { m.remove(); document.removeEventListener("pointerdown", off); } }), 0);
  }
  // Ablageziel für gezogene Dokumente
  function dropTarget(el, path) {
    el.addEventListener("dragover", (e) => { if (![...e.dataTransfer.types].includes("text/x-pdoc")) return; e.preventDefault(); el.classList.add("over"); });
    el.addEventListener("dragleave", () => el.classList.remove("over"));
    el.addEventListener("drop", (e) => {
      el.classList.remove("over");
      const id = e.dataTransfer.getData("text/x-pdoc"), to = typeof path === "function" ? path() : path;
      if (!id || to === null) return;
      e.preventDefault(); e.stopPropagation(); moveDoc(id, to);
    });
  }
  const FOPEN_KEY = "signage-print-folders-open";
  const fopen = (() => { try { return JSON.parse(localStorage.getItem(FOPEN_KEY) || "{}"); } catch (e) { return {}; } })();
  function renderNav() {
    const nav = document.getElementById("hnav"), cur = DOCS && S.hq ? null : normF(S.hf);
    let h = `<div class="nh">Ordner</div><div class="hf${cur === "" ? " on" : ""}" data-f=""><svg class="i s fo" style="color:var(--ui-muted)"><use href="#i-grid"/></svg><span class="fn">Alle Dokumente</span><span class="cnt">${Object.keys(DOCS).length}</span></div>`;
    const tree = (parent, depth) => {
      for (const p of subF(parent)) {
        const kids = subF(p).length > 0, open = !!fopen[p] || (cur || "").startsWith(p + "/");
        h += `<div class="hf${cur === p ? " on" : ""}" data-f="${esc(p)}" style="padding-left:${8 + depth * 14}px" title="Dokumente hierher ziehen = verschieben · Rechtsklick = Menü">
          <span class="chv${open ? " open" : ""}${kids ? "" : " none"}" data-chv="${esc(p)}"><svg class="i"><use href="#i-chev"/></svg></span>
          <svg class="i fo"><use href="#i-folder"/></svg><span class="fn">${esc(fName(p))}</span><span class="cnt">${docsIn(p, true).length}</span></div>`;
        if (open && kids) tree(p, depth + 1);
      }
    };
    tree("", 0);
    nav.innerHTML = h;
    nav.querySelectorAll(".hf").forEach((el) => {
      const p = el.dataset.f;
      el.onclick = () => openFolder(p);
      el.oncontextmenu = (ev) => folderMenu(ev, p);
      dropTarget(el, p);
    });
    nav.querySelectorAll("[data-chv]").forEach((c) => { c.onclick = (ev) => {
      ev.stopPropagation(); const p = c.dataset.chv;
      if (fopen[p] || (S.hf || "").startsWith(p + "/")) { delete fopen[p]; if ((S.hf || "").startsWith(p + "/")) S.hf = p; } else fopen[p] = 1;
      try { localStorage.setItem(FOPEN_KEY, JSON.stringify(fopen)); } catch (e) { /* egal */ }
      renderNav(); renderGrid();
    }; });
    nav.oncontextmenu = (ev) => { if (!ev.target.closest(".hf")) folderMenu(ev, ""); };
  }
  function renderHead() {
    const el = document.getElementById("hhead"), cur = normF(S.hf);
    if (cur && !allFolders().includes(cur)) S.hf = "";
    const parts = normF(S.hf) ? normF(S.hf).split("/") : [];
    el.innerHTML = `${parts.length ? `<div class="crumbs"><a data-c="">Alle Dokumente</a>${parts.map((n, i) => `<span>›</span><a data-c="${esc(parts.slice(0, i + 1).join("/"))}">${esc(n)}</a>`).join("")}</div>` : ""}
      <h2><svg class="i"><use href="#${parts.length ? "i-folder" : "i-grid"}"/></svg>${esc(parts.length ? parts[parts.length - 1] : "Alle Dokumente")}</h2>
      <input type="search" id="hq" placeholder="Suchen (Name, Ordner) …" value="${esc(S.hq || "")}">
      <button class="btn" id="hNewF"><svg class="i s"><use href="#i-fplus"/></svg>Neuer Ordner</button>
      ${parts.length ? `<button class="tb" id="hRenF" title="Ordner umbenennen"><svg class="i s"><use href="#i-text"/></svg></button><button class="tb" id="hDelF" title="Ordner löschen"><svg class="i s"><use href="#i-trash"/></svg></button>` : ""}`;
    el.querySelectorAll("[data-c]").forEach((a) => { a.onclick = () => openFolder(a.dataset.c); dropTarget(a, a.dataset.c); });
    el.querySelector("#hq").oninput = (e) => { S.hq = e.target.value; renderNav(); renderGrid(); };
    el.querySelector("#hNewF").onclick = () => newFolderDlg(normF(S.hf));
    const rf = el.querySelector("#hRenF"); if (rf) rf.onclick = () => renameFolder(normF(S.hf));
    const df = el.querySelector("#hDelF"); if (df) df.onclick = () => deleteFolder(normF(S.hf));
  }
  function renderHome() {
    if (!document.getElementById("hnav")) return;
    renderHead(); renderNav(); renderGrid();
  }
  function renderGrid() {
    const el = document.getElementById("dgrid"), cur = normF(S.hf), q = (S.hq || "").trim().toLowerCase();
    const byName = (a, b) => ciCmp(a.name, b.name);
    const docs = q ? Object.values(DOCS).filter((d) => d.name.toLowerCase().includes(q) || normF(d.folder).toLowerCase().includes(q)).sort((a, b) => ciCmp(normF(a.folder), normF(b.folder)) || byName(a, b))
      : docsIn(cur, false).sort(byName);
    const folders = q ? [] : subF(cur);
    const fHtml = folders.map((p) => `<div class="fcard" data-fc="${esc(p)}" title="Öffnen · Dokumente hierher ziehen = verschieben · Rechtsklick = Menü"><svg class="i"><use href="#i-folder"/></svg><div><b>${esc(fName(p))}</b><span>${docsIn(p, true).length} Dokument${docsIn(p, true).length === 1 ? "" : "e"}${subF(p).length ? ` · ${subF(p).length} Ordner` : ""}</span></div></div>`).join("");
    const dHtml = docs.map((d) => `<div class="dcard" data-d="${d.id}" draggable="true">
      <button class="th" data-open title="Bearbeiten">${thumb(d)}</button>
      <div class="inf" data-open><b>${esc(d.name)}</b><span>${esc(docInfo(d))}<br>${d.blocks.filter((b) => b.t !== "break").length} Blöcke</span>${q && normF(d.folder) ? `<span class="fpath">${esc(fLabel(d.folder))}</span>` : ""}</div>
      <div class="act"><button class="tb txt" data-open><svg class="i s"><use href="#i-edit"/></svg>Bearbeiten</button><div class="spacer"></div>
        <button class="tb" data-mv title="In Ordner verschieben"><svg class="i s"><use href="#i-folder"/></svg></button>
        <button class="tb" data-ren title="Umbenennen"><svg class="i s"><use href="#i-text"/></svg></button>
        <button class="tb" data-dup title="Duplizieren"><svg class="i s"><use href="#i-copy"/></svg></button>
        <button class="tb" data-del title="Löschen"><svg class="i s"><use href="#i-trash"/></svg></button></div></div>`).join("");
    el.innerHTML = fHtml + dHtml || `<div class="hempty">${q ? "Nichts gefunden." : Object.keys(DOCS).length ? "Dieser Ordner ist leer – Dokumente hierher ziehen oder „Neues Dokument“ anlegen." : "Noch kein Dokument – „Neues Dokument“ anlegen."}</div>`;
    el.querySelectorAll("[data-fc]").forEach((c) => { const p = c.dataset.fc; c.onclick = () => openFolder(p); c.oncontextmenu = (ev) => folderMenu(ev, p); dropTarget(c, p); });
    el.querySelectorAll(".dcard").forEach((c) => {
      const id = c.dataset.d, d = DOCS[id];
      c.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/x-pdoc", id); e.dataTransfer.effectAllowed = "move"; c.style.opacity = .5; });
      c.addEventListener("dragend", () => { c.style.opacity = ""; });
      c.querySelectorAll("[data-open]").forEach((b) => { b.onclick = () => openDoc(id); });
      c.querySelector("[data-mv]").onclick = () => moveDlg(d);
      c.querySelector("[data-dup]").onclick = () => { const nd = clone(d); nd.id = newId("pd_"); nd.name += " (Kopie)"; DOCS[nd.id] = nd; pending.add(nd.id); flush(); renderHome(); };
      c.querySelector("[data-ren]").onclick = () => askName("Umbenennen", "Name", d.name, "", (v) => { v = v.trim(); if (!v) return false; d.name = v; pending.add(id); flush(); renderHome(); });
      c.querySelector("[data-del]").onclick = () => {
        if (!confirm(`Dokument „${d.name}“ löschen?`)) return;
        delete DOCS[id]; delete HIST[id]; pending.delete(id);
        ws({ type: "restaurant_signage/delete", collection: "print_docs", ids: [id] }).catch((err) => setStatus("error", err.message));
        if (S.doc === id) S.doc = Object.keys(DOCS)[0] || null;
        renderHome();
      };
    });
    // Raster bleibt bestehen und wird nur neu befüllt: Ablegen-Empfänger nur einmal anhängen, Ziel ist der offene Ordner
    if (!el.dataset.drop) { el.dataset.drop = "1"; dropTarget(el, () => (S.hq ? null : normF(S.hf))); }
  }
  function newDocDlg() {
    const bk = dlg("Neues Dokument", `<label class="f"><span>Name</span><input type="text" data-n value="Speisekarte"></label>
      <label class="f"><span>Format</span><select data-p>${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.n}</option>`).join("")}</select></label>
      <label class="chk"><input type="checkbox" data-fill checked>Mit Inhalt füllen (Titelseite und alle Kategorien – bei Tischaufstellern Karten für die Fleisch-/Fisch-Tags)</label>
      <p class="hint">Textstile und Block-Vorlagen kommen aus dem gewählten Format. Alles lässt sich danach ändern.</p>`, [["Abbrechen"], ["Anlegen", "primary", (back) => {
      const name = back.querySelector("[data-n]").value.trim() || "Neues Dokument", pk = back.querySelector("[data-p]").value;
      const d = back.querySelector("[data-fill]").checked ? defaultDoc(name, pk) : mkDoc(name, pk, []);
      if (d.blocks.length) { const prev = S.doc; S.doc = d.id; DOCS[d.id] = d; d.blocks.forEach((b) => { if (TPL_TYPES.includes(b.t)) applyTpl(b); }); S.doc = prev; }
      if (normF(S.hf)) d.folder = normF(S.hf);
      DOCS[d.id] = d; pending.add(d.id); flush(); openDoc(d.id);
    }]]);
    bk.querySelector("[data-n]").select();
  }

  /* ---------- Seitenleisten: einklappen und Breite ziehen (gemerkt) ---------- */
  const LAY = { wl: 290, wr: 340, cl: false, cr: false };
  try { Object.assign(LAY, JSON.parse(localStorage.getItem("signage-print-layout") || "{}")); } catch (e) { /* egal */ }
  function applyLayout() {
    const main = document.getElementById("main");
    main.style.setProperty("--wl", LAY.cl ? "38px" : LAY.wl + "px");
    main.style.setProperty("--wr", LAY.cr ? "38px" : LAY.wr + "px");
    document.getElementById("sideL").classList.toggle("cl", LAY.cl);
    document.getElementById("sideR").classList.toggle("cl", LAY.cr);
    try { localStorage.setItem("signage-print-layout", JSON.stringify(LAY)); } catch (e) { /* egal */ }
  }
  function initSides() {
    host.querySelectorAll("[data-side]").forEach((b) => { b.onclick = () => { const k = b.dataset.side === "l" ? "cl" : "cr"; LAY[k] = !LAY[k]; applyLayout(); }; });
    host.querySelectorAll("[data-rsz]").forEach((h) => h.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); h.setPointerCapture(ev.pointerId); h.classList.add("drag");
      const left = h.dataset.rsz === "l", k = left ? "wl" : "wr", x0 = ev.clientX, w0 = LAY[k];
      const mv = (e2) => { LAY[k] = Math.max(200, Math.min(640, Math.round(w0 + (left ? 1 : -1) * (e2.clientX - x0)))); applyLayout(); };
      const up = () => { h.classList.remove("drag"); h.removeEventListener("pointermove", mv); h.removeEventListener("pointerup", up); };
      h.addEventListener("pointermove", mv); h.addEventListener("pointerup", up);
    }));
    applyLayout();
  }

  let flashTimer = null, flashMsg = "";
  function deskNote() {
    const el = document.getElementById("deskNote");
    if (flashMsg) { el.className = "flash"; el.innerHTML = `<svg class="i s"><use href="#i-sync"/></svg>${esc(flashMsg)}`; return; }
    el.className = "";
    if (S.guides) { el.innerHTML = `<span class="legend on"><svg class="i s"><use href="#i-guides"/></svg>Abstände:<i class="lm"></i>Außen<i class="lp"></i>Innen<i class="lg"></i>Zeilen<i class="lc"></i>Inhalt · Element zeigen für Details</span>`; return; }
    el.innerHTML = "";
  }
  function flash(msg) {
    flashMsg = msg; deskNote();
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flashMsg = ""; deskNote(); }, 4000);
  }
  function render(persist = true) {
    if (S.view !== "edit" || !DOCS[S.doc]) { if (persist) save(); else saveUi(); renderHome(); return; }
    if (S.doc && DOCS[S.doc]) hist(); if (persist) save(); else saveUi(); syncTop(); renderPages(); renderOutline(); inspector(); undoBtns(); syncTools(); }

  /* ---------- Live-Aktualisierung ---------- */
  let liveOk = false, unsub = null, reloadTimer = null, dataVersion = null;
  async function loadData(colls) {
    const res = await ws({ type: "restaurant_signage/data", collections: colls, compact: false });
    for (const k of colls) if (k in res) DATA[k] = res[k];
    dataVersion = res.version;
    index();
    return res;
  }
  async function reloadProducts() {
    try {
      await loadData(["items", "categories", "media", "fonts", "settings", "layouts"]);
      await loadFonts(fontList());
      if (S.view !== "edit") { renderHome(); return; }
      renderPages(); renderOutline(); syncTop();
      const ae = document.activeElement;
      if (!(ae && ae.closest && ae.closest("#insp") && /INPUT|TEXTAREA|SELECT/.test(ae.tagName))) inspector();
      const t = new Date();
      flash(`Produktdaten aktualisiert (${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")})`);
    } catch (e) { console.warn("Signage-Druck: Aktualisierung fehlgeschlagen", e); }
  }
  async function subscribe() {
    try {
      unsub = await getHass().connection.subscribeMessage((ev) => {
        if (ev && ev.version === dataVersion) return;
        clearTimeout(reloadTimer);
        reloadTimer = setTimeout(reloadProducts, 400);
      }, { type: "restaurant_signage/subscribe" });
      liveOk = true;
    } catch (e) {
      // ältere Integration ohne subscribe: alle 30 s nach einer neuen Datenversion sehen
      liveOk = false;
      const poll = setInterval(async () => {
        try { const r = await ws({ type: "restaurant_signage/data", collections: ["settings"] }); if (r.version !== dataVersion) reloadProducts(); } catch (err) { /* ignore */ }
      }, 30000);
      unsub = () => clearInterval(poll);
    }
    setStatus(saveState);
  }
  const fontList = () => DATA.fonts.map((f) => ({ family: f.family, url: `${MEDIA_URL}/fonts/${f.file}`, weight: wNum(f.weight), style: f.style || "normal" }));

  // Dokumente aus der Zeit vor den Tags: bisher wurde nur „alkoholfrei“ gekennzeichnet (in Preislisten, außer in
  // überwiegend alkoholfreien Kategorien bzw. mit „Nie“) – das wird einmalig in Freigabe + Ausblenden übersetzt
  function migrateTags(d) {
    if (d.tags !== undefined || d.kind === "settings") return false;
    const old = "alkoholfrei", has = (i) => tagList(i.tags).some((t) => tagKey(t) === old);
    d.tags = [old];
    for (const b of d.blocks || []) {
      if (b.t !== "list") { delete b.tag; continue; }
      const all = (b.ids ? b.ids.map((id) => byId[id]).filter(Boolean) : itemsOf(b.cat));
      if (b.tag === "never" || (b.tag !== "always" && all.length && all.filter(has).length / all.length >= 0.5)) b.tagx = [old];
      delete b.tag;
    }
    return true;
  }
  function migrateTplTags() {
    const tp = (SET.templates || {}).list;
    if (!tp || tp.tag === undefined) return;
    if (tp.tag === "never") tp.tagx = ["alkoholfrei"];
    delete tp.tag;
  }

  /* ---------- Start ---------- */
  (async () => {
    let res;
    try {
      res = await loadData(["items", "categories", "media", "fonts", "settings", "layouts", "print_docs"]);
    } catch (e) {
      host.innerHTML = `<div class="loading">Fehler beim Laden: ${esc(e.message)}</div>`;
      return;
    }
    host.innerHTML = SYMBOLS + MARKUP;
    desk = document.getElementById("desk");
    for (const d of res.print_docs || []) { srvKeys(d); dropNulls(d); if (d.id === SID || d.kind === "settings") SET = { ...SET, ...d }; else DOCS[d.id] = d; }
    for (const d of Object.values(DOCS)) { fillStyles(d); if (migrateTags(d)) pending.add(d.id); }
    migrateTplTags();
    if (!Object.keys(DOCS).length) {
      const d = defaultDoc();
      DOCS[d.id] = d;
      pending.add(d.id);
    }
    if (!DOCS[S.doc]) S.doc = Object.keys(DOCS)[0];

    document.getElementById("langSeg").querySelectorAll("button").forEach((b) => { b.onclick = () => { S.lang = b.dataset.v; render(false); }; });
    document.getElementById("modeSeg").querySelectorAll("button").forEach((b) => { b.onclick = () => { S.mode = b.dataset.v; render(false); }; });
    document.querySelectorAll("#tabs button[data-v]").forEach((b) => { b.onclick = () => { S.tab = b.dataset.v; saveUi(); inspector(); }; });
    document.getElementById("dateBtn").onclick = (ev) => datePop(ev.currentTarget);
    document.getElementById("backBtn").onclick = () => showView("home");
    document.getElementById("hNew").onclick = () => newDocDlg();
    document.getElementById("hExport").onclick = () => exportDlg();
    document.getElementById("hImport").onclick = () => importFile();
    initSides();
    initTips();
    document.getElementById("directBtn").onclick = () => directPrint();
    document.getElementById("exportBtn").onclick = async () => {
      if (!(await confirmOverflow())) return;
      await flush();
      if (document.fonts) await document.fonts.ready;
      const hi = await hiResTiles();
      if (hi === false) return;
      // Dateiname beim „Als PDF speichern“: Druckdatum + Dokumentname
      const title = document.title;
      document.title = docFileName(doc());
      window.print();
      document.title = title;
      if (hi) restoreTiles();
    };
    document.getElementById("addBlock").onclick = (ev) => addMenu(ev.currentTarget);
    document.getElementById("zoom").oninput = (e) => setZoom(+e.target.value);
    document.getElementById("fit").onclick = () => { setZoom((desk.clientWidth - 160) / (doc().w * MM)); desk.scrollLeft = 0; };
    desk.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey)) return; // normales Rad: scrollen (mit Umschalt bzw. Trackpad auch seitlich)
      e.preventDefault();
      setZoom(S.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018)), e.clientX, e.clientY);
    }, { passive: false });
    desk.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".page")) return;
      S.sel = S.el = null; renderOutline(); inspector();
      document.querySelectorAll("#pages .sel").forEach((n) => n.classList.remove("sel"));
    });
    if (!RO) document.addEventListener("keydown", onKey);
    const fb = document.getElementById("tbFmt");
    fb.onclick = () => { if (painter) { painter = null; syncFmt(); } else startFmt(false); };
    fb.ondblclick = () => startFmt(true);
    // Ziel anklicken (Vorschau oder Gliederung): vor allen anderen Klick-/Zieh-Handlern abfangen
    desk.addEventListener("pointerdown", (ev) => {
      if (!painter) return;
      const n = ev.target.closest("#pages .el, #pages .blk[data-id]");
      ev.preventDefault(); ev.stopPropagation();
      if (!n || !applyFmt(n.dataset.b || n.dataset.id, n.dataset.el)) { if (!n) { painter = null; syncFmt(); } else flash("Format passt nicht zu diesem Element"); }
    }, true);
    desk.addEventListener("click", (ev) => { if (ev.target.closest("#pages") && document.getElementById("desk").classList.contains("painting")) ev.stopPropagation(); }, true);
    document.getElementById("outline").addEventListener("click", (ev) => {
      if (!painter) return;
      const r = ev.target.closest("[data-id]");
      if (!r) return;
      ev.preventDefault(); ev.stopPropagation();
      if (!applyFmt(r.dataset.id, r.dataset.el)) flash("Format passt nicht zu diesem Element");
    }, true);
    document.getElementById("undoBtn").onclick = () => stepHist(-1);
    document.getElementById("tbUp").onclick = () => moveBlock(-1);
    document.getElementById("tbDown").onclick = () => moveBlock(1);
    document.getElementById("tbDup").onclick = () => {
      const [b, e] = findEl(S.sel, S.el);
      if (e) { const ne = clone(e); ne.id = newId("e"); ne.y += 8; b.els.push(ne); S.el = ne.id; render(); return; }
      const bb = doc().blocks.find((x) => x.id === S.sel); if (bb) dupBlock(bb);
    };
    document.getElementById("tbDel").onclick = () => {
      const d = doc(), [b, e] = findEl(S.sel, S.el);
      if (e) { b.els = b.els.filter((x) => x !== e); S.el = null; render(); return; }
      if (b) { d.blocks.splice(d.blocks.indexOf(b), 1); S.sel = null; render(); }
    };
    document.getElementById("overWarn").onclick = () => {
      const k = [...overflow][0]; const n = k && document.querySelector(`#pages .col[data-k="${k}"]`);
      if (n) n.scrollIntoView({ behavior: "smooth", block: "end" });
    };
    document.getElementById("tbTpl").onclick = () => tplEditor();
    host.addEventListener("contextmenu", (ev) => {
      const row = ev.target.closest("#outline .row[data-id], #outline .row[data-el]");
      const elN = ev.target.closest("#pages .el[data-el]");
      const blkN = ev.target.closest("#pages .blk[data-id], #pages .free[data-id], #pages .head[data-id]");
      const inPages = ev.target.closest("#pages, #desk");
      if (!row && !elN && !blkN && !inPages) return;
      ev.preventDefault();
      if (row) select(row.dataset.id, row.dataset.el || null);
      else if (elN) select(elN.dataset.b, elN.dataset.el);
      else if (blkN) select(blkN.dataset.id, null);
      ctxMenu(ev.clientX, ev.clientY, !!(row || elN || blkN));
    });
    document.getElementById("tbGuides").onclick = () => { S.guides = !S.guides; saveUi(); drawGuides(); guideInfo(null); };
    document.getElementById("zoomIn").onclick = () => setZoom(Math.round(S.zoom * 1.2 * 20) / 20);
    document.getElementById("zoomOut").onclick = () => setZoom(Math.round(S.zoom / 1.2 * 20) / 20);
    desk.addEventListener("mousemove", (e) => { if (S.guides) guideInfo(e); });
    desk.addEventListener("mouseleave", () => guideInfo(null));
    document.getElementById("redoBtn").onclick = () => stepHist(1);
    host._cleanup = () => { document.removeEventListener("keydown", onKey); if (unsub) unsub(); flush(); };

    if (RO) setupReadOnly();
    else { S.view = "home"; showView("home"); }
    if (pending.size) flush();
    await subscribe();
    await loadFonts(fontList());
    if (document.fonts) await document.fonts.ready;
    if (S.view === "edit") { renderPages(); renderOutline(); }
    if (RO) fitWidth();
  })();

  /* ---------- Leseansicht (Handy) ---------- */
  function fitWidth() {
    const d = doc(); if (!d || !desk) return;
    const z = (desk.clientWidth - 4) / (d.w * MM + 28);
    S.zoom = Math.min(3, Math.max(0.05, z)); syncZoom(); desk.scrollLeft = 0;
  }
  function setupReadOnly() {
    document.getElementById("app").classList.add("ro");
    const rz = document.getElementById("roZoom"); rz.hidden = false;
    document.getElementById("backBtn").parentElement.appendChild(rz); // Zoom in die Titelzeile: mehr Platz für die Karte
    const lb = document.querySelector('#modeSeg button[data-v="light"]'); if (lb) lb.lastChild.textContent = "Hell";
    document.getElementById("modeSeg").title = "Hell oder dunkel anzeigen";
    const fe = document.getElementById("exportBtn").parentElement; if (fe) fe.style.display = "none";
    document.title = "Druckkarten";
    S.doc = DOCS[VIEW_ID] ? VIEW_ID : (Object.values(DOCS).sort((a, b) => a.name.localeCompare(b.name, "de"))[0] || {}).id;
    // Nichts auswählen, verschieben oder bearbeiten: Zeiger-/Kontextereignisse auf den Seiten abfangen (Scrollen bleibt)
    for (const ev of ["pointerdown", "mousedown", "click", "dblclick", "contextmenu"]) desk.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === "contextmenu" || ev === "dblclick") e.preventDefault(); }, true);
    document.getElementById("backBtn").title = "Zurück zu Signage Handy";
    document.getElementById("backBtn").onclick = () => {
      try {
        const w = window.parent;
        w.history.pushState(null, "", "/restaurant-signage-mobile");
        w.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      } catch (e) { location.href = "/restaurant-signage-mobile"; }
    };
    document.getElementById("docTitle").addEventListener("change", (e) => {
      if (e.target.id !== "roDoc" || !DOCS[e.target.value]) return;
      S.doc = e.target.value; render(false); fitWidth(); desk.scrollTop = 0;
      try { const w = window.parent, u = new URL(w.location.href); u.searchParams.set("view", S.doc); w.history.replaceState(w.history.state, "", u.pathname + u.search); } catch (err) { /* ignore */ }
    });
    document.getElementById("roFit").onclick = () => fitWidth();
    document.getElementById("roIn").onclick = () => setZoom(S.zoom * 1.25);
    document.getElementById("roOut").onclick = () => setZoom(S.zoom / 1.25);
    let rt = null;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(fitWidth, 150); });
    showView("edit");
    fitWidth();
  }
}
